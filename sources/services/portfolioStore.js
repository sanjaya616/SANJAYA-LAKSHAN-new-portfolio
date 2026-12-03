import profileFallback from '../data/profile.js'
import projectsFallback from '../data/projects.js'
import skillsFallback from '../data/skills.js'
import journeyFallback from '../data/journey.js'
import servicesFallback from '../data/services.js'
import { escapeHtml, sanitizeHref, resolveProjectGallery, formatProjectNumber } from './portfolioRules.js'
import { getIdToken } from './firebaseClient.js'

export { escapeHtml, sanitizeHref }

const FALLBACK_PROJECT_BY_SLUG = new Map(
    projectsFallback.map((item) => [ item.slug || item.id, item ])
)
const FALLBACK_JOURNEY_BY_SLUG = new Map(
    journeyFallback.map((item) => [ item.id, item ])
)
const FALLBACK_SERVICE_BY_SLUG = new Map(
    servicesFallback.map((item) => [ item.id, item ])
)

function normalizeCertification(raw, idx = 0)
{
    if (!raw || typeof raw !== 'object')
        return null
    const title = String(raw.title || raw.name || '').trim()
    const issuer = String(raw.issuer || '').trim()
    if (!title && !issuer)
        return null
    return {
        id: raw.id || `cert-${idx + 1}`,
        title: title || issuer,
        issuer,
        period: String(raw.period || raw.date || '').trim(),
        description: String(raw.description || (raw.credentialId ? `Credential ID: ${raw.credentialId}` : '')).trim(),
        imageUrl: sanitizeHref(raw.imageUrl || raw.assetUrl),
        credentialUrl: sanitizeHref(raw.credentialUrl || raw.verificationUrl)
    }
}

function normalizeAchievement(raw, idx = 0)
{
    if (!raw || typeof raw !== 'object')
        return null
    const title = String(raw.title || '').trim()
    if (!title)
        return null
    return {
        id: raw.id || `ach-${idx + 1}`,
        title,
        issuer: String(raw.issuer || raw.category || '').trim(),
        period: String(raw.period || raw.date || '').trim(),
        description: String(raw.description || '').trim(),
        imageUrl: sanitizeHref(raw.imageUrl),
        credentialUrl: sanitizeHref(raw.credentialUrl || raw.linkUrl)
    }
}

function normalizeFallbackProfile(src)
{
    return {
        fullName: src.fullName,
        displayName: src.displayName,
        shortName: src.shortName,
        title: src.title,
        educationLabel: src.education?.label || '',
        educationInstitution: src.education?.institution || '',
        educationPeriod: src.education?.period || '',
        location: src.location,
        experienceRole: src.experience?.role || '',
        experienceNote: src.experience?.periodNote || '',
        languages: Array.isArray(src.languages) ? [ ...src.languages ] : [],
        introduction: Array.isArray(src.introduction) ? [ ...src.introduction ] : [],
        aboutDetails: src.aboutDetails || {},
        hobbies: Array.isArray(src.hobbies) ? [ ...src.hobbies ] : [],
        gameAboutText: src.gameAboutText || '',
        photoWall: Array.isArray(src.photoWall) ? [ ...src.photoWall ] : [],
        experienceEntries: Array.isArray(src.experienceEntries) ? [ ...src.experienceEntries ] : [],
        highlights: Array.isArray(src.highlights) ? [ ...src.highlights ] : [],
        certifications: Array.isArray(src.certifications)
            ? src.certifications.map(normalizeCertification).filter(Boolean)
            : [],
        achievements: Array.isArray(src.achievements)
            ? src.achievements.map(normalizeAchievement).filter(Boolean)
            : [],
        email: src.contact?.email || '',
        phone: src.contact?.phone || '',
        githubUrl: src.contact?.github || '',
        linkedinUrl: src.contact?.linkedin || '',
        profileImageUrl: null,
        profileImageAlt: src.profileImage?.alt || 'Sanjaya Lakshan portrait',
        resumeUrl: sanitizeHref(src.resumeUrl),
        fullCvUrl: sanitizeHref(src.fullCvUrl),
        availabilityStatus: src.availabilityStatus || 'Available for internships & freelance software work',
        availabilityNote: src.availabilityNote || 'Remote or hybrid collaboration across Sri Lanka and international teams.',
        seoTitle: 'Sanjaya Lakshan — Software Engineering Portfolio & 3D World',
        seoDescription:
            'Portfolio of Sanjaya Lakshan, Software Engineering student at NIBM and Freelance Developer. Web systems, mobile utilities, databases, and an interactive 3D driving world.',
        socialShareImageUrl: '/social/share-image.png',
        sectionVisibility: {
            about: true,
            projects: true,
            skills: true,
            journey: true,
            experience: true,
            highlights: true,
            certifications: true,
            achievements: true,
            services: true,
            contact: true,
            world3d: true
        }
    }
}

function normalizeProject(raw, index = 0)
{
    const slugKey = raw.slug || raw.id
    const staticBase = FALLBACK_PROJECT_BY_SLUG.get(slugKey) || {}
    const mergedRaw = { ...staticBase, ...raw }

    const resolvedGallery = resolveProjectGallery({
        ...mergedRaw,
        media: Array.isArray(raw.media) && raw.media.length ? raw.media : undefined
    })

    const coverUrl =
        sanitizeHref(raw.coverImageUrl) ||
        resolvedGallery.find((m) => m.isCover)?.url ||
        resolvedGallery[0]?.url ||
        sanitizeHref(staticBase.coverImageUrl) ||
        null

    const mediaNormalized = resolvedGallery.map((m, idx) => ({
        id: m.id || idx + 1,
        imageUrl: m.url,
        altText: m.alt,
        caption: m.caption || '',
        isCover: Boolean(m.isCover ?? idx === 0),
        sortOrder: idx + 1
    }))

    const rawChallengePairs = Array.isArray(mergedRaw.challengePairs) ? mergedRaw.challengePairs : []
    const challengePairs = rawChallengePairs
        .filter((pair) => pair && (pair.challenge || pair.solution || pair.title || pair.detail))
        .map((pair) => ({
            challenge: String(pair.challenge ?? pair.title ?? '').trim(),
            solution: String(pair.solution ?? pair.detail ?? '').trim()
        }))

    const rawProcessSteps = Array.isArray(mergedRaw.processSteps) ? mergedRaw.processSteps : []
    const processSteps = rawProcessSteps
        .map((step) => String(step || '').trim())
        .filter(Boolean)

    const groupedStack = mergedRaw.groupedStack && typeof mergedRaw.groupedStack === 'object' && !Array.isArray(mergedRaw.groupedStack)
        ? mergedRaw.groupedStack
        : {}

    return {
        id: raw.id || slugKey,
        dbId: typeof raw.id === 'number' ? raw.id : null,
        slug: slugKey,
        projectNumber: formatProjectNumber(mergedRaw, index),
        sortOrder: Number(mergedRaw.sortOrder || index + 1),
        title: mergedRaw.title || '',
        titleSmall: Array.isArray(mergedRaw.titleSmall) ? [ ...mergedRaw.titleSmall ] : [ mergedRaw.title || 'Project' ],
        category: mergedRaw.category || 'Software',
        galleryCategories: Array.isArray(mergedRaw.galleryCategories) ? [ ...mergedRaw.galleryCategories ] : [ mergedRaw.category || 'Web' ],
        status: mergedRaw.status || 'Personal project',
        statusType: mergedRaw.statusType || 'personal',
        featured: Boolean(mergedRaw.featured),
        published: mergedRaw.published !== false,
        projectDate: mergedRaw.projectDate || mergedRaw.year || mergedRaw.status || '',
        year: mergedRaw.year || mergedRaw.projectDate || mergedRaw.status || '',
        role: mergedRaw.role || 'Developer',
        teamType: mergedRaw.teamType || mergedRaw.attributesRole || mergedRaw.attributes?.role || 'Solo Project',
        shortDescription: mergedRaw.shortDescription || mergedRaw.shortSummary || mergedRaw.overview || '',
        shortSummary: mergedRaw.shortSummary || mergedRaw.shortDescription || mergedRaw.overview || '',
        overview: mergedRaw.overview || '',
        fullDescription: mergedRaw.fullDescription || mergedRaw.overview || '',
        problem: mergedRaw.problemSolved || mergedRaw.problem || '',
        problemSolved: mergedRaw.problemSolved || mergedRaw.problem || '',
        whyCreated: mergedRaw.whyCreated || '',
        objectives: Array.isArray(mergedRaw.objectives) ? [ ...mergedRaw.objectives ] : [],
        implementedFeatures: Array.isArray(mergedRaw.implementedFeatures) ? [ ...mergedRaw.implementedFeatures ] : [],
        plannedFeatures: Array.isArray(mergedRaw.plannedFeatures) ? [ ...mergedRaw.plannedFeatures ] : [],
        futureImprovements: Array.isArray(mergedRaw.futureImprovements)
            ? [ ...mergedRaw.futureImprovements ]
            : Array.isArray(mergedRaw.plannedFeatures)
                ? [ ...mergedRaw.plannedFeatures ]
                : [],
        technologies: Array.isArray(mergedRaw.technologies) ? [ ...mergedRaw.technologies ] : [],
        groupedStack,
        contribution: mergedRaw.contribution || mergedRaw.contributions || mergedRaw.role || '',
        contributions: mergedRaw.contributions || mergedRaw.contribution || mergedRaw.role || '',
        architecture: mergedRaw.architecture || mergedRaw.implementationDetails || '',
        implementationDetails: mergedRaw.implementationDetails || '',
        challenges: mergedRaw.challenges || '',
        solutions: mergedRaw.solutions || '',
        challengePairs,
        processSteps,
        results: mergedRaw.results || '',
        lessonsLearned: mergedRaw.lessonsLearned || '',
        liveUrl: sanitizeHref(raw.liveUrl !== undefined ? raw.liveUrl : (raw.url ?? staticBase.liveUrl)),
        repoUrl: sanitizeHref(raw.repoUrl !== undefined ? raw.repoUrl : staticBase.repoUrl),
        docsUrl: sanitizeHref(raw.docsUrl !== undefined ? raw.docsUrl : (raw.documentationUrl ?? staticBase.documentationUrl)),
        videoUrl: sanitizeHref(raw.videoUrl !== undefined ? raw.videoUrl : mergedRaw.videoUrl),
        caseStudyPdfUrl: sanitizeHref(raw.caseStudyPdfUrl !== undefined ? raw.caseStudyPdfUrl : mergedRaw.caseStudyPdfUrl),
        billboardImageUrl: sanitizeHref(raw.billboardImageUrl !== undefined ? raw.billboardImageUrl : mergedRaw.billboardImageUrl),
        coverImageUrl: coverUrl,
        coverImageAlt: mergedRaw.coverImageAlt || `${mergedRaw.title} preview`,
        media: mediaNormalized,
        gallery: resolvedGallery,
        attributes: {
            role: mergedRaw.attributesRole || mergedRaw.attributes?.role || mergedRaw.role || 'Developer',
            at: mergedRaw.attributesAt || mergedRaw.attributes?.at || mergedRaw.status || '',
            with: Array.isArray(mergedRaw.attributesWith) && mergedRaw.attributesWith.length
                ? [ ...mergedRaw.attributesWith ]
                : Array.isArray(mergedRaw.attributes?.with) && mergedRaw.attributes.with.length
                    ? [ ...mergedRaw.attributes.with ]
                    : (Array.isArray(mergedRaw.technologies) ? mergedRaw.technologies.slice(0, 2) : [])
        }
    }
}

function normalizeSkill(raw)
{
    return {
        id: raw.slug || raw.id,
        dbId: typeof raw.id === 'number' ? raw.id : null,
        category: raw.category,
        summary: raw.summary,
        skills: Array.isArray(raw.items) ? [ ...raw.items ] : Array.isArray(raw.skills) ? [ ...raw.skills ] : []
    }
}

function normalizeJourney(raw)
{
    const key = raw.slug || raw.id
    const base = FALLBACK_JOURNEY_BY_SLUG.get(key) || {}
    return {
        id: key,
        dbId: typeof raw.id === 'number' ? raw.id : null,
        title: raw.title || base.title,
        subtitle: raw.subtitle || base.subtitle,
        period: raw.period || base.period,
        areaTag: raw.areaTag || base.areaTag,
        description: raw.description || base.description,
        imageUrl: sanitizeHref(raw.imageUrl ?? base.imageUrl),
        externalLink: sanitizeHref(raw.externalLink ?? base.externalLink)
    }
}

function normalizeService(raw)
{
    const key = raw.slug || raw.id
    const base = FALLBACK_SERVICE_BY_SLUG.get(key) || {}
    return {
        id: key,
        dbId: typeof raw.id === 'number' ? raw.id : null,
        title: raw.title || base.title,
        tier: raw.tier || base.tier,
        tierLabel: raw.tierLabel || base.tierLabel,
        description: raw.description || base.description,
        technologies: Array.isArray(raw.technologies) ? [ ...raw.technologies ] : [ ...(base.technologies || []) ],
        exampleSlugs: Array.isArray(raw.exampleSlugs) ? [ ...raw.exampleSlugs ] : [ ...(base.exampleSlugs || []) ]
    }
}

class PortfolioStore
{
    constructor()
    {
        this.profile = normalizeFallbackProfile(profileFallback)
        this.projects = projectsFallback.map((p, idx) => normalizeProject(p, idx))
        this.skills = skillsFallback.map(normalizeSkill)
        this.journey = journeyFallback.map(normalizeJourney)
        this.services = servicesFallback.map(normalizeService)
        this.loaded = false
        this.loadingPromise = null
        this.subscribers = new Set()
    }

    subscribe(callback)
    {
        this.subscribers.add(callback)
        return () => this.subscribers.delete(callback)
    }

    notify()
    {
        for (const fn of this.subscribers)
        {
            try
            {
                fn(this.getState())
            }
            catch (err)
            {
                console.error('PortfolioStore subscriber error:', err)
            }
        }
    }

    getState()
    {
        return {
            profile: this.profile,
            projects: this.projects,
            skills: this.skills,
            journey: this.journey,
            services: this.services,
            loaded: this.loaded
        }
    }

    async load(force = false)
    {
        if (this.loadingPromise && !force)
            return this.loadingPromise

        this.loadingPromise = (async () =>
        {
            try
            {
                const res = await fetch('/api/portfolio', {
                    headers: { Accept: 'application/json' }
                })
                if (!res.ok)
                    throw new Error(`HTTP ${res.status}`)

                const data = await res.json()
                if (data.profile)
                {
                    this.profile = {
                        ...this.profile,
                        ...data.profile,
                        profileImageUrl: sanitizeHref(data.profile.profileImageUrl),
                        resumeUrl: sanitizeHref(data.profile.resumeUrl),
                        fullCvUrl: sanitizeHref(data.profile.fullCvUrl),
                        socialShareImageUrl: sanitizeHref(data.profile.socialShareImageUrl) || '/social/share-image.png',
                        githubUrl: sanitizeHref(data.profile.githubUrl) || this.profile.githubUrl,
                        linkedinUrl: sanitizeHref(data.profile.linkedinUrl) || this.profile.linkedinUrl,
                        aboutDetails: { ...this.profile.aboutDetails, ...(data.profile.aboutDetails || {}) },
                        hobbies: Array.isArray(data.profile.hobbies)
                            ? data.profile.hobbies
                            : this.profile.hobbies,
                        gameAboutText: typeof data.profile.gameAboutText === 'string'
                            ? data.profile.gameAboutText
                            : this.profile.gameAboutText,
                        photoWall: Array.isArray(data.profile.photoWall)
                            ? data.profile.photoWall
                            : this.profile.photoWall,
                        experienceEntries: Array.isArray(data.profile.experienceEntries)
                            ? data.profile.experienceEntries
                            : this.profile.experienceEntries,
                        highlights: Array.isArray(data.profile.highlights)
                            ? data.profile.highlights
                            : this.profile.highlights,
                        certifications: Array.isArray(data.profile.certifications)
                            ? data.profile.certifications.map(normalizeCertification).filter(Boolean)
                            : this.profile.certifications,
                        achievements: Array.isArray(data.profile.achievements)
                            ? data.profile.achievements.map(normalizeAchievement).filter(Boolean)
                            : this.profile.achievements
                    }
                }
                if (Array.isArray(data.projects))
                    this.projects = data.projects
                        .filter((p) => p.published !== false)
                        .map((p, idx) => normalizeProject(p, idx))
                if (Array.isArray(data.skills))
                    this.skills = data.skills.map(normalizeSkill)
                if (Array.isArray(data.journey))
                    this.journey = data.journey.map(normalizeJourney)
                if (Array.isArray(data.services))
                    this.services = data.services.map(normalizeService)

                this.loaded = true
                this.notify()
            }
            catch
            {
                // Retain verified static fallback if API is offline
            }
            finally
            {
                this.loadingPromise = null
            }
            return this.getState()
        })()

        return this.loadingPromise
    }

    async refresh()
    {
        return this.load(true)
    }

    async fetchProjectBySlug(slug, { preview = false } = {})
    {
        try
        {
            const headers = { Accept: 'application/json' }
            let query = ''
            if (preview)
            {
                const token = await getIdToken().catch(() => null)
                if (token)
                {
                    headers.Authorization = `Bearer ${token}`
                    query = '?preview=1'
                }
            }

            const res = await fetch(`/api/portfolio/projects/${encodeURIComponent(slug)}${query}`, { headers })
            if (res.status === 404)
                return { project: null, relatedProjects: [], isPreview: false }
            if (!res.ok)
                throw new Error(`HTTP ${res.status}`)
            const data = await res.json()
            return {
                project: data.project ? normalizeProject(data.project, 0) : null,
                relatedProjects: Array.isArray(data.relatedProjects)
                    ? data.relatedProjects.map((p, idx) => normalizeProject(p, idx))
                    : [],
                isPreview: Boolean(data.isPreview)
            }
        }
        catch
        {
            const found = this.projects.find((p) => p.published !== false && (p.slug === slug || p.id === slug)) || null
            const related = found
                ? this.projects.filter((p) => p.published !== false && p.slug !== found.slug && p.category === found.category).slice(0, 3)
                : []
            return { project: found, relatedProjects: related, isPreview: false }
        }
    }
}

export const portfolioStore = new PortfolioStore()
