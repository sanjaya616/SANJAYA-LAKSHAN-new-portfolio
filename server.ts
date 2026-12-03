import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import express from 'express'
import type { Request, Response, NextFunction } from 'express'
import { asc, desc, eq, and, count, inArray } from 'drizzle-orm'
import sharp from 'sharp'
import { z } from 'zod'
import { db } from './src/db/index.ts'
import {
  siteProfile,
  projects,
  projectMedia,
  mediaAssets,
  mediaBlobs,
  skills,
  journeyMilestones,
  services,
  contactMessages,
  auditLogs,
} from './src/db/schema.ts'
import { ensureDatabaseSeeded } from './src/db/seed.ts'
import { requireAuth, requireAdmin, isRequestAdmin } from './src/middleware/auth.ts'
import type { AuthenticatedRequest } from './src/middleware/auth.ts'
import profileSeed from './sources/data/profile.js'
import projectsSeed from './sources/data/projects.js'
import skillsSeed from './sources/data/skills.js'
import journeySeed from './sources/data/journey.js'
import servicesSeed from './sources/data/services.js'

const ROOT_DIR = process.cwd()
const DIST_DIR = path.resolve(ROOT_DIR, 'dist')
const SOURCES_DIR = path.resolve(ROOT_DIR, 'sources')
const UPLOAD_DIR = path.resolve(ROOT_DIR, 'uploads')
const CONTACT_QUEUE_PATH = path.resolve(ROOT_DIR, '.contact-retry-queue.json')

fs.mkdirSync(UPLOAD_DIR, { recursive: true })

function parseCliArg(key: string): string | null {
  const idx = process.argv.indexOf(key)
  if (idx !== -1 && process.argv[idx + 1] && !process.argv[idx + 1].startsWith('-')) {
    return process.argv[idx + 1]
  }
  return null
}

const IS_PROD = process.env.NODE_ENV === 'production'
const argPort = parseCliArg('--port') || parseCliArg('-p')
const PORT = Number(process.env.PORT) || (argPort ? Number(argPort) : 3000)
const argHost = parseCliArg('--host') || parseCliArg('-h')
const HOST = process.env.HOST || argHost || '0.0.0.0'

const ALLOWED_UPLOADS: Record<
  string,
  { ext: string; mime: string; isImage: boolean; checkMagic: (buf: Buffer) => boolean }
> = {
  'image/png': {
    ext: '.png',
    mime: 'image/png',
    isImage: true,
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
    isImage: true,
    checkMagic: (buf) => buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff,
  },
  'image/webp': {
    ext: '.webp',
    mime: 'image/webp',
    isImage: true,
    checkMagic: (buf) =>
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP',
  },
  'application/pdf': {
    ext: '.pdf',
    mime: 'application/pdf',
    isImage: false,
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

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '').replace(/\r?\n/g, ' ')
  const formulaGuarded = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str
  return `"${formulaGuarded.replace(/"/g, '""')}"`
}

async function persistMediaBlob(filename: string, mimeType: string, buf: Buffer): Promise<void> {
  if (!process.env.SQL_HOST) return
  const safeName = path.basename(filename)
  const dataBase64 = buf.toString('base64')
  await db
    .insert(mediaBlobs)
    .values({ filename: safeName, mimeType, dataBase64 })
    .onConflictDoUpdate({
      target: mediaBlobs.filename,
      set: { mimeType, dataBase64 },
    })
}

async function processUploadedAsset(
  buffer: Buffer,
  spec: { ext: string; mime: string; isImage: boolean },
  baseId: string,
): Promise<{
  filename: string
  url: string
  sizeBytes: number
  variants: Record<string, string>
}> {
  const originalFilename = `${baseId}${spec.ext}`
  const originalDest = path.resolve(UPLOAD_DIR, originalFilename)
  if (!originalDest.startsWith(UPLOAD_DIR + path.sep)) {
    throw new Error('Invalid upload destination')
  }

  if (!spec.isImage) {
    fs.writeFileSync(originalDest, buffer)
    await persistMediaBlob(originalFilename, spec.mime, buffer)
    return {
      filename: originalFilename,
      url: `/uploads/${originalFilename}`,
      sizeBytes: buffer.length,
      variants: { originalUrl: `/uploads/${originalFilename}` },
    }
  }

  // Strip EXIF and normalize rotation on original image
  const strippedPipeline = sharp(buffer, { failOnError: true }).rotate()
  const cleanedBuf =
    spec.mime === 'image/png'
      ? await strippedPipeline.clone().png({ compressionLevel: 9 }).toBuffer()
      : spec.mime === 'image/webp'
        ? await strippedPipeline.clone().webp({ quality: 90 }).toBuffer()
        : await strippedPipeline.clone().jpeg({ quality: 90, mozjpeg: true }).toBuffer()
  fs.writeFileSync(originalDest, cleanedBuf)

  // Generate WebP responsive variants + 16:9 game billboard crop
  const thumbName = `${baseId}-thumb.webp`
  const medName = `${baseId}-med.webp`
  const largeName = `${baseId}-lg.webp`
  const billboardName = `${baseId}-billboard.webp`

  const [thumbBuf, medBuf, largeBuf, billboardBuf] = await Promise.all([
    sharp(cleanedBuf)
      .resize({ width: 480, withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer(),
    sharp(cleanedBuf)
      .resize({ width: 960, withoutEnlargement: true })
      .webp({ quality: 84 })
      .toBuffer(),
    sharp(cleanedBuf)
      .resize({ width: 1600, withoutEnlargement: true })
      .webp({ quality: 86 })
      .toBuffer(),
    sharp(cleanedBuf)
      .resize({ width: 1280, height: 720, fit: 'cover', position: 'centre' })
      .webp({ quality: 85 })
      .toBuffer(),
  ])

  fs.writeFileSync(path.resolve(UPLOAD_DIR, thumbName), thumbBuf)
  fs.writeFileSync(path.resolve(UPLOAD_DIR, medName), medBuf)
  fs.writeFileSync(path.resolve(UPLOAD_DIR, largeName), largeBuf)
  fs.writeFileSync(path.resolve(UPLOAD_DIR, billboardName), billboardBuf)

  await Promise.all([
    persistMediaBlob(originalFilename, spec.mime, cleanedBuf),
    persistMediaBlob(thumbName, 'image/webp', thumbBuf),
    persistMediaBlob(medName, 'image/webp', medBuf),
    persistMediaBlob(largeName, 'image/webp', largeBuf),
    persistMediaBlob(billboardName, 'image/webp', billboardBuf),
  ])

  const variants = {
    originalUrl: `/uploads/${originalFilename}`,
    thumbnailUrl: `/uploads/${thumbName}`,
    mediumUrl: `/uploads/${medName}`,
    largeUrl: `/uploads/${largeName}`,
    billboardUrl: `/uploads/${billboardName}`,
  }

  return {
    filename: originalFilename,
    url: variants.largeUrl,
    sizeBytes: cleanedBuf.length,
    variants,
  }
}

async function removeAssetFilesAndBlobs(filename: string, variants?: Record<string, string> | null) {
  const candidates = new Set<string>([path.basename(filename)])
  if (variants && typeof variants === 'object') {
    for (const val of Object.values(variants)) {
      if (typeof val === 'string' && val.startsWith('/uploads/')) {
        candidates.add(path.basename(val))
      }
    }
  }
  const names = Array.from(candidates)
  for (const name of names) {
    const resolved = path.resolve(UPLOAD_DIR, name)
    if (resolved.startsWith(UPLOAD_DIR + path.sep) && fs.existsSync(resolved)) {
      try {
        fs.unlinkSync(resolved)
      } catch {
        // ignore missing unlink failure
      }
    }
  }
  if (process.env.SQL_HOST && names.length) {
    await db.delete(mediaBlobs).where(inArray(mediaBlobs.filename, names))
  }
}

interface QueuedContactEntry {
  queueId: string
  senderName: string
  senderEmail: string
  subject: string
  message: string
  createdAt: string
}

function readContactRetryQueue(): QueuedContactEntry[] {
  try {
    if (!fs.existsSync(CONTACT_QUEUE_PATH)) return []
    const raw = JSON.parse(fs.readFileSync(CONTACT_QUEUE_PATH, 'utf8'))
    return Array.isArray(raw) ? raw : []
  } catch {
    return []
  }
}

function writeContactRetryQueue(items: QueuedContactEntry[]): void {
  fs.writeFileSync(CONTACT_QUEUE_PATH, JSON.stringify(items, null, 2), 'utf8')
}

async function flushContactRetryQueue(): Promise<number> {
  if (!process.env.SQL_HOST) return 0
  const queued = readContactRetryQueue()
  if (!queued.length) return 0
  const remaining: QueuedContactEntry[] = []
  let flushed = 0
  for (const item of queued) {
    try {
      await db.insert(contactMessages).values({
        senderName: item.senderName,
        senderEmail: item.senderEmail,
        subject: item.subject,
        message: item.message,
        status: 'unread',
        createdAt: new Date(item.createdAt),
      })
      flushed += 1
    } catch {
      remaining.push(item)
    }
  }
  if (flushed > 0) {
    writeContactRetryQueue(remaining)
  }
  return flushed
}

async function writeAuditLog(
  actorEmail: string,
  action: string,
  entityType: string,
  entityId: string | number | null,
  details?: string,
): Promise<void> {
  if (!process.env.SQL_HOST) return
  try {
    await db.insert(auditLogs).values({
      actorEmail,
      action,
      entityType,
      entityId: entityId !== null ? String(entityId) : null,
      details: details || null,
    })
  } catch (err) {
    console.warn('Audit log write failed:', (err as Error)?.message)
  }
}

function isLoopbackIp(ip: string): boolean {
  return (
    !ip ||
    ip === 'unknown' ||
    ip === '127.0.0.1' ||
    ip === '::1' ||
    ip === '::ffff:127.0.0.1' ||
    ip.includes('127.0.0.1') ||
    ip === 'localhost'
  )
}

const contactRateMap = new Map<string, { count: number; resetAt: number }>()
function checkContactRateLimit(ip: string): boolean {
  if (isLoopbackIp(ip) && !IS_PROD) return true
  const now = Date.now()
  const entry = contactRateMap.get(ip)
  if (!entry || now > entry.resetAt) {
    contactRateMap.set(ip, { count: 1, resetAt: now + 10 * 60 * 1000 })
    return true
  }
  if (entry.count >= 15) return false
  entry.count += 1
  return true
}

const adminRateMap = new Map<string, { count: number; resetAt: number }>()
function adminRateLimiter(req: Request, res: Response, next: NextFunction): void {
  const ip = req.ip || 'unknown'
  if (isLoopbackIp(ip) && !IS_PROD) {
    next()
    return
  }
  const now = Date.now()
  const entry = adminRateMap.get(ip)
  if (!entry || now > entry.resetAt) {
    adminRateMap.set(ip, { count: 1, resetAt: now + 60 * 1000 })
    next()
    return
  }
  if (entry.count >= 180) {
    res.status(429).json({ error: 'Rate limit exceeded. Please wait before retrying.' })
    return
  }
  entry.count += 1
  next()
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
  interests: z.array(z.string().trim().min(1).max(300)).max(24).optional(),
  hobbies: z.array(z.string().trim().min(1).max(200)).max(20).optional(),
  introduction: z.array(z.string().trim().min(1).max(1000)).max(12),
  gameAboutText: z.string().trim().max(2000).nullable().optional(),
  photoWall: z
    .array(
      z.object({
        url: z.string().min(1).max(1000),
        caption: z.string().trim().max(255).optional(),
        alt: z.string().trim().max(255).optional(),
      }),
    )
    .max(24)
    .optional(),
  email: z.string().trim().email().max(255),
  phone: z.string().trim().min(3).max(80),
  githubUrl: z.string().trim().url().max(500),
  linkedinUrl: z.string().trim().url().max(500),
  profileImageUrl: z.string().nullable().optional(),
  profileImageAlt: z.string().trim().max(255).nullable().optional(),
  resumeUrl: z.string().nullable().optional(),
  fullCvUrl: z.string().nullable().optional(),
  availabilityStatus: z.string().trim().min(2).max(120).optional(),
  availabilityNote: z.string().trim().max(500).nullable().optional(),
  aboutDetails: z
    .object({
      background: z.string().trim().max(2000).optional(),
      problemSolvingApproach: z.string().trim().max(2000).optional(),
      futureGoals: z.string().trim().max(2000).optional(),
      interests: z.array(z.string().trim().min(1).max(300)).max(20).optional(),
    })
    .optional(),
  experienceEntries: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(120),
        organization: z.string().trim().min(1).max(255),
        role: z.string().trim().min(1).max(255),
        period: z.string().trim().min(1).max(120),
        location: z.string().trim().max(255).optional(),
        description: z.string().trim().min(1).max(2000),
        responsibilities: z.array(z.string().trim().min(1).max(400)).max(20).optional(),
        technologies: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
        deliverables: z.array(z.string().trim().min(1).max(400)).max(20).optional(),
      }),
    )
    .max(20)
    .optional(),
  highlights: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(120),
        kicker: z.string().trim().min(1).max(120),
        title: z.string().trim().min(1).max(255),
        description: z.string().trim().min(1).max(1000),
      }),
    )
    .max(20)
    .optional(),
  achievements: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(120),
        title: z.string().trim().min(1).max(255),
        period: z.string().trim().max(120).optional(),
        issuer: z.string().trim().max(255).optional(),
        description: z.string().trim().max(1200).optional(),
        imageUrl: z.string().nullable().optional(),
        linkUrl: z.string().nullable().optional(),
      }),
    )
    .max(30)
    .optional(),
  certifications: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(120),
        title: z.string().trim().min(1).max(255),
        issuer: z.string().trim().min(1).max(255),
        period: z.string().trim().max(120).optional(),
        description: z.string().trim().max(1000).optional(),
        imageUrl: z.string().nullable().optional(),
        credentialUrl: z.string().nullable().optional(),
      }),
    )
    .max(30)
    .optional(),
  seoTitle: z.string().trim().max(255).nullable().optional(),
  seoDescription: z.string().trim().max(500).nullable().optional(),
  socialShareImageUrl: z.string().nullable().optional(),
  sectionVisibility: z
    .object({
      about: z.boolean(),
      projects: z.boolean(),
      skills: z.boolean(),
      journey: z.boolean(),
      experience: z.boolean().optional(),
      highlights: z.boolean().optional(),
      achievements: z.boolean().optional(),
      certifications: z.boolean().optional(),
      services: z.boolean(),
      contact: z.boolean(),
      world3d: z.boolean(),
    })
    .optional(),
})

const projectInputSchema = z.object({
  slug: z.string().trim().min(2).max(160),
  projectNumber: z.string().trim().max(16).nullable().optional(),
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
  year: z.string().trim().max(120).nullable().optional(),
  role: z.string().trim().min(2).max(255),
  teamType: z.string().trim().max(120).nullable().optional(),
  shortSummary: z.string().trim().min(4).max(1200),
  overview: z.string().trim().min(4).max(3000),
  problemSolved: z.string().trim().max(3000).nullable().optional(),
  whyCreated: z.string().trim().max(3000).nullable().optional(),
  objectives: z.array(z.string().trim().min(1).max(400)).max(20).optional(),
  implementedFeatures: z.array(z.string().trim().min(1).max(400)).max(30).optional(),
  plannedFeatures: z.array(z.string().trim().min(1).max(400)).max(30).optional(),
  futureImprovements: z.array(z.string().trim().min(1).max(400)).max(30).optional(),
  technologies: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
  groupedStack: z.record(z.string(), z.array(z.string().trim().min(1).max(80))).optional(),
  contribution: z.string().trim().max(3000).nullable().optional(),
  architecture: z.string().trim().max(3000).nullable().optional(),
  challengePairs: z
    .array(z.object({ title: z.string().trim().max(255), detail: z.string().trim().max(2000) }))
    .max(12)
    .optional(),
  processSteps: z.array(z.string().trim().min(1).max(500)).max(20).optional(),
  implementationDetails: z.string().trim().min(4).max(4000),
  challenges: z.string().trim().max(3000).nullable().optional(),
  solutions: z.string().trim().max(3000).nullable().optional(),
  results: z.string().trim().max(3000).nullable().optional(),
  lessonsLearned: z.string().trim().max(3000).nullable().optional(),
  liveUrl: z.string().nullable().optional(),
  repoUrl: z.string().nullable().optional(),
  docsUrl: z.string().nullable().optional(),
  videoUrl: z.string().nullable().optional(),
  caseStudyPdfUrl: z.string().nullable().optional(),
  coverImageUrl: z.string().nullable().optional(),
  billboardImageUrl: z.string().nullable().optional(),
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
  imageUrl: z.string().nullable().optional(),
  externalLink: z.string().nullable().optional(),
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
  exampleSlugs: z.array(z.string().trim().min(1).max(160)).max(12).optional(),
  sortOrder: z.number().int().min(0).max(1000).optional(),
  published: z.boolean().optional(),
})

function buildStaticFallbackPayload() {
  const normalizedProjects = projectsSeed
    .filter((p) => p.published !== false)
    .map((p, idx) => ({
      ...p,
      slug: p.slug || p.id,
      projectNumber: p.projectNumber || String(idx + 1).padStart(2, '0'),
      sortOrder: p.sortOrder ?? idx + 1,
      published: p.published ?? true,
      shortSummary: p.shortDescription || p.overview,
      problemSolved: p.problem || p.problemSolved || null,
      contribution: p.contributions || p.contribution || null,
      docsUrl: p.documentationUrl || p.docsUrl || null,
      coverImageUrl: p.gallery?.[0]?.url || (p.images?.[0] ? `/projects/images/${p.images[0]}` : null),
      billboardImageUrl: p.gallery?.[0]?.url || (p.images?.[0] ? `/projects/images/${p.images[0]}` : null),
      media: (p.gallery || []).map((g, gIdx) => ({
        imageUrl: g.url,
        altText: g.alt,
        caption: g.caption || '',
        isCover: Boolean(g.isCover ?? gIdx === 0),
      })),
    }))

  return {
    profile: profileSeed,
    projects: normalizedProjects,
    skills: skillsSeed.map((s, idx) => ({ ...s, slug: s.id, items: s.skills || [], sortOrder: idx + 1 })),
    journey: journeySeed.map((j, idx) => ({ ...j, slug: j.id, sortOrder: idx + 1 })),
    services: servicesSeed.map((s, idx) => ({ ...s, slug: s.id, sortOrder: idx + 1 })),
  }
}

async function buildPublicPayload() {
  if (!process.env.SQL_HOST) {
    return buildStaticFallbackPayload()
  }

  try {
    await ensureDatabaseSeeded()
    await flushContactRetryQueue()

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
        const billboard = p.billboardImageUrl || cover
        return {
          ...p,
          coverImageUrl: cover,
          billboardImageUrl: billboard,
          media: gallery,
        }
      }),
      skills: skillRows,
      journey: journeyRows,
      services: serviceRows,
    }
  } catch (err) {
    console.warn('Database unavailable for public payload, serving verified static dataset:', (err as Error)?.message)
    return buildStaticFallbackPayload()
  }
}

async function createApp() {
  const app = express()
  app.set('trust proxy', true)

  // Security headers across all responses
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Frame-Options', 'SAMEORIGIN')
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
    if (IS_PROD) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
    }
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        // 'unsafe-eval' is required by Three.js KTX2Loader basis_transcoder Emscripten embind blob workers
        "script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' https://apis.google.com https://*.firebaseapp.com",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "img-src 'self' data: blob: https:",
        "font-src 'self' data: https://fonts.gstatic.com",
        "connect-src 'self' blob: data: ws: wss: https://*.googleapis.com https://*.firebaseio.com https://securetoken.googleapis.com https://identitytoolkit.googleapis.com https://api.github.com",
        "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com https://www.youtube.com https://player.vimeo.com",
        "worker-src 'self' blob:",
        "object-src 'none'",
        "base-uri 'self'",
      ].join('; '),
    )
    next()
  })

  app.use('/api/admin', adminRateLimiter, (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Vary', 'Authorization')
    next()
  })

  app.use('/api/auth', (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Vary', 'Authorization')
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
        if (!process.env.SQL_HOST) {
          res.status(503).json({ error: 'Database storage is unavailable.' })
          return
        }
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
        const baseId = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`
        const processed = await processUploadedAsset(buffer, spec, baseId)

        const rawAlt = typeof req.headers['x-alt-text'] === 'string' ? req.headers['x-alt-text'] : ''
        let altText = rawAlt
        try {
          altText = decodeURIComponent(rawAlt)
        } catch {
          // Keep raw fallback
        }

        const [inserted] = await db
          .insert(mediaAssets)
          .values({
            filename: processed.filename,
            originalName: safeOriginal,
            mimeType: spec.mime,
            sizeBytes: processed.sizeBytes,
            url: processed.url,
            variants: processed.variants,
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

  app.post(
    '/api/admin/media/:id/replace',
    requireAuth,
    requireAdmin,
    express.raw({
      type: ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'],
      limit: '10mb',
    }),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        if (!process.env.SQL_HOST) {
          res.status(503).json({ error: 'Database storage is unavailable.' })
          return
        }
        const id = Number(req.params.id)
        if (!Number.isInteger(id) || id <= 0) {
          res.status(400).json({ error: 'Invalid asset id' })
          return
        }

        const [existing] = await db.select().from(mediaAssets).where(eq(mediaAssets.id, id)).limit(1)
        if (!existing) {
          res.status(404).json({ error: 'Asset not found' })
          return
        }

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

        const rawNameHeader = typeof req.headers['x-file-name'] === 'string' ? req.headers['x-file-name'] : existing.originalName
        let decodedName = rawNameHeader
        try {
          decodedName = decodeURIComponent(rawNameHeader)
        } catch {
          // Keep raw fallback
        }
        const safeOriginal = path.basename(decodedName).slice(0, 180) || existing.originalName
        const baseId = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`
        const processed = await processUploadedAsset(buffer, spec, baseId)

        const oldUrl = existing.url
        const newUrl = processed.url

        const [updated] = await db
          .update(mediaAssets)
          .set({
            filename: processed.filename,
            originalName: safeOriginal,
            mimeType: spec.mime,
            sizeBytes: processed.sizeBytes,
            url: newUrl,
            variants: processed.variants,
          })
          .where(eq(mediaAssets.id, id))
          .returning()

        // Propagate updated URL cleanly across references
        await db.update(projectMedia).set({ imageUrl: newUrl }).where(eq(projectMedia.imageUrl, oldUrl))
        await db.update(projects).set({ coverImageUrl: newUrl }).where(eq(projects.coverImageUrl, oldUrl))
        await db.update(projects).set({ billboardImageUrl: newUrl }).where(eq(projects.billboardImageUrl, oldUrl))
        await db.update(journeyMilestones).set({ imageUrl: newUrl }).where(eq(journeyMilestones.imageUrl, oldUrl))

        const [profileRow] = await db.select().from(siteProfile).limit(1)
        if (profileRow) {
          const pPatch: Record<string, string> = {}
          if (profileRow.profileImageUrl === oldUrl) pPatch.profileImageUrl = newUrl
          if (profileRow.resumeUrl === oldUrl) pPatch.resumeUrl = newUrl
          if (profileRow.fullCvUrl === oldUrl) pPatch.fullCvUrl = newUrl
          if (profileRow.socialShareImageUrl === oldUrl) pPatch.socialShareImageUrl = newUrl
          if (Object.keys(pPatch).length) {
            await db.update(siteProfile).set(pPatch).where(eq(siteProfile.id, profileRow.id))
          }
        }

        await removeAssetFilesAndBlobs(existing.filename, existing.variants)

        await writeAuditLog(req.authUser!.email, 'replace', 'media_asset', id, `${existing.originalName} -> ${safeOriginal}`)
        res.json({ asset: updated })
      } catch (err) {
        console.error('Replace upload error:', err)
        res.status(500).json({ error: 'Failed to replace uploaded file.' })
      }
    },
  )

  app.use(express.json({ limit: '1mb' }))

  // Confined upload file serving with Cloud SQL media blob hydration fallback
  app.get('/uploads/:filename', async (req: Request, res: Response) => {
    const requested = path.basename(String(req.params.filename || ''))
    if (!requested || requested.includes('..')) {
      res.status(400).send('Invalid filename')
      return
    }
    const resolved = path.resolve(UPLOAD_DIR, requested)
    if (!resolved.startsWith(UPLOAD_DIR + path.sep)) {
      res.status(400).send('Invalid filename')
      return
    }
    if (fs.existsSync(resolved)) {
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
      res.sendFile(resolved)
      return
    }
    if (process.env.SQL_HOST) {
      try {
        const [blob] = await db
          .select({ mimeType: mediaBlobs.mimeType, dataBase64: mediaBlobs.dataBase64 })
          .from(mediaBlobs)
          .where(eq(mediaBlobs.filename, requested))
          .limit(1)
        if (blob) {
          const buf = Buffer.from(blob.dataBase64, 'base64')
          fs.mkdirSync(UPLOAD_DIR, { recursive: true })
          try {
            fs.writeFileSync(resolved, buf)
          } catch {
            // Serve directly even if ephemeral disk is read-only
          }
          res.setHeader('Content-Type', blob.mimeType || 'application/octet-stream')
          res.setHeader('X-Content-Type-Options', 'nosniff')
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
          res.send(buf)
          return
        }
      } catch (err) {
        console.error('Media blob hydration error:', err)
      }
    }
    res.status(404).send('File not found')
  })

  // Health
  app.get('/api/health', async (_req: Request, res: Response) => {
    if (!process.env.SQL_HOST) {
      res.json({ ok: true, mode: 'static-fallback' })
      return
    }
    try {
      await ensureDatabaseSeeded()
      await flushContactRetryQueue()
      res.json({ ok: true, mode: 'database' })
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
    const slug = sanitizeSlug(String(req.params.slug || ''))
    const wantsPreview = req.query.preview === '1'
    const allowPreview = wantsPreview ? await isRequestAdmin(req) : false

    if (process.env.SQL_HOST) {
      try {
        await ensureDatabaseSeeded()
        const [projectRow] = await db
          .select()
          .from(projects)
          .where(eq(projects.slug, slug))
          .limit(1)

        if (!projectRow || (!projectRow.published && !allowPreview)) {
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

        const cover =
          projectRow.coverImageUrl ||
          gallery.find((g) => g.isCover)?.imageUrl ||
          gallery[0]?.imageUrl ||
          null

        res.json({
          project: {
            ...projectRow,
            coverImageUrl: cover,
            billboardImageUrl: projectRow.billboardImageUrl || cover,
            media: gallery,
          },
          isPreview: !projectRow.published && allowPreview,
          relatedProjects: related,
        })
        return
      } catch (err) {
        console.warn('Project detail DB fallback triggered:', (err as Error)?.message)
      }
    }

    const fallbackPayload = buildStaticFallbackPayload()
    const match = fallbackPayload.projects.find((p) => p.slug === slug || p.id === slug)
    if (!match) {
      res.status(404).json({ error: 'Project not found' })
      return
    }
    const related = fallbackPayload.projects
      .filter((p) => p.slug !== match.slug)
      .sort((a, b) => {
        const aScore = a.category === match.category ? 2 : a.featured ? 1 : 0
        const bScore = b.category === match.category ? 2 : b.featured ? 1 : 0
        return bScore - aScore
      })
      .slice(0, 3)
    res.json({ project: match, relatedProjects: related })
  })

  // Public contact message submission (PostgreSQL + durable file retry queue, zero silent RAM drop)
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

      if (process.env.SQL_HOST) {
        try {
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

          if (saved) {
            await flushContactRetryQueue().catch(() => 0)
            res.status(201).json({ ok: true, id: saved.id, createdAt: saved.createdAt, persisted: 'database' })
            return
          }
        } catch (dbErr) {
          console.warn('PostgreSQL contact save failed, enqueueing durably on disk:', (dbErr as Error)?.message)
        }
      }

      // Durable retry queue stored on disk so transient DB outages never lose submissions
      try {
        const createdAt = new Date().toISOString()
        const queue = readContactRetryQueue()
        const queueId = crypto.randomUUID()
        queue.unshift({
          queueId,
          senderName: parsed.data.senderName,
          senderEmail: parsed.data.senderEmail,
          subject: parsed.data.subject,
          message: parsed.data.message,
          createdAt,
        })
        writeContactRetryQueue(queue.slice(0, 200))
        res.status(201).json({ ok: true, id: queueId, createdAt, persisted: 'retry-queue' })
        return
      } catch (diskErr) {
        console.error('Durable contact queue write failed:', diskErr)
        res.status(503).json({
          error: 'Unable to save message while storage is unavailable. Please email Sanjaya directly.',
        })
      }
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
    if (!process.env.SQL_HOST) {
      res.status(503).json({ error: 'Cloud SQL database connection not configured.' })
      return
    }
    try {
      await ensureDatabaseSeeded()
      await flushContactRetryQueue().catch(() => 0)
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

      const assetSizes = await db.select({ sizeBytes: mediaAssets.sizeBytes }).from(mediaAssets)
      const totalMediaBytes = assetSizes.reduce((acc, row) => acc + (row.sizeBytes || 0), 0)

      const recentMessages = await db
        .select()
        .from(contactMessages)
        .orderBy(desc(contactMessages.createdAt))
        .limit(5)
      const recentLogs = await db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(12)
      const pendingQueue = readContactRetryQueue().length

      res.json({
        counts: {
          projects: projCount.total,
          publishedProjects: pubProjCount.total,
          draftProjects: Math.max(0, projCount.total - pubProjCount.total),
          skills: skillCount.total,
          journey: journeyCount.total,
          services: serviceCount.total,
          mediaAssets: mediaCount.total,
          mediaBytes: totalMediaBytes,
          messages: msgCount.total,
          unreadMessages: unreadCount.total,
        },
        health: {
          databaseConnected: true,
          databaseMode: 'Cloud SQL PostgreSQL',
          storageMode: process.env.SQL_HOST ? 'Cloud SQL Durable Media + Local Cache' : 'Local Disk (/uploads)',
          pendingContactQueue: pendingQueue,
        },
        recentMessages,
        recentLogs,
      })
    } catch (err) {
      console.error('Admin overview error:', err)
      res.status(500).json({ error: 'Failed to load admin overview' })
    }
  })

  // GitHub repo autofill helper (strict github.com URL allowlist)
  app.post('/api/admin/github-preview', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const repoUrlInput = typeof req.body?.repoUrl === 'string' ? req.body.repoUrl.trim() : ''
      const match = repoUrlInput.match(/^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(?:\/|\.git|$)/)
      if (!match) {
        res.status(400).json({ error: 'Enter a valid public https://github.com/owner/repo URL.' })
        return
      }
      const [, owner, rawRepo] = match
      const repo = rawRepo.replace(/\.git$/, '')
      const ghHeaders: Record<string, string> = {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'sanjaya-lakshan-portfolio-cms',
      }
      if (process.env.GITHUB_TOKEN) {
        ghHeaders.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`
      }

      const [repoRes, langRes, readmeRes] = await Promise.all([
        fetch(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, { headers: ghHeaders }),
        fetch(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/languages`, { headers: ghHeaders }),
        fetch(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/readme`, { headers: ghHeaders }),
      ])

      if (!repoRes.ok) {
        res.status(repoRes.status === 404 ? 404 : 502).json({
          error: repoRes.status === 404 ? 'Repository not found on GitHub.' : 'Unable to reach GitHub API.',
        })
        return
      }

      const repoJson = (await repoRes.json()) as Record<string, unknown>
      const langJson = langRes.ok ? ((await langRes.json()) as Record<string, number>) : {}
      let readmeSummary = ''
      if (readmeRes.ok) {
        const readmeJson = (await readmeRes.json()) as { content?: string }
        if (readmeJson.content) {
          const decoded = Buffer.from(readmeJson.content, 'base64').toString('utf8')
          readmeSummary = decoded
            .replace(/^#.*$/gm, '')
            .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
            .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
            .replace(/```[\s\S]*?```/g, '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 900)
        }
      }

      const topics = Array.isArray(repoJson.topics) ? repoJson.topics.filter((t): t is string => typeof t === 'string') : []
      const langs = Object.keys(langJson)
      const technologies = Array.from(new Set([...langs, ...topics])).slice(0, 14)

      res.json({
        preview: {
          title: String(repoJson.name || repo)
            .replace(/[-_]+/g, ' ')
            .replace(/\b\w/g, (c) => c.toUpperCase()),
          slug: sanitizeSlug(String(repoJson.name || repo)),
          shortSummary: String(repoJson.description || readmeSummary || '').slice(0, 260),
          overview: readmeSummary || String(repoJson.description || ''),
          technologies,
          repoUrl: sanitizeOptionalUrl(repoJson.html_url) || `https://github.com/${owner}/${repo}`,
          liveUrl: sanitizeOptionalUrl(repoJson.homepage) || '',
          year: typeof repoJson.created_at === 'string' ? repoJson.created_at.slice(0, 4) : '',
        },
      })
    } catch (err) {
      console.error('GitHub preview error:', err)
      res.status(500).json({ error: 'Failed to inspect GitHub repository.' })
    }
  })

  // Admin Profile & SEO Settings
  app.get('/api/admin/profile', requireAuth, requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    try {
      await ensureDatabaseSeeded()
      const [row] = await db.select().from(siteProfile).limit(1)
      res.json({ profile: row || null })
    } catch (err) {
      console.error('Admin profile get error:', err)
      res.status(500).json({ error: 'Failed to load profile' })
    }
  })

  app.put('/api/admin/profile', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    try {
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
        interests: data.interests !== undefined ? data.interests : existing?.interests || [],
        hobbies: data.hobbies !== undefined ? data.hobbies : existing?.hobbies || [],
        introduction: data.introduction,
        gameAboutText:
          data.gameAboutText !== undefined ? data.gameAboutText || null : existing?.gameAboutText || null,
        photoWall:
          data.photoWall !== undefined
            ? data.photoWall
                .map((p) => ({
                  url: sanitizeOptionalUrl(p.url) || '',
                  caption: p.caption || '',
                  alt: p.alt || '',
                }))
                .filter((p) => Boolean(p.url))
            : existing?.photoWall || [],
        email: data.email,
        phone: data.phone,
        githubUrl: data.githubUrl,
        linkedinUrl: data.linkedinUrl,
        profileImageUrl: sanitizeOptionalUrl(data.profileImageUrl),
        profileImageAlt: data.profileImageAlt || null,
        resumeUrl: sanitizeOptionalUrl(data.resumeUrl),
        fullCvUrl: data.fullCvUrl !== undefined ? sanitizeOptionalUrl(data.fullCvUrl) : existing?.fullCvUrl || null,
        availabilityStatus:
          data.availabilityStatus || existing?.availabilityStatus || 'Available for freelance & collaborations',
        availabilityNote:
          data.availabilityNote !== undefined ? data.availabilityNote || null : existing?.availabilityNote || null,
        aboutDetails: data.aboutDetails !== undefined ? data.aboutDetails : existing?.aboutDetails || {},
        experienceEntries:
          data.experienceEntries !== undefined ? data.experienceEntries : existing?.experienceEntries || [],
        highlights: data.highlights !== undefined ? data.highlights : existing?.highlights || [],
        achievements:
          data.achievements !== undefined
            ? data.achievements.map((a) => ({
                ...a,
                imageUrl: sanitizeOptionalUrl(a.imageUrl),
                linkUrl: sanitizeOptionalUrl(a.linkUrl),
              }))
            : existing?.achievements || [],
        certifications:
          data.certifications !== undefined
            ? data.certifications.map((c) => ({
                ...c,
                imageUrl: sanitizeOptionalUrl(c.imageUrl),
                credentialUrl: sanitizeOptionalUrl(c.credentialUrl),
              }))
            : existing?.certifications || [],
        seoTitle: data.seoTitle || null,
        seoDescription: data.seoDescription || null,
        socialShareImageUrl: sanitizeOptionalUrl(data.socialShareImageUrl) || '/social/share-image.png',
        sectionVisibility: {
          about: true,
          projects: true,
          skills: true,
          journey: true,
          experience: true,
          highlights: true,
          achievements: false,
          certifications: false,
          services: true,
          contact: true,
          world3d: true,
          ...(existing?.sectionVisibility || {}),
          ...(data.sectionVisibility || {}),
        },
        updatedAt: new Date(),
      }

      const updated = existing
        ? (await db.update(siteProfile).set(nextValues).where(eq(siteProfile.id, existing.id)).returning())[0]
        : (await db.insert(siteProfile).values(nextValues).returning())[0]

      await writeAuditLog(req.authUser!.email, 'update', 'site_profile', updated.id, updated.displayName)
      res.json({ profile: updated })
    } catch (err) {
      console.error('Admin profile save error:', err)
      res.status(500).json({ error: 'Failed to update profile' })
    }
  })

  // Admin Projects CRUD
  app.get('/api/admin/projects', requireAuth, requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    try {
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
    } catch (err) {
      console.error('Admin projects load error:', err)
      res.status(500).json({ error: 'Failed to load projects' })
    }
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
      const cover = sanitizeOptionalUrl(d.coverImageUrl)
      const [created] = await db
        .insert(projects)
        .values({
          slug,
          projectNumber: d.projectNumber || null,
          title: d.title,
          titleSmall: d.titleSmall || [d.title.slice(0, 12)],
          category: d.category,
          galleryCategories: d.galleryCategories || [d.category],
          status: d.status,
          statusType: d.statusType,
          featured: Boolean(d.featured),
          published: d.published ?? true,
          sortOrder: d.sortOrder ?? 99,
          projectDate: d.projectDate || d.year || null,
          year: d.year || d.projectDate || null,
          role: d.role,
          teamType: d.teamType || null,
          shortSummary: d.shortSummary,
          overview: d.overview,
          problemSolved: d.problemSolved || null,
          whyCreated: d.whyCreated || null,
          objectives: d.objectives || [],
          implementedFeatures: d.implementedFeatures || [],
          plannedFeatures: d.plannedFeatures || [],
          futureImprovements: d.futureImprovements || d.plannedFeatures || [],
          technologies: d.technologies || [],
          groupedStack: d.groupedStack || {},
          contribution: d.contribution || null,
          architecture: d.architecture || null,
          challengePairs: d.challengePairs || [],
          processSteps: d.processSteps || [],
          implementationDetails: d.implementationDetails,
          challenges: d.challenges || null,
          solutions: d.solutions || null,
          results: d.results || null,
          lessonsLearned: d.lessonsLearned || null,
          liveUrl: sanitizeOptionalUrl(d.liveUrl),
          repoUrl: sanitizeOptionalUrl(d.repoUrl),
          docsUrl: sanitizeOptionalUrl(d.docsUrl),
          videoUrl: sanitizeOptionalUrl(d.videoUrl),
          caseStudyPdfUrl: sanitizeOptionalUrl(d.caseStudyPdfUrl),
          coverImageUrl: cover,
          billboardImageUrl: sanitizeOptionalUrl(d.billboardImageUrl) || cover,
          coverImageAlt: d.coverImageAlt || null,
          attributesRole: d.attributesRole || d.teamType || d.role,
          attributesAt: d.attributesAt || d.status,
          attributesWith: d.attributesWith || (d.technologies || []).slice(0, 2),
          versions: [],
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
      const [existing] = await db.select().from(projects).where(eq(projects.id, id)).limit(1)
      if (!existing) {
        res.status(404).json({ error: 'Project not found' })
        return
      }

      // Append up to 10 snapshots for version restore
      const prevVersions = Array.isArray(existing.versions) ? existing.versions : []
      const snapshot = {
        savedAt: new Date().toISOString(),
        savedBy: req.authUser!.email,
        title: existing.title,
        shortSummary: existing.shortSummary,
        overview: existing.overview,
        problemSolved: existing.problemSolved,
        whyCreated: existing.whyCreated,
        implementationDetails: existing.implementationDetails,
        challenges: existing.challenges,
        solutions: existing.solutions,
        results: existing.results,
        lessonsLearned: existing.lessonsLearned,
      }
      const nextVersions = [snapshot, ...prevVersions].slice(0, 10)
      const cover = sanitizeOptionalUrl(d.coverImageUrl)

      const [updated] = await db
        .update(projects)
        .set({
          slug,
          projectNumber: d.projectNumber ?? existing.projectNumber ?? null,
          title: d.title,
          titleSmall: d.titleSmall || [d.title.slice(0, 12)],
          category: d.category,
          galleryCategories: d.galleryCategories || [d.category],
          status: d.status,
          statusType: d.statusType,
          featured: Boolean(d.featured),
          published: d.published ?? true,
          sortOrder: d.sortOrder ?? 0,
          projectDate: d.projectDate || d.year || null,
          year: d.year || d.projectDate || null,
          role: d.role,
          teamType: d.teamType || null,
          shortSummary: d.shortSummary,
          overview: d.overview,
          problemSolved: d.problemSolved || null,
          whyCreated: d.whyCreated || null,
          objectives: d.objectives || [],
          implementedFeatures: d.implementedFeatures || [],
          plannedFeatures: d.plannedFeatures || [],
          futureImprovements: d.futureImprovements || d.plannedFeatures || [],
          technologies: d.technologies || [],
          groupedStack: d.groupedStack !== undefined ? d.groupedStack : existing.groupedStack || {},
          contribution: d.contribution || null,
          architecture: d.architecture || null,
          challengePairs: d.challengePairs !== undefined ? d.challengePairs : existing.challengePairs || [],
          processSteps: d.processSteps !== undefined ? d.processSteps : existing.processSteps || [],
          implementationDetails: d.implementationDetails,
          challenges: d.challenges || null,
          solutions: d.solutions || null,
          results: d.results || null,
          lessonsLearned: d.lessonsLearned || null,
          liveUrl: sanitizeOptionalUrl(d.liveUrl),
          repoUrl: sanitizeOptionalUrl(d.repoUrl),
          docsUrl: sanitizeOptionalUrl(d.docsUrl),
          videoUrl: sanitizeOptionalUrl(d.videoUrl),
          caseStudyPdfUrl: sanitizeOptionalUrl(d.caseStudyPdfUrl),
          coverImageUrl: cover,
          billboardImageUrl: sanitizeOptionalUrl(d.billboardImageUrl) || cover,
          coverImageAlt: d.coverImageAlt || null,
          attributesRole: d.attributesRole || d.teamType || d.role,
          attributesAt: d.attributesAt || d.status,
          attributesWith: d.attributesWith || (d.technologies || []).slice(0, 2),
          versions: nextVersions,
          updatedAt: new Date(),
        })
        .where(eq(projects.id, id))
        .returning()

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

  app.post('/api/admin/projects/:id/duplicate', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const id = Number(req.params.id)
      const [source] = await db.select().from(projects).where(eq(projects.id, id)).limit(1)
      if (!source) {
        res.status(404).json({ error: 'Project not found' })
        return
      }
      const suffix = crypto.randomUUID().slice(0, 4)
      const newSlug = sanitizeSlug(`${source.slug}-copy-${suffix}`)
      const [created] = await db
        .insert(projects)
        .values({
          ...source,
          id: undefined,
          slug: newSlug,
          title: `${source.title} (Copy)`,
          published: false,
          featured: false,
          versions: [],
          createdAt: new Date(),
          updatedAt: new Date(),
        })
        .returning()
      await writeAuditLog(req.authUser!.email, 'duplicate', 'project', created.id, `${source.slug} -> ${newSlug}`)
      res.status(201).json({ project: { ...created, media: [] } })
    } catch (err) {
      console.error('Duplicate project error:', err)
      res.status(500).json({ error: 'Failed to duplicate project' })
    }
  })

  app.post('/api/admin/projects/:id/restore-version', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const id = Number(req.params.id)
      const versionIdx = Number(req.body?.index)
      const [existing] = await db.select().from(projects).where(eq(projects.id, id)).limit(1)
      if (!existing || !Array.isArray(existing.versions) || !existing.versions[versionIdx]) {
        res.status(404).json({ error: 'Version snapshot not found' })
        return
      }
      const snap = existing.versions[versionIdx] as Record<string, unknown>
      const [updated] = await db
        .update(projects)
        .set({
          title: typeof snap.title === 'string' ? snap.title : existing.title,
          shortSummary: typeof snap.shortSummary === 'string' ? snap.shortSummary : existing.shortSummary,
          overview: typeof snap.overview === 'string' ? snap.overview : existing.overview,
          problemSolved: typeof snap.problemSolved === 'string' ? snap.problemSolved : existing.problemSolved,
          whyCreated: typeof snap.whyCreated === 'string' ? snap.whyCreated : existing.whyCreated,
          implementationDetails:
            typeof snap.implementationDetails === 'string' ? snap.implementationDetails : existing.implementationDetails,
          challenges: typeof snap.challenges === 'string' ? snap.challenges : existing.challenges,
          solutions: typeof snap.solutions === 'string' ? snap.solutions : existing.solutions,
          results: typeof snap.results === 'string' ? snap.results : existing.results,
          lessonsLearned: typeof snap.lessonsLearned === 'string' ? snap.lessonsLearned : existing.lessonsLearned,
          updatedAt: new Date(),
        })
        .where(eq(projects.id, id))
        .returning()
      const media = await db
        .select()
        .from(projectMedia)
        .where(eq(projectMedia.projectId, updated.id))
        .orderBy(asc(projectMedia.sortOrder), asc(projectMedia.id))
      await writeAuditLog(req.authUser!.email, 'restore_version', 'project', id, `index ${versionIdx}`)
      res.json({ project: { ...updated, media } })
    } catch (err) {
      console.error('Restore version error:', err)
      res.status(500).json({ error: 'Failed to restore project version' })
    }
  })

  app.patch('/api/admin/projects/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const id = Number(req.params.id)
      const schema = z.object({
        published: z.boolean().optional(),
        featured: z.boolean().optional(),
        sortOrder: z.number().int().min(0).max(10000).optional(),
        billboardImageUrl: z.string().nullable().optional(),
      })
      const parsed = schema.safeParse(req.body)
      if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
        res.status(400).json({ error: 'Invalid project patch payload' })
        return
      }
      const patch: Record<string, unknown> = { updatedAt: new Date() }
      if (typeof parsed.data.published === 'boolean') patch.published = parsed.data.published
      if (typeof parsed.data.featured === 'boolean') patch.featured = parsed.data.featured
      if (typeof parsed.data.sortOrder === 'number') patch.sortOrder = parsed.data.sortOrder
      if (parsed.data.billboardImageUrl !== undefined) {
        patch.billboardImageUrl = sanitizeOptionalUrl(parsed.data.billboardImageUrl)
      }

      const [updated] = await db.update(projects).set(patch).where(eq(projects.id, id)).returning()
      if (!updated) {
        res.status(404).json({ error: 'Project not found' })
        return
      }
      await writeAuditLog(
        req.authUser!.email,
        typeof parsed.data.published === 'boolean' ? (parsed.data.published ? 'publish' : 'unpublish') : 'patch',
        'project',
        updated.id,
        updated.slug,
      )
      res.json({ project: updated })
    } catch (err) {
      console.error('Patch project error:', err)
      res.status(500).json({ error: 'Failed to update project' })
    }
  })

  app.post('/api/admin/projects/reorder', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    try {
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
    } catch (err) {
      console.error('Reorder projects error:', err)
      res.status(500).json({ error: 'Failed to reorder projects' })
    }
  })

  app.delete('/api/admin/projects/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    try {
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
    } catch (err) {
      console.error('Delete project error:', err)
      res.status(500).json({ error: 'Failed to delete project' })
    }
  })

  // Project Media Gallery CRUD
  app.post('/api/admin/projects/:id/media', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    try {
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
    } catch (err) {
      console.error('Attach project media error:', err)
      res.status(500).json({ error: 'Failed to attach media' })
    }
  })

  app.put('/api/admin/projects/:id/media/reorder', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const projectId = Number(req.params.id)
      const schema = z
        .object({
          mediaIds: z.array(z.number().int().positive()).min(1).optional(),
          ids: z.array(z.number().int().positive()).min(1).optional(),
        })
        .refine((v) => Boolean(v.mediaIds?.length || v.ids?.length))
      const parsed = schema.safeParse(req.body)
      if (!Number.isInteger(projectId) || projectId <= 0 || !parsed.success) {
        res.status(400).json({ error: 'Invalid gallery reorder payload' })
        return
      }
      const orderedIds = parsed.data.mediaIds || parsed.data.ids || []
      for (let i = 0; i < orderedIds.length; i++) {
        await db
          .update(projectMedia)
          .set({ sortOrder: i + 1 })
          .where(and(eq(projectMedia.id, orderedIds[i]), eq(projectMedia.projectId, projectId)))
      }
      const updated = await db
        .select()
        .from(projectMedia)
        .where(eq(projectMedia.projectId, projectId))
        .orderBy(asc(projectMedia.sortOrder), asc(projectMedia.id))
      await writeAuditLog(req.authUser!.email, 'reorder_media', 'project_media', projectId, orderedIds.join(','))
      res.json({ media: updated })
    } catch (err) {
      console.error('Reorder media error:', err)
      res.status(500).json({ error: 'Failed to reorder project media' })
    }
  })

  app.put('/api/admin/projects/:id/media/:mediaId', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    try {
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
    } catch (err) {
      console.error('Update project media error:', err)
      res.status(500).json({ error: 'Failed to update project media' })
    }
  })

  app.delete('/api/admin/projects/:id/media/:mediaId', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    try {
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
    } catch (err) {
      console.error('Delete project media error:', err)
      res.status(500).json({ error: 'Failed to delete project media' })
    }
  })

  // Media Library Manager
  async function computeAssetUsageMap() {
    const projectRows = await db
      .select({
        id: projects.id,
        title: projects.title,
        coverImageUrl: projects.coverImageUrl,
        billboardImageUrl: projects.billboardImageUrl,
      })
      .from(projects)
    const galleryRows = await db.select({ projectId: projectMedia.projectId, imageUrl: projectMedia.imageUrl }).from(projectMedia)
    const [profileRow] = await db.select().from(siteProfile).limit(1)
    const journeyRows = await db.select({ title: journeyMilestones.title, imageUrl: journeyMilestones.imageUrl }).from(journeyMilestones)

    const projTitleById = new Map(projectRows.map((p) => [p.id, p.title]))
    const usage = new Map<string, string[]>()
    const addRef = (url: string | null | undefined, label: string) => {
      if (!url) return
      const arr = usage.get(url) || []
      if (!arr.includes(label)) arr.push(label)
      usage.set(url, arr)
    }

    for (const p of projectRows) {
      addRef(p.coverImageUrl, `Project cover: ${p.title}`)
      addRef(p.billboardImageUrl, `Project billboard: ${p.title}`)
    }
    for (const g of galleryRows) addRef(g.imageUrl, `Project gallery: ${projTitleById.get(g.projectId) || `#${g.projectId}`}`)
    for (const j of journeyRows) addRef(j.imageUrl, `Journey: ${j.title}`)
    if (profileRow) {
      addRef(profileRow.profileImageUrl, 'Profile Portrait')
      addRef(profileRow.resumeUrl, 'Profile Resume PDF')
      addRef(profileRow.fullCvUrl, 'Profile Full CV PDF')
      addRef(profileRow.socialShareImageUrl, 'Social Share Image')
      for (const wall of profileRow.photoWall || []) {
        addRef(wall?.url, 'About Photo Wall')
      }
    }
    return usage
  }

  app.get('/api/admin/media', requireAuth, requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const assets = await db.select().from(mediaAssets).orderBy(desc(mediaAssets.createdAt))
      const usageMap = await computeAssetUsageMap()
      res.json({
        assets: assets.map((asset) => {
          const allUrls = [asset.url, ...Object.values(asset.variants || {})].filter(Boolean)
          const usageLocations = Array.from(new Set(allUrls.flatMap((u) => usageMap.get(u) || [])))
          return {
            ...asset,
            usageCount: usageLocations.length,
            usageLocations,
          }
        }),
      })
    } catch (err) {
      console.error('Admin media list error:', err)
      res.status(500).json({ error: 'Failed to load media assets' })
    }
  })

  app.patch('/api/admin/media/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    try {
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
    } catch (err) {
      console.error('Patch media error:', err)
      res.status(500).json({ error: 'Failed to update asset metadata' })
    }
  })

  app.delete('/api/admin/media/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const id = Number(req.params.id)
      if (!Number.isInteger(id)) {
        res.status(400).json({ error: 'Invalid asset id' })
        return
      }
      const [existing] = await db.select().from(mediaAssets).where(eq(mediaAssets.id, id)).limit(1)
      if (!existing) {
        res.status(404).json({ error: 'Asset not found' })
        return
      }

      const usageMap = await computeAssetUsageMap()
      const allUrls = [existing.url, ...Object.values(existing.variants || {})].filter(Boolean)
      const usageLocations = Array.from(new Set(allUrls.flatMap((u) => usageMap.get(u) || [])))
      if (usageLocations.length > 0 && req.query.force !== '1') {
        res.status(409).json({
          error: 'Asset is currently referenced by portfolio content.',
          usageCount: usageLocations.length,
          usageLocations,
        })
        return
      }

      if (usageLocations.length > 0) {
        for (const u of allUrls) {
          await db.delete(projectMedia).where(eq(projectMedia.imageUrl, u))
          await db.update(projects).set({ coverImageUrl: null }).where(eq(projects.coverImageUrl, u))
          await db.update(projects).set({ billboardImageUrl: null }).where(eq(projects.billboardImageUrl, u))
          await db.update(journeyMilestones).set({ imageUrl: null }).where(eq(journeyMilestones.imageUrl, u))
        }
        const [profileRow] = await db.select().from(siteProfile).limit(1)
        if (profileRow) {
          const urlSet = new Set(allUrls)
          const patch: Record<string, unknown> = {}
          if (profileRow.profileImageUrl && urlSet.has(profileRow.profileImageUrl)) patch.profileImageUrl = null
          if (profileRow.resumeUrl && urlSet.has(profileRow.resumeUrl)) patch.resumeUrl = null
          if (profileRow.fullCvUrl && urlSet.has(profileRow.fullCvUrl)) patch.fullCvUrl = null
          if (profileRow.socialShareImageUrl && urlSet.has(profileRow.socialShareImageUrl)) {
            patch.socialShareImageUrl = '/social/share-image.png'
          }
          if (Array.isArray(profileRow.photoWall)) {
            const filteredWall = profileRow.photoWall.filter((w) => !urlSet.has(w.url))
            if (filteredWall.length !== profileRow.photoWall.length) patch.photoWall = filteredWall
          }
          if (Object.keys(patch).length) {
            await db.update(siteProfile).set(patch).where(eq(siteProfile.id, profileRow.id))
          }
        }
      }

      await db.delete(mediaAssets).where(eq(mediaAssets.id, id))
      await removeAssetFilesAndBlobs(existing.filename, existing.variants)
      await writeAuditLog(req.authUser!.email, 'delete', 'media_asset', id, existing.originalName)
      res.json({ ok: true })
    } catch (err) {
      console.error('Delete media error:', err)
      res.status(500).json({ error: 'Failed to delete media asset' })
    }
  })

  // Admin Skills CRUD
  app.get('/api/admin/skills', requireAuth, requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    try {
      await ensureDatabaseSeeded()
      const rows = await db.select().from(skills).orderBy(asc(skills.sortOrder), asc(skills.id))
      res.json({ skills: rows })
    } catch (err) {
      console.error('Load skills error:', err)
      res.status(500).json({ error: 'Failed to load skills' })
    }
  })

  app.post('/api/admin/skills', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    try {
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
    } catch {
      res.status(400).json({ error: 'Could not create skill group' })
    }
  })

  app.put('/api/admin/skills/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    try {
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
    } catch {
      res.status(400).json({ error: 'Could not update skill group' })
    }
  })

  app.delete('/api/admin/skills/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const id = Number(req.params.id)
      const [deleted] = await db.delete(skills).where(eq(skills.id, id)).returning()
      if (!deleted) {
        res.status(404).json({ error: 'Skill group not found' })
        return
      }
      await writeAuditLog(req.authUser!.email, 'delete', 'skill', id, deleted.category)
      res.json({ ok: true })
    } catch (err) {
      console.error('Delete skill error:', err)
      res.status(500).json({ error: 'Failed to delete skill group' })
    }
  })

  // Admin Journey CRUD
  app.get('/api/admin/journey', requireAuth, requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    try {
      await ensureDatabaseSeeded()
      const rows = await db
        .select()
        .from(journeyMilestones)
        .orderBy(asc(journeyMilestones.sortOrder), asc(journeyMilestones.id))
      res.json({ journey: rows })
    } catch (err) {
      console.error('Load journey error:', err)
      res.status(500).json({ error: 'Failed to load journey milestones' })
    }
  })

  app.post('/api/admin/journey', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    try {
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
          imageUrl: sanitizeOptionalUrl(parsed.data.imageUrl),
          externalLink: sanitizeOptionalUrl(parsed.data.externalLink),
          sortOrder: parsed.data.sortOrder ?? 99,
          published: parsed.data.published ?? true,
        })
        .returning()
      await writeAuditLog(req.authUser!.email, 'create', 'journey', created.id, created.title)
      res.status(201).json({ milestone: created })
    } catch {
      res.status(400).json({ error: 'Could not create journey milestone' })
    }
  })

  app.put('/api/admin/journey/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    try {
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
          imageUrl: sanitizeOptionalUrl(parsed.data.imageUrl),
          externalLink: sanitizeOptionalUrl(parsed.data.externalLink),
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
    } catch {
      res.status(400).json({ error: 'Could not update journey milestone' })
    }
  })

  app.delete('/api/admin/journey/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const id = Number(req.params.id)
      const [deleted] = await db.delete(journeyMilestones).where(eq(journeyMilestones.id, id)).returning()
      if (!deleted) {
        res.status(404).json({ error: 'Milestone not found' })
        return
      }
      await writeAuditLog(req.authUser!.email, 'delete', 'journey', id, deleted.title)
      res.json({ ok: true })
    } catch (err) {
      console.error('Delete journey error:', err)
      res.status(500).json({ error: 'Failed to delete journey milestone' })
    }
  })

  // Admin Services CRUD
  app.get('/api/admin/services', requireAuth, requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    try {
      await ensureDatabaseSeeded()
      const rows = await db.select().from(services).orderBy(asc(services.sortOrder), asc(services.id))
      res.json({ services: rows })
    } catch (err) {
      console.error('Load services error:', err)
      res.status(500).json({ error: 'Failed to load services' })
    }
  })

  app.post('/api/admin/services', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    try {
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
          exampleSlugs: parsed.data.exampleSlugs || [],
          sortOrder: parsed.data.sortOrder ?? 99,
          published: parsed.data.published ?? true,
        })
        .returning()
      await writeAuditLog(req.authUser!.email, 'create', 'service', created.id, created.title)
      res.status(201).json({ service: created })
    } catch {
      res.status(400).json({ error: 'Could not create service' })
    }
  })

  app.put('/api/admin/services/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    try {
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
          exampleSlugs: parsed.data.exampleSlugs || [],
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
    } catch {
      res.status(400).json({ error: 'Could not update service' })
    }
  })

  app.delete('/api/admin/services/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const id = Number(req.params.id)
      const [deleted] = await db.delete(services).where(eq(services.id, id)).returning()
      if (!deleted) {
        res.status(404).json({ error: 'Service not found' })
        return
      }
      await writeAuditLog(req.authUser!.email, 'delete', 'service', id, deleted.title)
      res.json({ ok: true })
    } catch (err) {
      console.error('Delete service error:', err)
      res.status(500).json({ error: 'Failed to delete service' })
    }
  })

  // Admin Contact Messages & CSV Export
  app.get('/api/admin/messages', requireAuth, requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    try {
      await flushContactRetryQueue().catch(() => 0)
      const rows = await db.select().from(contactMessages).orderBy(desc(contactMessages.createdAt))
      res.json({ messages: rows })
    } catch (err) {
      console.error('Load messages error:', err)
      res.status(500).json({ error: 'Failed to load messages' })
    }
  })

  app.get('/api/admin/messages/export', requireAuth, requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    try {
      await flushContactRetryQueue().catch(() => 0)
      const rows = await db.select().from(contactMessages).orderBy(desc(contactMessages.createdAt))
      const header = ['ID', 'Sender Name', 'Sender Email', 'Subject', 'Status', 'Created At', 'Message']
      const csvLines = [
        header.map(escapeCsvCell).join(','),
        ...rows.map((r) =>
          [r.id, r.senderName, r.senderEmail, r.subject, r.status, r.createdAt.toISOString(), r.message]
            .map(escapeCsvCell)
            .join(','),
        ),
      ]
      res.setHeader('Content-Type', 'text/csv; charset=utf-8')
      res.setHeader('Content-Disposition', 'attachment; filename="contact-messages.csv"')
      res.send(csvLines.join('\n'))
    } catch (err) {
      console.error('Export messages CSV error:', err)
      res.status(500).json({ error: 'Failed to export messages' })
    }
  })

  app.patch('/api/admin/messages/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const id = Number(req.params.id)
      const schema = z.object({ status: z.enum(['unread', 'read', 'replied', 'archived']) })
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
    } catch (err) {
      console.error('Patch message error:', err)
      res.status(500).json({ error: 'Failed to update message' })
    }
  })

  app.delete('/api/admin/messages/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const id = Number(req.params.id)
      const [deleted] = await db.delete(contactMessages).where(eq(contactMessages.id, id)).returning()
      if (!deleted) {
        res.status(404).json({ error: 'Message not found' })
        return
      }
      await writeAuditLog(req.authUser!.email, 'delete', 'contact_message', id, deleted.subject)
      res.json({ ok: true })
    } catch (err) {
      console.error('Delete message error:', err)
      res.status(500).json({ error: 'Failed to delete message' })
    }
  })

  app.get('/api/admin/audit-logs', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const entityFilter = typeof req.query.entityType === 'string' ? req.query.entityType.trim() : ''
      const actionFilter = typeof req.query.action === 'string' ? req.query.action.trim() : ''
      const limit = Math.min(200, Math.max(10, Number(req.query.limit) || 100))

      const allLogs = await db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(limit)
      const filtered = allLogs.filter(
        (l) =>
          (!entityFilter || l.entityType === entityFilter) &&
          (!actionFilter || l.action === actionFilter),
      )
      res.json({ logs: filtered })
    } catch (err) {
      console.error('Audit logs error:', err)
      res.status(500).json({ error: 'Failed to load audit logs' })
    }
  })

  // Dynamic sitemap.xml & robots.txt
  app.get('/robots.txt', (req: Request, res: Response) => {
    const origin = `${req.protocol}://${req.get('host') || 'localhost:3000'}`
    res.type('text/plain').send(
      `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\n\nSitemap: ${origin}/sitemap.xml\n`,
    )
  })

  app.get('/sitemap.xml', async (req: Request, res: Response) => {
    const origin = `${req.protocol}://${req.get('host') || 'localhost:3000'}`
    let rows: Array<{ slug: string; updatedAt: Date }> = []

    if (process.env.SQL_HOST) {
      try {
        await ensureDatabaseSeeded()
        rows = await db
          .select({ slug: projects.slug, updatedAt: projects.updatedAt })
          .from(projects)
          .where(eq(projects.published, true))
          .orderBy(asc(projects.sortOrder))
      } catch {
        rows = []
      }
    }

    if (!rows.length) {
      rows = projectsSeed
        .filter((p) => p.published !== false)
        .map((p) => ({ slug: p.slug || p.id, updatedAt: new Date() }))
    }

    const staticPaths = ['/', '/about', '/projects', '/skills', '/journey', '/experience', '/highlights', '/services', '/contact', '/guide', '/resume']
    const urls = [
      ...staticPaths.map((p) => `<url><loc>${origin}${p}</loc><changefreq>weekly</changefreq><priority>${p === '/' ? '1.0' : '0.7'}</priority></url>`),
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

  // SPA routing fallback with proper 404 status & SEO meta injection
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
      let statusCode = 200
      let pageTitle: string | null = null
      let pageDescription: string | null = null
      let ogImageUrl: string | null = null

      const projectMatch = reqPath.match(/^\/projects\/([^/]+)\/?$/)
      const validStaticRoutes = new Set([
        '/',
        '/admin',
        '/about',
        '/projects',
        '/skills',
        '/journey',
        '/experience',
        '/highlights',
        '/achievements',
        '/certifications',
        '/services',
        '/contact',
        '/guide',
        '/resume',
      ])

      const routeMeta: Record<string, { title: string; description: string }> = {
        '/about': {
          title: 'About Sanjaya Lakshan — Software Engineering Student & Developer',
          description: 'Academic foundation at NIBM Sri Lanka, engineering approach, interests, languages, and developer background.',
        },
        '/projects': {
          title: 'Projects & Case Studies — Sanjaya Lakshan',
          description: 'Full-stack software engineering, POS/PMS enterprise systems, IoT automation, and mobile projects by Sanjaya Lakshan.',
        },
        '/skills': {
          title: 'Skills & Technical Stack — Sanjaya Lakshan',
          description: 'Verified technical skills spanning frontend interfaces, backend APIs, relational/NoSQL databases, mobile apps, and hardware automation.',
        },
        '/journey': {
          title: 'Journey & Education Roadmap — Sanjaya Lakshan',
          description: 'Chronological educational milestones and software engineering growth of Sanjaya Lakshan.',
        },
        '/experience': {
          title: 'Experience & Delivery — Sanjaya Lakshan',
          description: 'Freelance engineering engagements, commercial PMS/POS delivery, and academic leadership.',
        },
        '/highlights': {
          title: 'Engineering Highlights — Sanjaya Lakshan',
          description: 'Verified portfolio metrics, shipped domains, and problem-solving focus areas.',
        },
        '/services': {
          title: 'Services & Collaboration — Sanjaya Lakshan',
          description: 'Full-stack web applications, database systems, custom dashboards, and software architecture collaborations.',
        },
        '/contact': {
          title: 'Contact Sanjaya Lakshan',
          description: 'Send a direct project inquiry or message to Sanjaya Lakshan.',
        },
        '/guide': {
          title: 'Quick Guide & FAQ — Sanjaya Lakshan',
          description: 'Quick answers about background, technical stack, availability, and portfolio navigation.',
        },
        '/resume': {
          title: 'Resume & CV — Sanjaya Lakshan',
          description: 'Curriculum Vitae, academic background, technical stack, and downloadable PDF resume for Sanjaya Lakshan.',
        },
      }

      if (projectMatch) {
        const slug = sanitizeSlug(projectMatch[1])
        const wantsPreview = req.query.preview === '1'
        let proj: { title: string; published: boolean; shortSummary: string | null; coverImageUrl?: string | null } | null = null

        if (process.env.SQL_HOST) {
          try {
            await ensureDatabaseSeeded()
            const [row] = await db.select().from(projects).where(eq(projects.slug, slug)).limit(1)
            if (row) proj = row
          } catch {
            proj = null
          }
        }

        if (!proj) {
          const fallbackProj = projectsSeed.find((p) => (p.slug || p.id) === slug)
          if (fallbackProj) {
            proj = {
              title: fallbackProj.title,
              published: fallbackProj.published !== false,
              shortSummary: fallbackProj.shortDescription || fallbackProj.overview,
              coverImageUrl: fallbackProj.images?.[0] ? `/projects/images/${fallbackProj.images[0]}` : null,
            }
          }
        }

        if (!proj || (!proj.published && !wantsPreview)) {
          statusCode = 404
          pageTitle = 'Project Not Found — Sanjaya Lakshan'
        } else if (!proj.published && wantsPreview) {
          pageTitle = 'Project Draft Preview — Sanjaya Lakshan'
        } else {
          pageTitle = `${proj.title} — Sanjaya Lakshan`
          pageDescription = proj.shortSummary
          ogImageUrl = proj.coverImageUrl || null
        }
      } else if (reqPath === '/admin') {
        pageTitle = 'Admin CMS — Sanjaya Lakshan'
      } else if (!validStaticRoutes.has(reqPath)) {
        statusCode = 404
        pageTitle = 'Page Not Found — Sanjaya Lakshan'
      } else if (reqPath === '/certifications' || reqPath === '/achievements') {
        let profileData: Record<string, unknown> = profileSeed as unknown as Record<string, unknown>
        if (process.env.SQL_HOST) {
          try {
            const [row] = await db.select().from(siteProfile).limit(1)
            if (row) profileData = row as unknown as Record<string, unknown>
          } catch {
            // keep seed
          }
        }
        const list =
          reqPath === '/certifications'
            ? (profileData.certifications as unknown[]) || []
            : (profileData.achievements as unknown[]) || []
        if (!Array.isArray(list) || list.length === 0) {
          statusCode = 404
          pageTitle = 'Section Hidden — Sanjaya Lakshan'
        } else {
          pageTitle = reqPath === '/certifications' ? 'Certifications — Sanjaya Lakshan' : 'Achievements — Sanjaya Lakshan'
        }
      } else if (routeMeta[reqPath]) {
        pageTitle = routeMeta[reqPath].title
        pageDescription = routeMeta[reqPath].description
      }

      const templatePath = IS_PROD
        ? path.join(DIST_DIR, 'index.html')
        : path.join(SOURCES_DIR, 'index.html')
      let html = fs.readFileSync(templatePath, 'utf-8')

      if (pageTitle) {
        const escTitle = escapeHtml(pageTitle)
        html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${escTitle}</title>`)
        html = html.replace(
          /<meta property="og:title" content="[^"]*"\s*\/?>/,
          `<meta property="og:title" content="${escTitle}" />`,
        )
        html = html.replace(
          /<meta name="twitter:title" content="[^"]*"\s*\/?>/,
          `<meta name="twitter:title" content="${escTitle}" />`,
        )
      }
      if (pageDescription) {
        const escDesc = escapeHtml(pageDescription)
        html = html.replace(
          /<meta name="description" content="[^"]*"\s*\/?>/,
          `<meta name="description" content="${escDesc}" />`,
        )
        html = html.replace(
          /<meta property="og:description" content="[^"]*"\s*\/?>/,
          `<meta property="og:description" content="${escDesc}" />`,
        )
        html = html.replace(
          /<meta name="twitter:description" content="[^"]*"\s*\/?>/,
          `<meta name="twitter:description" content="${escDesc}" />`,
        )
      }
      if (ogImageUrl) {
        const origin = `${req.protocol}://${req.get('host') || 'localhost:3000'}`
        const absImg = ogImageUrl.startsWith('http') ? ogImageUrl : `${origin}${ogImageUrl}`
        const escImg = escapeHtml(absImg)
        html = html.replace(
          /<meta property="og:image" content="[^"]*"\s*\/?>/,
          `<meta property="og:image" content="${escImg}" />`,
        )
        html = html.replace(
          /<meta name="twitter:image" content="[^"]*"\s*\/?>/,
          `<meta name="twitter:image" content="${escImg}" />`,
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

  app.listen(PORT, HOST, () => {
    console.log(`Server listening on http://${HOST}:${PORT} (${IS_PROD ? 'production' : 'development'})`)
  })
}

createApp().catch((err) => {
  console.error('Fatal server startup error:', err)
  process.exit(1)
})
