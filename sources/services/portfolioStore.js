import profileFallback from '../data/profile.js'
import projectsFallback from '../data/projects.js'
import skillsFallback from '../data/skills.js'
import journeyFallback from '../data/journey.js'
import servicesFallback from '../data/services.js'

export function escapeHtml(value)
{
    if (value === null || value === undefined) return ''
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
}

export function sanitizeHref(value, options = {})
{
    if (typeof value !== 'string') return null
    const trimmed = value.trim()
    if (!trimmed) return null
    if (trimmed.startsWith('/'))
        return trimmed.startsWith('//') ? null : trimmed

    const allowMailTel = Boolean(options.allowMailTel)
    try
    {
        const parsed = new URL(trimmed)
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:')
            return parsed.toString()
        if (allowMailTel && (parsed.protocol === 'mailto:' || parsed.protocol === 'tel:'))
            return parsed.toString()
        return null
    }
    catch
    {
        return null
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
        languages: Array.isArray(src.languages) ? [...src.languages] : [],
        introduction: Array.isArray(src.introduction) ? [...src.introduction] : [],
        email: src.contact?.email || '',
        phone: src.contact?.phone || '',
        githubUrl: src.contact?.github || '',
        linkedinUrl: src.contact?.linkedin || '',
        profileImageUrl: null,
        profileImageAlt: src.profileImage?.alt || 'Sanjaya Lakshan portrait',
        resumeUrl: null,
        seoTitle: 'Sanjaya Lakshan — Software Engineering Portfolio & 3D World',
        seoDescription:
            'Portfolio of Sanjaya Lakshan, Software Engineering student at NIBM and Freelance Developer. Web systems, mobile utilities, databases, and an interactive 3D driving world.',
        socialShareImageUrl: '/social/share-image.png',
        sectionVisibility: {
            about: true,
            projects: true,
            skills: true,
            journey: true,
            services: true,
            contact: true,
            world3d: true
        }
    }
}

function normalizeProject(raw)
{
    const mediaList = Array.isArray(raw.media)
        ? raw.media.map((m) => ({
            id: m.id,
            imageUrl: sanitizeHref(m.imageUrl) || null,
            altText: m.altText || raw.title || 'Project screenshot',
            caption: m.caption || '',
            isCover: Boolean(m.isCover),
            sortOrder: Number(m.sortOrder || 0)
        })).filter((m) => Boolean(m.imageUrl))
        : Array.isArray(raw.images)
            ? raw.images.map((name, idx) => ({
                id: idx + 1,
                imageUrl: name.startsWith('/') ? name : `/projects/images/${name}`,
                altText: `${raw.title} screenshot ${idx + 1}`,
                caption: '',
                isCover: idx === 0,
                sortOrder: idx + 1
            }))
            : []

    const coverUrl =
        sanitizeHref(raw.coverImageUrl) ||
        mediaList.find((m) => m.isCover)?.imageUrl ||
        mediaList[0]?.imageUrl ||
        null

    return {
        id: raw.id || raw.slug,
        dbId: typeof raw.id === 'number' ? raw.id : null,
        slug: raw.slug || raw.id,
        title: raw.title || '',
        titleSmall: Array.isArray(raw.titleSmall) ? [...raw.titleSmall] : [raw.title || 'Project'],
        category: raw.category || 'Software',
        galleryCategories: Array.isArray(raw.galleryCategories) ? [...raw.galleryCategories] : [raw.category || 'Web'],
        status: raw.status || 'Personal project',
        statusType: raw.statusType || 'personal',
        featured: Boolean(raw.featured),
        published: raw.published !== false,
        sortOrder: Number(raw.sortOrder || 0),
        projectDate: raw.projectDate || raw.status || '',
        role: raw.role || 'Developer',
        shortSummary: raw.shortSummary || raw.overview || '',
        overview: raw.overview || '',
        problemSolved: raw.problemSolved || '',
        objectives: Array.isArray(raw.objectives) ? [...raw.objectives] : [],
        implementedFeatures: Array.isArray(raw.implementedFeatures) ? [...raw.implementedFeatures] : [],
        plannedFeatures: Array.isArray(raw.plannedFeatures) ? [...raw.plannedFeatures] : [],
        technologies: Array.isArray(raw.technologies) ? [...raw.technologies] : [],
        contribution: raw.contribution || raw.role || '',
        implementationDetails: raw.implementationDetails || '',
        challenges: raw.challenges || '',
        solutions: raw.solutions || '',
        results: raw.results || '',
        liveUrl: sanitizeHref(raw.liveUrl || raw.url),
        repoUrl: sanitizeHref(raw.repoUrl),
        docsUrl: sanitizeHref(raw.docsUrl),
        videoUrl: sanitizeHref(raw.videoUrl),
        coverImageUrl: coverUrl,
        coverImageAlt: raw.coverImageAlt || `${raw.title} preview`,
        media: mediaList,
        attributes: {
            role: raw.attributesRole || raw.attributes?.role || raw.role || 'Developer',
            at: raw.attributesAt || raw.attributes?.at || raw.status || '',
            with: Array.isArray(raw.attributesWith)
                ? [...raw.attributesWith]
                : Array.isArray(raw.attributes?.with)
                    ? [...raw.attributes.with]
                    : (Array.isArray(raw.technologies) ? raw.technologies.slice(0, 2) : [])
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
        skills: Array.isArray(raw.items) ? [...raw.items] : Array.isArray(raw.skills) ? [...raw.skills] : []
    }
}

function normalizeJourney(raw)
{
    return {
        id: raw.slug || raw.id,
        dbId: typeof raw.id === 'number' ? raw.id : null,
        title: raw.title,
        subtitle: raw.subtitle,
        period: raw.period,
        areaTag: raw.areaTag,
        description: raw.description
    }
}

function normalizeService(raw)
{
    return {
        id: raw.slug || raw.id,
        dbId: typeof raw.id === 'number' ? raw.id : null,
        title: raw.title,
        tier: raw.tier,
        tierLabel: raw.tierLabel,
        description: raw.description,
        technologies: Array.isArray(raw.technologies) ? [...raw.technologies] : []
    }
}

class PortfolioStore
{
    constructor()
    {
        this.profile = normalizeFallbackProfile(profileFallback)
        this.projects = projectsFallback.map(normalizeProject)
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
                        socialShareImageUrl: sanitizeHref(data.profile.socialShareImageUrl) || '/social/share-image.png',
                        githubUrl: sanitizeHref(data.profile.githubUrl) || this.profile.githubUrl,
                        linkedinUrl: sanitizeHref(data.profile.linkedinUrl) || this.profile.linkedinUrl
                    }
                }
                if (Array.isArray(data.projects))
                    this.projects = data.projects.map(normalizeProject)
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

    async fetchProjectBySlug(slug)
    {
        try
        {
            const res = await fetch(`/api/portfolio/projects/${encodeURIComponent(slug)}`, {
                headers: { Accept: 'application/json' }
            })
            if (res.status === 404)
                return { project: null, relatedProjects: [] }
            if (!res.ok)
                throw new Error(`HTTP ${res.status}`)
            const data = await res.json()
            return {
                project: data.project ? normalizeProject(data.project) : null,
                relatedProjects: Array.isArray(data.relatedProjects)
                    ? data.relatedProjects.map(normalizeProject)
                    : []
            }
        }
        catch
        {
            const found = this.projects.find((p) => p.slug === slug || p.id === slug) || null
            const related = found
                ? this.projects.filter((p) => p.slug !== found.slug && p.category === found.category).slice(0, 3)
                : []
            return { project: found, relatedProjects: related }
        }
    }
}

export const portfolioStore = new PortfolioStore()
