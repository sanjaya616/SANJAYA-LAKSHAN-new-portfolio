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
    if (!trimmed || trimmed === '#') return null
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

export const STATUS_ALIASES = {
    'client': 'client',
    'client work': 'client',
    'personal': 'personal',
    'personal project': 'personal',
    'in-development': 'in-development',
    'in development': 'in-development',
    'coursework': 'coursework',
    'nibm coursework': 'coursework',
    'prototype': 'prototype',
    'exploratory / hardware': 'prototype',
    'prototype / hardware': 'prototype'
}

export function normalizeStatusFilter(value)
{
    const key = String(value || 'all').trim().toLowerCase()
    return STATUS_ALIASES[key] || key || 'all'
}

export function formatProjectNumber(project, fallbackIndex = 0)
{
    const numeric = Number(project?.projectNumber || project?.sortOrder || fallbackIndex + 1)
    if (!Number.isFinite(numeric) || numeric <= 0)
        return String(fallbackIndex + 1).padStart(2, '0')
    return String(Math.trunc(numeric)).padStart(2, '0')
}

export function extractProjectTechnologies(projectsList = [])
{
    const published = projectsList.filter(p => p && p.published !== false)
    const techSet = new Set()
    for (const project of published)
    {
        for (const tech of (project.technologies || []))
        {
            const clean = String(tech || '').trim()
            if (clean)
                techSet.add(clean)
        }
    }
    return [ ...techSet ].sort((a, b) => a.localeCompare(b))
}

export function filterProjects(projectsList = [], filters = {})
{
    const category = filters.category || 'all'
    const status = normalizeStatusFilter(filters.status || 'all')
    const technology = String(filters.technology || 'all').trim().toLowerCase()
    const query = String(filters.query || '').trim().toLowerCase()

    return projectsList.filter((project) =>
    {
        if (!project || project.published === false)
            return false

        const matchesCategory = category === 'all'
            || (project.galleryCategories || []).includes(category)
        if (!matchesCategory)
            return false

        const projStatusNorm = normalizeStatusFilter(project.statusType || project.status)
        if (status !== 'all' && projStatusNorm !== status)
            return false

        if (technology && technology !== 'all')
        {
            const matchesTech = (project.technologies || []).some(
                (t) => String(t || '').trim().toLowerCase() === technology
            )
            if (!matchesTech)
                return false
        }

        if (!query)
            return true

        const haystack = [
            project.title,
            project.category,
            project.status,
            project.role,
            project.teamType,
            project.shortDescription,
            project.shortSummary,
            project.overview,
            project.fullDescription,
            ...(project.technologies || []),
            ...(project.galleryCategories || []),
            ...(project.implementedFeatures || [])
        ].join(' ').toLowerCase()

        return haystack.includes(query)
    })
}

export function resolveProjectGallery(project)
{
    if (!project)
        return []

    if (Array.isArray(project.media) && project.media.length)
    {
        return project.media
            .map((m, idx) => ({
                url: sanitizeHref(m.imageUrl),
                alt: m.altText || `${project.title} screenshot ${idx + 1}`,
                caption: m.caption || '',
                isCover: Boolean(m.isCover)
            }))
            .filter((m) => Boolean(m.url))
    }

    if (Array.isArray(project.gallery) && project.gallery.length)
    {
        return project.gallery
            .map((g, idx) => ({
                url: sanitizeHref(g.url || g.imageUrl),
                alt: g.alt || g.altText || `${project.title} screenshot ${idx + 1}`,
                caption: g.caption || '',
                isCover: Boolean(g.isCover ?? idx === 0)
            }))
            .filter((m) => Boolean(m.url))
    }

    if (Array.isArray(project.images) && project.images.length)
    {
        return project.images
            .map((name, idx) => ({
                url: name.startsWith('/') ? name : `/projects/images/${name}`,
                alt: `${project.title} screenshot ${idx + 1}`,
                caption: idx === 0 ? `${project.title} overview` : `${project.title} workflow & details`,
                isCover: idx === 0
            }))
            .filter((m) => Boolean(m.url))
    }

    const cover = sanitizeHref(project.coverImageUrl)
    if (cover)
    {
        return [
            {
                url: cover,
                alt: project.coverImageAlt || `${project.title} preview`,
                caption: `${project.title} preview`,
                isCover: true
            }
        ]
    }

    return []
}

export function buildCrossProjectGallery(projectsList = [])
{
    const published = projectsList.filter((p) => p && p.published !== false)
    const items = []
    for (const project of published)
    {
        const gallery = resolveProjectGallery(project)
        for (let i = 0; i < gallery.length; i++)
        {
            const img = gallery[i]
            items.push({
                id: `${project.slug || project.id}-${i}`,
                projectSlug: project.slug || project.id,
                projectTitle: project.title,
                projectNumber: formatProjectNumber(project),
                category: project.category,
                status: project.status,
                url: img.url,
                alt: img.alt,
                caption: img.caption || `${project.title} — screen ${i + 1}`
            })
        }
    }
    return items
}

export function getRelatedProjects(projectsList = [], currentProject, limit = 3)
{
    if (!currentProject)
        return []
    const currentSlug = currentProject.slug || currentProject.id
    const currentTechs = new Set((currentProject.technologies || []).map((t) => String(t).toLowerCase()))

    return projectsList
        .filter((p) => p && p.published !== false && (p.slug || p.id) !== currentSlug)
        .map((p) =>
        {
            let score = 0
            if (p.category === currentProject.category)
                score += 3
            for (const cat of (p.galleryCategories || []))
            {
                if ((currentProject.galleryCategories || []).includes(cat))
                    score += 2
            }
            for (const tech of (p.technologies || []))
            {
                if (currentTechs.has(String(tech).toLowerCase()))
                    score += 1
            }
            if (p.featured)
                score += 0.5
            return { project: p, score }
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, limit)
        .map((entry) => entry.project)
}
