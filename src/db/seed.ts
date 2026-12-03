import { count, eq } from 'drizzle-orm'
import { db } from './index.ts'
import {
  siteProfile,
  projects,
  projectMedia,
  skills,
  journeyMilestones,
  services,
} from './schema.ts'
import profileSeed from '../../sources/data/profile.js'
import projectsSeed from '../../sources/data/projects.js'
import skillsSeed from '../../sources/data/skills.js'
import journeySeed from '../../sources/data/journey.js'
import servicesSeed from '../../sources/data/services.js'

const DEFAULT_VISIBILITY = {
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
}

let seededPromise: Promise<void> | null = null

export async function ensureDatabaseSeeded(): Promise<void> {
  if (seededPromise) return seededPromise
  seededPromise = runSeed().catch((error) => {
    seededPromise = null
    throw error
  })
  return seededPromise
}

async function runSeed(): Promise<void> {
  const [{ total: profileCount }] = await db.select({ total: count() }).from(siteProfile)
  if (profileCount === 0) {
    await db.insert(siteProfile).values({
      fullName: profileSeed.fullName,
      displayName: profileSeed.displayName,
      shortName: profileSeed.shortName,
      title: profileSeed.title,
      educationLabel: profileSeed.education.label,
      educationInstitution: profileSeed.education.institution,
      educationPeriod: profileSeed.education.period,
      location: profileSeed.location,
      experienceRole: profileSeed.experience.role,
      experienceNote: profileSeed.experience.periodNote,
      languages: [...profileSeed.languages],
      interests: [...(profileSeed.aboutDetails?.interests || [])],
      hobbies: [...(profileSeed.hobbies || [])],
      introduction: [...profileSeed.introduction],
      gameAboutText: profileSeed.introduction[0] || '',
      photoWall: [],
      email: profileSeed.contact.email,
      phone: profileSeed.contact.phone,
      githubUrl: profileSeed.contact.github,
      linkedinUrl: profileSeed.contact.linkedin,
      profileImageUrl: null,
      profileImageAlt: profileSeed.profileImage.alt,
      resumeUrl: null,
      fullCvUrl: null,
      availabilityStatus: 'Available for freelance & collaborations',
      availabilityNote: 'Open to web, database, and software engineering projects',
      aboutDetails: (profileSeed.aboutDetails || {}) as Record<string, unknown>,
      experienceEntries: [...(profileSeed.experienceEntries || [])] as Array<Record<string, unknown>>,
      highlights: [...(profileSeed.highlights || [])] as Array<Record<string, unknown>>,
      achievements: [...(profileSeed.achievements || [])] as Array<Record<string, unknown>>,
      certifications: [...(profileSeed.certifications || [])] as Array<Record<string, unknown>>,
      seoTitle: 'Sanjaya Lakshan — Software Engineering Portfolio & 3D World',
      seoDescription:
        'Portfolio of Sanjaya Lakshan, Software Engineering student at NIBM and Freelance Developer. Web systems, mobile utilities, databases, automation prototypes, and an interactive 3D driving world.',
      socialShareImageUrl: '/social/share-image.png',
      sectionVisibility: { ...DEFAULT_VISIBILITY },
    })
  } else {
    const [existingProfile] = await db.select().from(siteProfile).limit(1)
    if (existingProfile) {
      const updates: Record<string, unknown> = {}
      const aboutObj = (existingProfile.aboutDetails || {}) as Record<string, unknown>
      if (!Object.keys(aboutObj).length && profileSeed.aboutDetails) {
        updates.aboutDetails = profileSeed.aboutDetails
      }
      if (!existingProfile.interests?.length && profileSeed.aboutDetails?.interests?.length) {
        updates.interests = [...profileSeed.aboutDetails.interests]
      }
      if (!existingProfile.gameAboutText && profileSeed.introduction?.[0]) {
        updates.gameAboutText = profileSeed.introduction[0]
      }
      if (!existingProfile.experienceEntries?.length && profileSeed.experienceEntries?.length) {
        updates.experienceEntries = profileSeed.experienceEntries
      }
      if (!existingProfile.highlights?.length && profileSeed.highlights?.length) {
        updates.highlights = profileSeed.highlights
      }
      const vis = existingProfile.sectionVisibility || {}
      if (
        typeof vis.experience !== 'boolean' ||
        typeof vis.highlights !== 'boolean' ||
        typeof vis.achievements !== 'boolean' ||
        typeof vis.certifications !== 'boolean'
      ) {
        updates.sectionVisibility = { ...DEFAULT_VISIBILITY, ...vis }
      }
      if (Object.keys(updates).length) {
        await db.update(siteProfile).set(updates).where(eq(siteProfile.id, existingProfile.id))
      }
    }
  }

  const [{ total: projectsCount }] = await db.select({ total: count() }).from(projects)
  if (projectsCount === 0) {
    for (let index = 0; index < projectsSeed.length; index++) {
      const item = projectsSeed[index]
      const firstImage = item.images?.[0] ? `/projects/images/${item.images[0]}` : null

      const [inserted] = await db
        .insert(projects)
        .values({
          slug: item.id,
          projectNumber: String(index + 1).padStart(2, '0'),
          title: item.title,
          titleSmall: [...(item.titleSmall || [])],
          category: item.category,
          galleryCategories: [...(item.galleryCategories || [])],
          status: item.status,
          statusType: item.statusType,
          featured: Boolean(item.featured),
          published: true,
          sortOrder: index + 1,
          projectDate: item.year || (item.statusType === 'coursework' ? 'NIBM SWE' : item.status),
          year: item.year || (item.statusType === 'coursework' ? 'NIBM SWE' : item.status),
          role: item.role,
          teamType: item.teamType || item.attributes?.role || 'Solo Project',
          shortSummary: item.shortDescription || item.overview,
          overview: item.overview,
          problemSolved: item.problem || null,
          whyCreated: item.whyCreated || null,
          objectives: [...(item.objectives || [])],
          implementedFeatures: [...(item.implementedFeatures || [])],
          plannedFeatures: [...(item.plannedFeatures || [])],
          futureImprovements: [...(item.futureImprovements || item.plannedFeatures || [])],
          technologies: [...(item.technologies || [])],
          groupedStack: {},
          contribution: item.contributions || item.role,
          architecture: item.architecture || item.implementationDetails || null,
          challengePairs: [],
          processSteps: [],
          implementationDetails: item.implementationDetails,
          challenges: item.challenges || null,
          solutions: item.solutions || null,
          results: item.results || null,
          lessonsLearned: item.lessonsLearned || null,
          liveUrl: item.liveUrl || item.url || null,
          repoUrl: item.repoUrl || null,
          docsUrl: item.documentationUrl || null,
          videoUrl: null,
          caseStudyPdfUrl: null,
          coverImageUrl: firstImage,
          billboardImageUrl: firstImage,
          coverImageAlt: `${item.title} preview`,
          attributesRole: item.attributes?.role || item.role,
          attributesAt: item.attributes?.at || item.status,
          attributesWith: [...(item.attributes?.with || [])],
          versions: [],
        })
        .returning()

      if (inserted && Array.isArray(item.gallery) && item.gallery.length) {
        for (let imgIndex = 0; imgIndex < item.gallery.length; imgIndex++) {
          const g = item.gallery[imgIndex]
          await db.insert(projectMedia).values({
            projectId: inserted.id,
            imageUrl: g.url,
            altText: g.alt || `${item.title} screenshot ${imgIndex + 1}`,
            caption: g.caption || (imgIndex === 0 ? `${item.title} overview` : `${item.title} screenshot`),
            isCover: Boolean(g.isCover ?? imgIndex === 0),
            sortOrder: imgIndex + 1,
          })
        }
      } else if (inserted && Array.isArray(item.images)) {
        for (let imgIndex = 0; imgIndex < item.images.length; imgIndex++) {
          const filename = item.images[imgIndex]
          await db.insert(projectMedia).values({
            projectId: inserted.id,
            imageUrl: `/projects/images/${filename}`,
            altText: `${item.title} screenshot ${imgIndex + 1}`,
            caption: imgIndex === 0 ? `${item.title} overview` : `${item.title} architecture & details`,
            isCover: imgIndex === 0,
            sortOrder: imgIndex + 1,
          })
        }
      }
    }
  } else {
    const existingProjects = await db.select().from(projects)
    const seedBySlug = new Map(projectsSeed.map((p) => [p.slug || p.id, p]))
    for (const row of existingProjects) {
      const s = seedBySlug.get(row.slug)
      if (!s) continue
      const patch: Record<string, unknown> = {}
      if (!row.year && s.year) patch.year = s.year
      if (!row.teamType && s.teamType) patch.teamType = s.teamType
      if (!row.whyCreated && s.whyCreated) patch.whyCreated = s.whyCreated
      if (!row.architecture && s.architecture) patch.architecture = s.architecture
      if (!row.lessonsLearned && s.lessonsLearned) patch.lessonsLearned = s.lessonsLearned
      if (!row.billboardImageUrl && row.coverImageUrl) patch.billboardImageUrl = row.coverImageUrl
      if (!row.futureImprovements?.length && s.futureImprovements?.length) {
        patch.futureImprovements = [...s.futureImprovements]
      }
      if (Object.keys(patch).length) {
        await db.update(projects).set(patch).where(eq(projects.id, row.id))
      }
    }
  }

  const [{ total: skillsCount }] = await db.select({ total: count() }).from(skills)
  if (skillsCount === 0) {
    for (let index = 0; index < skillsSeed.length; index++) {
      const group = skillsSeed[index]
      await db.insert(skills).values({
        slug: group.id,
        category: group.category,
        summary: group.summary,
        items: [...group.skills],
        sortOrder: index + 1,
        published: true,
      })
    }
  }

  const [{ total: journeyCount }] = await db.select({ total: count() }).from(journeyMilestones)
  if (journeyCount === 0) {
    for (let index = 0; index < journeySeed.length; index++) {
      const item = journeySeed[index]
      await db.insert(journeyMilestones).values({
        slug: item.id,
        title: item.title,
        subtitle: item.subtitle,
        period: item.period,
        areaTag: item.areaTag,
        description: item.description,
        imageUrl: item.imageUrl || null,
        externalLink: item.externalLink || null,
        sortOrder: index + 1,
        published: true,
      })
    }
  }

  const [{ total: servicesCount }] = await db.select({ total: count() }).from(services)
  if (servicesCount === 0) {
    for (let index = 0; index < servicesSeed.length; index++) {
      const item = servicesSeed[index]
      await db.insert(services).values({
        slug: item.id,
        title: item.title,
        tier: item.tier,
        tierLabel: item.tierLabel,
        description: item.description,
        technologies: [...item.technologies],
        exampleSlugs: [...(item.exampleSlugs || [])],
        sortOrder: index + 1,
        published: true,
      })
    }
  } else {
    const existingServices = await db.select().from(services)
    const serviceBySlug = new Map(servicesSeed.map((s) => [s.id, s]))
    for (const row of existingServices) {
      const s = serviceBySlug.get(row.slug)
      if (s && !row.exampleSlugs?.length && s.exampleSlugs?.length) {
        await db
          .update(services)
          .set({ exampleSlugs: [...s.exampleSlugs] })
          .where(eq(services.id, row.id))
      }
    }
  }
}
