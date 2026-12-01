import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import express from 'express'
import type { Request, Response, NextFunction } from 'express'
import { asc, desc, eq, count } from 'drizzle-orm'
import { z } from 'zod'
import { db } from './src/db/index.ts'
import {
  siteProfile,
  projects,
  projectMedia,
  mediaAssets,
  skills,
  journeyMilestones,
  services,
  contactMessages,
  auditLogs,
} from './src/db/schema.ts'
import { ensureDatabaseSeeded } from './src/db/seed.ts'
import { requireAuth, requireAdmin } from './src/middleware/auth.ts'
import type { AuthenticatedRequest } from './src/middleware/auth.ts'

const ROOT_DIR = process.cwd()
const DIST_DIR = path.resolve(ROOT_DIR, 'dist')
const SOURCES_DIR = path.resolve(ROOT_DIR, 'sources')
const UPLOAD_DIR = path.resolve(ROOT_DIR, 'uploads')

fs.mkdirSync(UPLOAD_DIR, { recursive: true })

const IS_PROD = process.env.NODE_ENV === 'production'
const PORT = Number(process.env.PORT) || 3000

const ALLOWED_UPLOADS: Record<
  string,
  { ext: string; mime: string; checkMagic: (buf: Buffer) => boolean }
> = {
  'image/png': {
    ext: '.png',
    mime: 'image/png',
    checkMagic: (buf) =>
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a,
  },
  'image/jpeg': {
    ext: '.jpg',
    mime: 'image/jpeg',
    checkMagic: (buf) => buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff,
  },
  'image/webp': {
    ext: '.webp',
    mime: 'image/webp',
    checkMagic: (buf) =>
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP',
  },
  'application/pdf': {
    ext: '.pdf',
    mime: 'application/pdf',
    checkMagic: (buf) => buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-',
  },
}

function sanitizeOptionalUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed) return null
  if (trimmed.startsWith('/')) {
    return trimmed.startsWith('//') ? null : trimmed
  }
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString()
    }
    return null
  } catch {
    return null
  }
}

function sanitizeSlug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 160)
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

async function writeAuditLog(
  actorEmail: string,
  action: string,
  entityType: string,
  entityId: string | number | null,
  details?: string,
): Promise<void> {
  await db.insert(auditLogs).values({
    actorEmail,
    action,
    entityType,
    entityId: entityId !== null ? String(entityId) : null,
    details: details || null,
  })
}

const contactRateMap = new Map<string, { count: number; resetAt: number }>()
function checkContactRateLimit(ip: string): boolean {
  const now = Date.now()
  const entry = contactRateMap.get(ip)
  if (!entry || now > entry.resetAt) {
    contactRateMap.set(ip, { count: 1, resetAt: now + 10 * 60 * 1000 })
    return true
  }
  if (entry.count >= 6) return false
  entry.count += 1
  return true
}

const contactSchema = z.object({
  senderName: z.string().trim().min(2).max(120),
  senderEmail: z.string().trim().email().max(255),
  subject: z.string().trim().min(2).max(180),
  message: z.string().trim().min(10).max(4000),
  website: z.string().optional(),
})

const profileSchema = z.object({
  fullName: z.string().trim().min(2).max(255),
  displayName: z.string().trim().min(2).max(120),
  shortName: z.string().trim().min(1).max(80),
  title: z.string().trim().min(2).max(255),
  educationLabel: z.string().trim().min(2).max(255),
  educationInstitution: z.string().trim().min(2).max(255),
  educationPeriod: z.string().trim().min(2).max(120),
  location: z.string().trim().min(2).max(255),
  experienceRole: z.string().trim().min(2).max(255),
  experienceNote: z.string().trim().min(2).max(255),
  languages: z.array(z.string().trim().min(1).max(60)).max(12),
  introduction: z.array(z.string().trim().min(1).max(1000)).max(12),
  email: z.string().trim().email().max(255),
  phone: z.string().trim().min(3).max(80),
  githubUrl: z.string().trim().url().max(500),
  linkedinUrl: z.string().trim().url().max(500),
  profileImageUrl: z.string().nullable().optional(),
  profileImageAlt: z.string().trim().max(255).nullable().optional(),
  resumeUrl: z.string().nullable().optional(),
  seoTitle: z.string().trim().max(255).nullable().optional(),
  seoDescription: z.string().trim().max(500).nullable().optional(),
  socialShareImageUrl: z.string().nullable().optional(),
  sectionVisibility: z
    .object({
      about: z.boolean(),
      projects: z.boolean(),
      skills: z.boolean(),
      journey: z.boolean(),
      services: z.boolean(),
      contact: z.boolean(),
      world3d: z.boolean(),
    })
    .optional(),
})

const projectInputSchema = z.object({
  slug: z.string().trim().min(2).max(160),
  title: z.string().trim().min(2).max(255),
  titleSmall: z.array(z.string().trim().min(1).max(40)).max(3).optional(),
  category: z.string().trim().min(2).max(120),
  galleryCategories: z.array(z.string().trim().min(1).max(60)).max(8).optional(),
  status: z.string().trim().min(2).max(80),
  statusType: z.string().trim().min(2).max(64),
  featured: z.boolean().optional(),
  published: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(10000).optional(),
  projectDate: z.string().trim().max(80).nullable().optional(),
  role: z.string().trim().min(2).max(255),
  shortSummary: z.string().trim().min(4).max(1200),
  overview: z.string().trim().min(4).max(3000),
  problemSolved: z.string().trim().max(3000).nullable().optional(),
  objectives: z.array(z.string().trim().min(1).max(400)).max(20).optional(),
  implementedFeatures: z.array(z.string().trim().min(1).max(400)).max(30).optional(),
  plannedFeatures: z.array(z.string().trim().min(1).max(400)).max(30).optional(),
  technologies: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
  contribution: z.string().trim().max(3000).nullable().optional(),
  implementationDetails: z.string().trim().min(4).max(4000),
  challenges: z.string().trim().max(3000).nullable().optional(),
  solutions: z.string().trim().max(3000).nullable().optional(),
  results: z.string().trim().max(3000).nullable().optional(),
  liveUrl: z.string().nullable().optional(),
  repoUrl: z.string().nullable().optional(),
  docsUrl: z.string().nullable().optional(),
  videoUrl: z.string().nullable().optional(),
  coverImageUrl: z.string().nullable().optional(),
  coverImageAlt: z.string().trim().max(255).nullable().optional(),
  attributesRole: z.string().trim().max(120).nullable().optional(),
  attributesAt: z.string().trim().max(120).nullable().optional(),
  attributesWith: z.array(z.string().trim().min(1).max(60)).max(6).optional(),
})

const skillInputSchema = z.object({
  slug: z.string().trim().min(2).max(120),
  category: z.string().trim().min(2).max(120),
  summary: z.string().trim().min(2).max(600),
  items: z.array(z.string().trim().min(1).max(80)).max(40),
  sortOrder: z.number().int().min(0).max(1000).optional(),
  published: z.boolean().optional(),
})

const journeyInputSchema = z.object({
  slug: z.string().trim().min(2).max(120),
  title: z.string().trim().min(2).max(255),
  subtitle: z.string().trim().min(2).max(255),
  period: z.string().trim().min(2).max(120),
  areaTag: z.string().trim().min(2).max(80),
  description: z.string().trim().min(2).max(1500),
  sortOrder: z.number().int().min(0).max(1000).optional(),
  published: z.boolean().optional(),
})

const serviceInputSchema = z.object({
  slug: z.string().trim().min(2).max(120),
  title: z.string().trim().min(2).max(255),
  tier: z.string().trim().min(2).max(64),
  tierLabel: z.string().trim().min(2).max(120),
  description: z.string().trim().min(2).max(1500),
  technologies: z.array(z.string().trim().min(1).max(80)).max(24),
  sortOrder: z.number().int().min(0).max(1000).optional(),
  published: z.boolean().optional(),
})

async function buildPublicPayload() {
  await ensureDatabaseSeeded()

  const [profileRow] = await db.select().from(siteProfile).limit(1)
  const projectRows = await db
    .select()
    .from(projects)
    .where(eq(projects.published, true))
    .orderBy(asc(projects.sortOrder), asc(projects.id))
  const mediaRows = await db
    .select()
    .from(projectMedia)
    .orderBy(asc(projectMedia.sortOrder), asc(projectMedia.id))
  const skillRows = await db
    .select()
    .from(skills)
    .where(eq(skills.published, true))
    .orderBy(asc(skills.sortOrder), asc(skills.id))
  const journeyRows = await db
    .select()
    .from(journeyMilestones)
    .where(eq(journeyMilestones.published, true))
    .orderBy(asc(journeyMilestones.sortOrder), asc(journeyMilestones.id))
  const serviceRows = await db
    .select()
    .from(services)
    .where(eq(services.published, true))
    .orderBy(asc(services.sortOrder), asc(services.id))

  const mediaByProject = new Map<number, typeof mediaRows>()
  for (const m of mediaRows) {
    const arr = mediaByProject.get(m.projectId) || []
    arr.push(m)
    mediaByProject.set(m.projectId, arr)
  }

  return {
    profile: profileRow || null,
    projects: projectRows.map((p) => {
      const gallery = mediaByProject.get(p.id) || []
      const cover = p.coverImageUrl || gallery.find((g) => g.isCover)?.imageUrl || gallery[0]?.imageUrl || null
      return {
        ...p,
        coverImageUrl: cover,
        media: gallery,
      }
    }),
    skills: skillRows,
    journey: journeyRows,
    services: serviceRows,
  }
}

async function createApp() {
  const app = express()
  app.set('trust proxy', true)

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
    next()
  })

  // Binary upload endpoint BEFORE express.json so raw buffers flow cleanly
  app.post(
    '/api/admin/media',
    requireAuth,
    requireAdmin,
    express.raw({
      type: ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'],
      limit: '10mb',
    }),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const contentType = (req.headers['content-type'] || '').split(';')[0].trim().toLowerCase()
        const spec = ALLOWED_UPLOADS[contentType]
        if (!spec) {
          res.status(400).json({ error: 'Unsupported file type. Allowed: PNG, JPG, WebP, PDF.' })
          return
        }

        const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0)
        if (!buffer.length || buffer.length > 10 * 1024 * 1024) {
          res.status(400).json({ error: 'Empty or oversized file (max 10 MB).' })
          return
        }

        if (!spec.checkMagic(buffer)) {
          res.status(400).json({ error: 'File signature validation failed.' })
          return
        }

        const rawNameHeader = typeof req.headers['x-file-name'] === 'string' ? req.headers['x-file-name'] : 'upload'
        let decodedName = rawNameHeader
        try {
          decodedName = decodeURIComponent(rawNameHeader)
        } catch {
          // Keep raw fallback
        }
        const safeOriginal = path.basename(decodedName).slice(0, 180) || `asset${spec.ext}`
        const uniqueFilename = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}${spec.ext}`
        const resolvedDest = path.resolve(UPLOAD_DIR, uniqueFilename)
        if (!resolvedDest.startsWith(UPLOAD_DIR + path.sep)) {
          res.status(400).json({ error: 'Invalid upload destination.' })
          return
        }

        fs.writeFileSync(resolvedDest, buffer)

        const rawAlt = typeof req.headers['x-alt-text'] === 'string' ? req.headers['x-alt-text'] : ''
        let altText = rawAlt
        try {
          altText = decodeURIComponent(rawAlt)
        } catch {
          // Keep raw fallback
        }

        const url = `/uploads/${uniqueFilename}`
        const [inserted] = await db
          .insert(mediaAssets)
          .values({
            filename: uniqueFilename,
            originalName: safeOriginal,
            mimeType: spec.mime,
            sizeBytes: buffer.length,
            url,
            altText: altText.trim().slice(0, 255) || null,
          })
          .returning()

        await writeAuditLog(req.authUser!.email, 'upload', 'media_asset', inserted.id, safeOriginal)
        res.status(201).json({ asset: inserted })
      } catch (err) {
        console.error('Upload error:', err)
        res.status(500).json({ error: 'Failed to store uploaded file.' })
      }
    },
  )

  app.use(express.json({ limit: '1mb' }))

  // Confined upload file serving
  app.get('/uploads/:filename', (req: Request, res: Response) => {
    const requested = path.basename(String(req.params.filename || ''))
    if (!requested || requested.includes('..')) {
      res.status(400).send('Invalid filename')
      return
    }
    const resolved = path.resolve(UPLOAD_DIR, requested)
    if (!resolved.startsWith(UPLOAD_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).send('File not found')
      return
    }
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
    res.sendFile(resolved)
  })

  // Health
  app.get('/api/health', async (_req: Request, res: Response) => {
    try {
      await ensureDatabaseSeeded()
      res.json({ ok: true })
    } catch {
      res.status(500).json({ ok: false })
    }
  })

  // Public portfolio data
  app.get('/api/portfolio', async (_req: Request, res: Response) => {
    try {
      const payload = await buildPublicPayload()
      res.json(payload)
    } catch (err) {
      console.error('Portfolio fetch error:', err)
      res.status(500).json({ error: 'Unable to load portfolio data' })
    }
  })

  app.get('/api/portfolio/projects/:slug', async (req: Request, res: Response) => {
    try {
      await ensureDatabaseSeeded()
      const slug = sanitizeSlug(String(req.params.slug || ''))
      const [projectRow] = await db
        .select()
        .from(projects)
        .where(eq(projects.slug, slug))
        .limit(1)

      if (!projectRow || !projectRow.published) {
        res.status(404).json({ error: 'Project not found' })
        return
      }

      const gallery = await db
        .select()
        .from(projectMedia)
        .where(eq(projectMedia.projectId, projectRow.id))
        .orderBy(asc(projectMedia.sortOrder), asc(projectMedia.id))

      const allPublished = await db
        .select()
        .from(projects)
        .where(eq(projects.published, true))
        .orderBy(asc(projects.sortOrder), asc(projects.id))

      const related = allPublished
        .filter((p) => p.id !== projectRow.id)
        .sort((a, b) => {
          const aScore = a.category === projectRow.category ? 2 : a.featured ? 1 : 0
          const bScore = b.category === projectRow.category ? 2 : b.featured ? 1 : 0
          return bScore - aScore
        })
        .slice(0, 3)

      res.json({
        project: {
          ...projectRow,
          coverImageUrl:
            projectRow.coverImageUrl ||
            gallery.find((g) => g.isCover)?.imageUrl ||
            gallery[0]?.imageUrl ||
            null,
          media: gallery,
        },
        relatedProjects: related,
      })
    } catch (err) {
      console.error('Project detail error:', err)
      res.status(500).json({ error: 'Unable to load project details' })
    }
  })

  // Public contact message submission
  app.post('/api/contact', async (req: Request, res: Response) => {
    try {
      const clientIp = req.ip || 'unknown'
      if (!checkContactRateLimit(clientIp)) {
        res.status(429).json({ error: 'Too many submissions. Please wait a few minutes.' })
        return
      }

      const parsed = contactSchema.safeParse(req.body)
      if (!parsed.success) {
        res.status(400).json({ error: 'Please complete all fields with valid details.' })
        return
      }

      // Honeypot check
      if (parsed.data.website && parsed.data.website.trim().length > 0) {
        res.status(201).json({ ok: true })
        return
      }

      const [saved] = await db
        .insert(contactMessages)
        .values({
          senderName: parsed.data.senderName,
          senderEmail: parsed.data.senderEmail,
          subject: parsed.data.subject,
          message: parsed.data.message,
          status: 'unread',
        })
        .returning({ id: contactMessages.id, createdAt: contactMessages.createdAt })

      res.status(201).json({ ok: true, id: saved.id, createdAt: saved.createdAt })
    } catch (err) {
      console.error('Contact save error:', err)
      res.status(500).json({ error: 'Failed to submit contact message' })
    }
  })

  // Auth inspection
  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: req.authUser })
  })

  // Admin Overview
  app.get('/api/admin/overview', requireAuth, requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    await ensureDatabaseSeeded()
    const [projCount] = await db.select({ total: count() }).from(projects)
    const [pubProjCount] = await db
      .select({ total: count() })
      .from(projects)
      .where(eq(projects.published, true))
    const [skillCount] = await db.select({ total: count() }).from(skills)
    const [journeyCount] = await db.select({ total: count() }).from(journeyMilestones)
    const [serviceCount] = await db.select({ total: count() }).from(services)
    const [mediaCount] = await db.select({ total: count() }).from(mediaAssets)
    const [msgCount] = await db.select({ total: count() }).from(contactMessages)
    const [unreadCount] = await db
      .select({ total: count() })
      .from(contactMessages)
      .where(eq(contactMessages.status, 'unread'))

    const recentMessages = await db
      .select()
      .from(contactMessages)
      .orderBy(desc(contactMessages.createdAt))
      .limit(5)
    const recentLogs = await db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(12)

    res.json({
      counts: {
        projects: projCount.total,
        publishedProjects: pubProjCount.total,
        skills: skillCount.total,
        journey: journeyCount.total,
        services: serviceCount.total,
        mediaAssets: mediaCount.total,
        messages: msgCount.total,
        unreadMessages: unreadCount.total,
      },
      recentMessages,
      recentLogs,
    })
  })

  // Admin Profile & SEO Settings
  app.get('/api/admin/profile', requireAuth, requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    await ensureDatabaseSeeded()
    const [row] = await db.select().from(siteProfile).limit(1)
    res.json({ profile: row || null })
  })

  app.put('/api/admin/profile', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const parsed = profileSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid profile settings payload', issues: parsed.error.issues })
      return
    }

    await ensureDatabaseSeeded()
    const [existing] = await db.select().from(siteProfile).limit(1)
    const data = parsed.data
    const nextValues = {
      fullName: data.fullName,
      displayName: data.displayName,
      shortName: data.shortName,
      title: data.title,
      educationLabel: data.educationLabel,
      educationInstitution: data.educationInstitution,
      educationPeriod: data.educationPeriod,
      location: data.location,
      experienceRole: data.experienceRole,
      experienceNote: data.experienceNote,
      languages: data.languages,
      introduction: data.introduction,
      email: data.email,
      phone: data.phone,
      githubUrl: data.githubUrl,
      linkedinUrl: data.linkedinUrl,
      profileImageUrl: sanitizeOptionalUrl(data.profileImageUrl),
      profileImageAlt: data.profileImageAlt || null,
      resumeUrl: sanitizeOptionalUrl(data.resumeUrl),
      seoTitle: data.seoTitle || null,
      seoDescription: data.seoDescription || null,
      socialShareImageUrl: sanitizeOptionalUrl(data.socialShareImageUrl) || '/social/share-image.png',
      sectionVisibility: data.sectionVisibility || existing?.sectionVisibility || {
        about: true,
        projects: true,
        skills: true,
        journey: true,
        services: true,
        contact: true,
        world3d: true,
      },
      updatedAt: new Date(),
    }

    const updated = existing
      ? (await db.update(siteProfile).set(nextValues).where(eq(siteProfile.id, existing.id)).returning())[0]
      : (await db.insert(siteProfile).values(nextValues).returning())[0]

    await writeAuditLog(req.authUser!.email, 'update', 'site_profile', updated.id, updated.displayName)
    res.json({ profile: updated })
  })

  // Admin Projects CRUD
  app.get('/api/admin/projects', requireAuth, requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    await ensureDatabaseSeeded()
    const rows = await db.select().from(projects).orderBy(asc(projects.sortOrder), asc(projects.id))
    const mediaRows = await db.select().from(projectMedia).orderBy(asc(projectMedia.sortOrder), asc(projectMedia.id))
    const byProject = new Map<number, typeof mediaRows>()
    for (const m of mediaRows) {
      const list = byProject.get(m.projectId) || []
      list.push(m)
      byProject.set(m.projectId, list)
    }
    res.json({
      projects: rows.map((row) => ({ ...row, media: byProject.get(row.id) || [] })),
    })
  })

  app.post('/api/admin/projects', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const parsed = projectInputSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid project payload', issues: parsed.error.issues })
      return
    }
    const d = parsed.data
    const slug = sanitizeSlug(d.slug || d.title)
    if (!slug) {
      res.status(400).json({ error: 'Valid slug required' })
      return
    }

    try {
      const [created] = await db
        .insert(projects)
        .values({
          slug,
          title: d.title,
          titleSmall: d.titleSmall || [d.title.slice(0, 12)],
          category: d.category,
          galleryCategories: d.galleryCategories || [d.category],
          status: d.status,
          statusType: d.statusType,
          featured: Boolean(d.featured),
          published: d.published ?? true,
          sortOrder: d.sortOrder ?? 99,
          projectDate: d.projectDate || null,
          role: d.role,
          shortSummary: d.shortSummary,
          overview: d.overview,
          problemSolved: d.problemSolved || null,
          objectives: d.objectives || [],
          implementedFeatures: d.implementedFeatures || [],
          plannedFeatures: d.plannedFeatures || [],
          technologies: d.technologies || [],
          contribution: d.contribution || null,
          implementationDetails: d.implementationDetails,
          challenges: d.challenges || null,
          solutions: d.solutions || null,
          results: d.results || null,
          liveUrl: sanitizeOptionalUrl(d.liveUrl),
          repoUrl: sanitizeOptionalUrl(d.repoUrl),
          docsUrl: sanitizeOptionalUrl(d.docsUrl),
          videoUrl: sanitizeOptionalUrl(d.videoUrl),
          coverImageUrl: sanitizeOptionalUrl(d.coverImageUrl),
          coverImageAlt: d.coverImageAlt || null,
          attributesRole: d.attributesRole || d.role,
          attributesAt: d.attributesAt || d.status,
          attributesWith: d.attributesWith || (d.technologies || []).slice(0, 2),
        })
        .returning()

      await writeAuditLog(req.authUser!.email, 'create', 'project', created.id, created.slug)
      res.status(201).json({ project: { ...created, media: [] } })
    } catch {
      res.status(400).json({ error: 'Could not create project (slug may already exist).' })
    }
  })

  app.put('/api/admin/projects/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id)
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid project id' })
      return
    }
    const parsed = projectInputSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid project payload', issues: parsed.error.issues })
      return
    }
    const d = parsed.data
    const slug = sanitizeSlug(d.slug || d.title)
    try {
      const [updated] = await db
        .update(projects)
        .set({
          slug,
          title: d.title,
          titleSmall: d.titleSmall || [d.title.slice(0, 12)],
          category: d.category,
          galleryCategories: d.galleryCategories || [d.category],
          status: d.status,
          statusType: d.statusType,
          featured: Boolean(d.featured),
          published: d.published ?? true,
          sortOrder: d.sortOrder ?? 0,
          projectDate: d.projectDate || null,
          role: d.role,
          shortSummary: d.shortSummary,
          overview: d.overview,
          problemSolved: d.problemSolved || null,
          objectives: d.objectives || [],
          implementedFeatures: d.implementedFeatures || [],
          plannedFeatures: d.plannedFeatures || [],
          technologies: d.technologies || [],
          contribution: d.contribution || null,
          implementationDetails: d.implementationDetails,
          challenges: d.challenges || null,
          solutions: d.solutions || null,
          results: d.results || null,
          liveUrl: sanitizeOptionalUrl(d.liveUrl),
          repoUrl: sanitizeOptionalUrl(d.repoUrl),
          docsUrl: sanitizeOptionalUrl(d.docsUrl),
          videoUrl: sanitizeOptionalUrl(d.videoUrl),
          coverImageUrl: sanitizeOptionalUrl(d.coverImageUrl),
          coverImageAlt: d.coverImageAlt || null,
          attributesRole: d.attributesRole || d.role,
          attributesAt: d.attributesAt || d.status,
          attributesWith: d.attributesWith || (d.technologies || []).slice(0, 2),
          updatedAt: new Date(),
        })
        .where(eq(projects.id, id))
        .returning()

      if (!updated) {
        res.status(404).json({ error: 'Project not found' })
        return
      }
      const media = await db
        .select()
        .from(projectMedia)
        .where(eq(projectMedia.projectId, updated.id))
        .orderBy(asc(projectMedia.sortOrder), asc(projectMedia.id))
      await writeAuditLog(req.authUser!.email, 'update', 'project', updated.id, updated.slug)
      res.json({ project: { ...updated, media } })
    } catch {
      res.status(400).json({ error: 'Failed to update project (slug may conflict).' })
    }
  })

  app.post('/api/admin/projects/reorder', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const schema = z.object({ ids: z.array(z.number().int().positive()).min(1) })
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid order array' })
      return
    }
    for (let i = 0; i < parsed.data.ids.length; i++) {
      await db.update(projects).set({ sortOrder: i + 1 }).where(eq(projects.id, parsed.data.ids[i]))
    }
    await writeAuditLog(req.authUser!.email, 'reorder', 'project', null, parsed.data.ids.join(','))
    res.json({ ok: true })
  })

  app.delete('/api/admin/projects/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id)
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid project id' })
      return
    }
    const [deleted] = await db.delete(projects).where(eq(projects.id, id)).returning()
    if (!deleted) {
      res.status(404).json({ error: 'Project not found' })
      return
    }
    await writeAuditLog(req.authUser!.email, 'delete', 'project', id, deleted.slug)
    res.json({ ok: true })
  })

  // Project Media Gallery CRUD
  app.post('/api/admin/projects/:id/media', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const projectId = Number(req.params.id)
    const schema = z.object({
      imageUrl: z.string().min(1),
      altText: z.string().trim().max(255).nullable().optional(),
      caption: z.string().trim().max(400).nullable().optional(),
      isCover: z.boolean().optional(),
      sortOrder: z.number().int().min(0).optional(),
    })
    const parsed = schema.safeParse(req.body)
    if (!Number.isInteger(projectId) || !parsed.success) {
      res.status(400).json({ error: 'Invalid gallery media payload' })
      return
    }
    const safeUrl = sanitizeOptionalUrl(parsed.data.imageUrl)
    if (!safeUrl) {
      res.status(400).json({ error: 'Valid image URL required' })
      return
    }
    if (parsed.data.isCover) {
      await db.update(projectMedia).set({ isCover: false }).where(eq(projectMedia.projectId, projectId))
      await db.update(projects).set({ coverImageUrl: safeUrl }).where(eq(projects.id, projectId))
    }
    const [created] = await db
      .insert(projectMedia)
      .values({
        projectId,
        imageUrl: safeUrl,
        altText: parsed.data.altText || null,
        caption: parsed.data.caption || null,
        isCover: Boolean(parsed.data.isCover),
        sortOrder: parsed.data.sortOrder ?? 99,
      })
      .returning()
    await writeAuditLog(req.authUser!.email, 'attach_media', 'project_media', created.id, safeUrl)
    res.status(201).json({ media: created })
  })

  app.put('/api/admin/projects/:id/media/:mediaId', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const projectId = Number(req.params.id)
    const mediaId = Number(req.params.mediaId)
    const schema = z.object({
      altText: z.string().trim().max(255).nullable().optional(),
      caption: z.string().trim().max(400).nullable().optional(),
      isCover: z.boolean().optional(),
      sortOrder: z.number().int().min(0).optional(),
    })
    const parsed = schema.safeParse(req.body)
    if (!Number.isInteger(projectId) || !Number.isInteger(mediaId) || !parsed.success) {
      res.status(400).json({ error: 'Invalid media update payload' })
      return
    }
    if (parsed.data.isCover) {
      await db.update(projectMedia).set({ isCover: false }).where(eq(projectMedia.projectId, projectId))
    }
    const [updated] = await db
      .update(projectMedia)
      .set({
        altText: parsed.data.altText ?? null,
        caption: parsed.data.caption ?? null,
        isCover: parsed.data.isCover ?? false,
        sortOrder: parsed.data.sortOrder ?? 0,
      })
      .where(eq(projectMedia.id, mediaId))
      .returning()

    if (!updated) {
      res.status(404).json({ error: 'Media item not found' })
      return
    }
    if (updated.isCover) {
      await db.update(projects).set({ coverImageUrl: updated.imageUrl }).where(eq(projects.id, projectId))
    }
    res.json({ media: updated })
  })

  app.delete('/api/admin/projects/:id/media/:mediaId', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const mediaId = Number(req.params.mediaId)
    if (!Number.isInteger(mediaId)) {
      res.status(400).json({ error: 'Invalid media id' })
      return
    }
    const [deleted] = await db.delete(projectMedia).where(eq(projectMedia.id, mediaId)).returning()
    if (!deleted) {
      res.status(404).json({ error: 'Media item not found' })
      return
    }
    res.json({ ok: true })
  })

  // Media Library Manager
  app.get('/api/admin/media', requireAuth, requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    const assets = await db.select().from(mediaAssets).orderBy(desc(mediaAssets.createdAt))
    res.json({ assets })
  })

  app.patch('/api/admin/media/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id)
    const schema = z.object({ altText: z.string().trim().max(255).nullable() })
    const parsed = schema.safeParse(req.body)
    if (!Number.isInteger(id) || !parsed.success) {
      res.status(400).json({ error: 'Invalid payload' })
      return
    }
    const [updated] = await db
      .update(mediaAssets)
      .set({ altText: parsed.data.altText || null })
      .where(eq(mediaAssets.id, id))
      .returning()
    if (!updated) {
      res.status(404).json({ error: 'Asset not found' })
      return
    }
    res.json({ asset: updated })
  })

  app.delete('/api/admin/media/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id)
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid asset id' })
      return
    }
    const [deleted] = await db.delete(mediaAssets).where(eq(mediaAssets.id, id)).returning()
    if (!deleted) {
      res.status(404).json({ error: 'Asset not found' })
      return
    }
    const resolved = path.resolve(UPLOAD_DIR, path.basename(deleted.filename))
    if (resolved.startsWith(UPLOAD_DIR + path.sep) && fs.existsSync(resolved)) {
      fs.unlinkSync(resolved)
    }
    await writeAuditLog(req.authUser!.email, 'delete', 'media_asset', id, deleted.originalName)
    res.json({ ok: true })
  })

  // Admin Skills CRUD
  app.get('/api/admin/skills', requireAuth, requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    await ensureDatabaseSeeded()
    const rows = await db.select().from(skills).orderBy(asc(skills.sortOrder), asc(skills.id))
    res.json({ skills: rows })
  })

  app.post('/api/admin/skills', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const parsed = skillInputSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid skill group payload' })
      return
    }
    const [created] = await db
      .insert(skills)
      .values({
        slug: sanitizeSlug(parsed.data.slug || parsed.data.category),
        category: parsed.data.category,
        summary: parsed.data.summary,
        items: parsed.data.items,
        sortOrder: parsed.data.sortOrder ?? 99,
        published: parsed.data.published ?? true,
      })
      .returning()
    await writeAuditLog(req.authUser!.email, 'create', 'skill', created.id, created.category)
    res.status(201).json({ skill: created })
  })

  app.put('/api/admin/skills/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id)
    const parsed = skillInputSchema.safeParse(req.body)
    if (!Number.isInteger(id) || !parsed.success) {
      res.status(400).json({ error: 'Invalid skill group payload' })
      return
    }
    const [updated] = await db
      .update(skills)
      .set({
        slug: sanitizeSlug(parsed.data.slug || parsed.data.category),
        category: parsed.data.category,
        summary: parsed.data.summary,
        items: parsed.data.items,
        sortOrder: parsed.data.sortOrder ?? 0,
        published: parsed.data.published ?? true,
      })
      .where(eq(skills.id, id))
      .returning()
    if (!updated) {
      res.status(404).json({ error: 'Skill group not found' })
      return
    }
    await writeAuditLog(req.authUser!.email, 'update', 'skill', id, updated.category)
    res.json({ skill: updated })
  })

  app.delete('/api/admin/skills/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id)
    const [deleted] = await db.delete(skills).where(eq(skills.id, id)).returning()
    if (!deleted) {
      res.status(404).json({ error: 'Skill group not found' })
      return
    }
    await writeAuditLog(req.authUser!.email, 'delete', 'skill', id, deleted.category)
    res.json({ ok: true })
  })

  // Admin Journey CRUD
  app.get('/api/admin/journey', requireAuth, requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    await ensureDatabaseSeeded()
    const rows = await db
      .select()
      .from(journeyMilestones)
      .orderBy(asc(journeyMilestones.sortOrder), asc(journeyMilestones.id))
    res.json({ journey: rows })
  })

  app.post('/api/admin/journey', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const parsed = journeyInputSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid journey milestone payload' })
      return
    }
    const [created] = await db
      .insert(journeyMilestones)
      .values({
        slug: sanitizeSlug(parsed.data.slug || parsed.data.title),
        title: parsed.data.title,
        subtitle: parsed.data.subtitle,
        period: parsed.data.period,
        areaTag: parsed.data.areaTag,
        description: parsed.data.description,
        sortOrder: parsed.data.sortOrder ?? 99,
        published: parsed.data.published ?? true,
      })
      .returning()
    await writeAuditLog(req.authUser!.email, 'create', 'journey', created.id, created.title)
    res.status(201).json({ milestone: created })
  })

  app.put('/api/admin/journey/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id)
    const parsed = journeyInputSchema.safeParse(req.body)
    if (!Number.isInteger(id) || !parsed.success) {
      res.status(400).json({ error: 'Invalid journey milestone payload' })
      return
    }
    const [updated] = await db
      .update(journeyMilestones)
      .set({
        slug: sanitizeSlug(parsed.data.slug || parsed.data.title),
        title: parsed.data.title,
        subtitle: parsed.data.subtitle,
        period: parsed.data.period,
        areaTag: parsed.data.areaTag,
        description: parsed.data.description,
        sortOrder: parsed.data.sortOrder ?? 0,
        published: parsed.data.published ?? true,
      })
      .where(eq(journeyMilestones.id, id))
      .returning()
    if (!updated) {
      res.status(404).json({ error: 'Milestone not found' })
      return
    }
    await writeAuditLog(req.authUser!.email, 'update', 'journey', id, updated.title)
    res.json({ milestone: updated })
  })

  app.delete('/api/admin/journey/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id)
    const [deleted] = await db.delete(journeyMilestones).where(eq(journeyMilestones.id, id)).returning()
    if (!deleted) {
      res.status(404).json({ error: 'Milestone not found' })
      return
    }
    await writeAuditLog(req.authUser!.email, 'delete', 'journey', id, deleted.title)
    res.json({ ok: true })
  })

  // Admin Services CRUD
  app.get('/api/admin/services', requireAuth, requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    await ensureDatabaseSeeded()
    const rows = await db.select().from(services).orderBy(asc(services.sortOrder), asc(services.id))
    res.json({ services: rows })
  })

  app.post('/api/admin/services', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const parsed = serviceInputSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid service payload' })
      return
    }
    const [created] = await db
      .insert(services)
      .values({
        slug: sanitizeSlug(parsed.data.slug || parsed.data.title),
        title: parsed.data.title,
        tier: parsed.data.tier,
        tierLabel: parsed.data.tierLabel,
        description: parsed.data.description,
        technologies: parsed.data.technologies,
        sortOrder: parsed.data.sortOrder ?? 99,
        published: parsed.data.published ?? true,
      })
      .returning()
    await writeAuditLog(req.authUser!.email, 'create', 'service', created.id, created.title)
    res.status(201).json({ service: created })
  })

  app.put('/api/admin/services/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id)
    const parsed = serviceInputSchema.safeParse(req.body)
    if (!Number.isInteger(id) || !parsed.success) {
      res.status(400).json({ error: 'Invalid service payload' })
      return
    }
    const [updated] = await db
      .update(services)
      .set({
        slug: sanitizeSlug(parsed.data.slug || parsed.data.title),
        title: parsed.data.title,
        tier: parsed.data.tier,
        tierLabel: parsed.data.tierLabel,
        description: parsed.data.description,
        technologies: parsed.data.technologies,
        sortOrder: parsed.data.sortOrder ?? 0,
        published: parsed.data.published ?? true,
      })
      .where(eq(services.id, id))
      .returning()
    if (!updated) {
      res.status(404).json({ error: 'Service not found' })
      return
    }
    await writeAuditLog(req.authUser!.email, 'update', 'service', id, updated.title)
    res.json({ service: updated })
  })

  app.delete('/api/admin/services/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id)
    const [deleted] = await db.delete(services).where(eq(services.id, id)).returning()
    if (!deleted) {
      res.status(404).json({ error: 'Service not found' })
      return
    }
    await writeAuditLog(req.authUser!.email, 'delete', 'service', id, deleted.title)
    res.json({ ok: true })
  })

  // Admin Contact Messages
  app.get('/api/admin/messages', requireAuth, requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    const rows = await db.select().from(contactMessages).orderBy(desc(contactMessages.createdAt))
    res.json({ messages: rows })
  })

  app.patch('/api/admin/messages/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id)
    const schema = z.object({ status: z.enum(['unread', 'read', 'archived']) })
    const parsed = schema.safeParse(req.body)
    if (!Number.isInteger(id) || !parsed.success) {
      res.status(400).json({ error: 'Invalid status update' })
      return
    }
    const [updated] = await db
      .update(contactMessages)
      .set({ status: parsed.data.status })
      .where(eq(contactMessages.id, id))
      .returning()
    if (!updated) {
      res.status(404).json({ error: 'Message not found' })
      return
    }
    res.json({ message: updated })
  })

  app.delete('/api/admin/messages/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id)
    const [deleted] = await db.delete(contactMessages).where(eq(contactMessages.id, id)).returning()
    if (!deleted) {
      res.status(404).json({ error: 'Message not found' })
      return
    }
    await writeAuditLog(req.authUser!.email, 'delete', 'contact_message', id, deleted.subject)
    res.json({ ok: true })
  })

  app.get('/api/admin/audit-logs', requireAuth, requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    const logs = await db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(50)
    res.json({ logs })
  })

  // Dynamic sitemap.xml & robots.txt
  app.get('/robots.txt', (req: Request, res: Response) => {
    const origin = `${req.protocol}://${req.get('host') || 'localhost:3000'}`
    res.type('text/plain').send(
      `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\n\nSitemap: ${origin}/sitemap.xml\n`,
    )
  })

  app.get('/sitemap.xml', async (req: Request, res: Response) => {
    await ensureDatabaseSeeded()
    const origin = `${req.protocol}://${req.get('host') || 'localhost:3000'}`
    const rows = await db
      .select({ slug: projects.slug, updatedAt: projects.updatedAt })
      .from(projects)
      .where(eq(projects.published, true))
      .orderBy(asc(projects.sortOrder))

    const urls = [
      `<url><loc>${origin}/</loc><changefreq>weekly</changefreq><priority>1.0</priority></url>`,
      ...rows.map(
        (r) =>
          `<url><loc>${origin}/projects/${escapeHtml(r.slug)}</loc><lastmod>${r.updatedAt.toISOString()}</lastmod><changefreq>monthly</changefreq><priority>0.8</priority></url>`,
      ),
    ]
    res
      .type('application/xml')
      .send(
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>`,
      )
  })

  let vite: Awaited<ReturnType<typeof import('vite').createServer>> | null = null
  if (!IS_PROD) {
    const { createServer } = await import('vite')
    vite = await createServer({
      server: { middlewareMode: true },
      appType: 'custom',
    })
    app.use(vite.middlewares)
  } else {
    app.use(
      express.static(DIST_DIR, {
        index: false,
        maxAge: '1h',
      }),
    )
  }

  // SPA routing fallback with proper 404 status on invalid paths/slugs
  app.get(/.*/, async (req: Request, res: Response) => {
    const reqPath = req.path || '/'
    if (reqPath.startsWith('/api/')) {
      res.status(404).json({ error: 'API route not found' })
      return
    }
    if (path.extname(reqPath)) {
      res.status(404).type('text/plain').send('Not found')
      return
    }

    try {
      await ensureDatabaseSeeded()
      let statusCode = 200
      let pageTitle: string | null = null
      let pageDescription: string | null = null

      const projectMatch = reqPath.match(/^\/projects\/([^/]+)\/?$/)
      const validStaticRoutes = new Set([
        '/',
        '/admin',
        '/about',
        '/projects',
        '/skills',
        '/journey',
        '/services',
        '/contact',
        '/guide',
      ])

      if (projectMatch) {
        const slug = sanitizeSlug(projectMatch[1])
        const [proj] = await db.select().from(projects).where(eq(projects.slug, slug)).limit(1)
        if (!proj || !proj.published) {
          statusCode = 404
          pageTitle = 'Project Not Found — Sanjaya Lakshan'
        } else {
          pageTitle = `${proj.title} — Sanjaya Lakshan`
          pageDescription = proj.shortSummary
        }
      } else if (reqPath === '/admin') {
        pageTitle = 'Admin CMS — Sanjaya Lakshan'
      } else if (!validStaticRoutes.has(reqPath)) {
        statusCode = 404
        pageTitle = 'Page Not Found — Sanjaya Lakshan'
      }

      const templatePath = IS_PROD
        ? path.join(DIST_DIR, 'index.html')
        : path.join(SOURCES_DIR, 'index.html')
      let html = fs.readFileSync(templatePath, 'utf-8')

      if (pageTitle) {
        html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(pageTitle)}</title>`)
      }
      if (pageDescription) {
        html = html.replace(
          /<meta name="description" content="[^"]*"\s*\/?>/,
          `<meta name="description" content="${escapeHtml(pageDescription)}" />`,
        )
      }

      if (vite && !IS_PROD) {
        html = await vite.transformIndexHtml(req.originalUrl, html)
      }

      res.status(statusCode).set({ 'Content-Type': 'text/html' }).send(html)
    } catch (err) {
      console.error('HTML serve error:', err)
      res.status(500).send('Internal server error')
    }
  })

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT} (${IS_PROD ? 'production' : 'development'})`)
  })
}

createApp().catch((err) => {
  console.error('Fatal server startup error:', err)
  process.exit(1)
})
