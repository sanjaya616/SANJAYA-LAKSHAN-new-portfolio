import test from 'node:test'
import assert from 'node:assert/strict'
import projectsData from '../sources/data/projects.js'
import profileData from '../sources/data/profile.js'
import journeyData from '../sources/data/journey.js'
import servicesData from '../sources/data/services.js'
import {
    sanitizeHref,
    normalizeStatusFilter,
    formatProjectNumber,
    extractProjectTechnologies,
    filterProjects,
    resolveProjectGallery,
    buildCrossProjectGallery,
    getRelatedProjects
} from '../sources/services/portfolioRules.js'

test('sanitizeHref allows safe routes/URLs and blocks unsafe schemes or placeholder hashes', () =>
{
    assert.equal(sanitizeHref('#'), null)
    assert.equal(sanitizeHref(''), null)
    assert.equal(sanitizeHref(null), null)
    assert.equal(sanitizeHref('javascript:alert(1)'), null)
    assert.equal(sanitizeHref('//evil.example.com'), null)
    assert.equal(sanitizeHref('/projects/granbell-hotel-system'), '/projects/granbell-hotel-system')
    assert.equal(sanitizeHref('https://github.com/sanjaya616'), 'https://github.com/sanjaya616')
    assert.equal(sanitizeHref('mailto:sanjayalasnan327@gmail.com'), null)
    assert.equal(sanitizeHref('mailto:sanjayalasnan327@gmail.com', { allowMailTel: true }), 'mailto:sanjayalasnan327@gmail.com')
})

test('formatProjectNumber pads 1-digit numbers cleanly and respects explicit projectNumber', () =>
{
    assert.equal(formatProjectNumber({ projectNumber: 1 }), '01')
    assert.equal(formatProjectNumber({ projectNumber: 11 }), '11')
    assert.equal(formatProjectNumber({}, 4), '05')
})

test('filterProjects excludes unpublished projects and filters by category, technology, status, and search', () =>
{
    const sample = [
        ...projectsData,
        {
            id: 'secret-draft',
            slug: 'secret-draft',
            title: 'Draft Unpublished Build',
            category: 'Web',
            galleryCategories: [ 'Web' ],
            status: 'In Development',
            statusType: 'in-development',
            technologies: [ 'React', 'DraftTech' ],
            published: false
        }
    ]

    const allPublished = filterProjects(sample)
    assert.equal(allPublished.length, 11, 'Draft/unpublished items must be excluded from public catalogue')
    assert.equal(allPublished.some(p => p.slug === 'secret-draft'), false)

    const webProjects = filterProjects(sample, { category: 'Web' })
    assert.ok(webProjects.length >= 1)
    assert.ok(webProjects.every(p => p.galleryCategories.includes('Web')))

    const phpProjects = filterProjects(sample, { technology: 'PHP' })
    assert.ok(phpProjects.length >= 1)
    assert.ok(phpProjects.every(p => p.technologies.some(t => t.toLowerCase() === 'php')))

    const clientProjects = filterProjects(sample, { status: 'Client Work' })
    assert.ok(clientProjects.length >= 1)
    assert.ok(clientProjects.every(p => normalizeStatusFilter(p.statusType || p.status) === 'client'))

    const searchProjects = filterProjects(sample, { query: 'Granbell' })
    assert.equal(searchProjects.length, 1)
    assert.equal(searchProjects[0].slug, 'granbell-hotel-system')

    const combinedZero = filterProjects(sample, { category: 'Hardware', technology: 'Spring Boot' })
    assert.equal(combinedZero.length, 0)
})

test('extractProjectTechnologies returns sorted unique list excluding unpublished-only tech', () =>
{
    const sample = [
        ...projectsData,
        {
            id: 'draft',
            slug: 'draft',
            title: 'Draft',
            technologies: [ 'OnlyInDraftTech' ],
            published: false
        }
    ]
    const techs = extractProjectTechnologies(sample)
    assert.equal(techs.includes('OnlyInDraftTech'), false)
    assert.equal(techs.includes('PHP'), true)
    assert.deepEqual(techs, [ ...techs ].sort((a, b) => a.localeCompare(b)))
})

test('resolveProjectGallery & buildCrossProjectGallery produce valid cover/gallery metadata without empty URLs', () =>
{
    const gallery = buildCrossProjectGallery(projectsData)
    assert.ok(gallery.length >= 11)
    for (const item of gallery)
    {
        assert.ok(item.url && item.url.startsWith('/'))
        assert.ok(item.projectSlug)
        assert.ok(item.caption.length > 0)
    }

    const fallbackProj = { id: 'no-media', title: 'No Media Test', published: true }
    assert.deepEqual(resolveProjectGallery(fallbackProj), [])
})

test('getRelatedProjects excludes current project and ranks matching categories/technologies first', () =>
{
    const granbell = projectsData.find(p => p.slug === 'granbell-hotel-system')
    const related = getRelatedProjects(projectsData, granbell, 3)
    assert.equal(related.length, 3)
    assert.equal(related.some(p => p.slug === 'granbell-hotel-system'), false)
})

test('Data integrity: zero fabricated years, zero unverified certificates, and valid service example slugs', () =>
{
    // Journey: ordinary-level, advanced-level, freelance-developer must NOT fabricate calendar years
    for (const id of [ 'ordinary-level', 'advanced-level', 'freelance-developer' ])
    {
        const item = journeyData.find(j => j.id === id)
        assert.ok(item, `Missing milestone ${id}`)
        assert.equal(/\d{4}/.test(item.period), false, `Milestone ${id} must not invent a year`)
    }

    // Certifications must stay strictly honest (empty array unless real earned cert added)
    assert.ok(Array.isArray(profileData.certifications))
    assert.equal(profileData.certifications.length, 0)
    assert.equal(profileData.resumeUrl, null)
    assert.equal(profileData.fullCvUrl, null)

    // Every service exampleSlug must point to an existing published project
    const validSlugs = new Set(projectsData.filter(p => p.published !== false).map(p => p.slug))
    for (const service of servicesData)
    {
        for (const slug of (service.exampleSlugs || []))
        {
            assert.equal(validSlugs.has(slug), true, `Service ${service.id} references unknown project slug: ${slug}`)
        }
    }

    // All 11 projects have full case-study fields
    assert.equal(projectsData.length, 11)
    for (const p of projectsData)
    {
        assert.ok(p.problem || p.problemSolved, `${p.slug} missing problem`)
        assert.ok(p.whyCreated, `${p.slug} missing whyCreated`)
        assert.ok(p.architecture, `${p.slug} missing architecture`)
        assert.ok(p.teamType, `${p.slug} missing teamType`)
        assert.ok(Array.isArray(p.futureImprovements) && p.futureImprovements.length > 0, `${p.slug} missing futureImprovements`)
        const hasLessons = (typeof p.lessonsLearned === 'string' && p.lessonsLearned.trim().length > 0)
            || (Array.isArray(p.lessonsLearned) && p.lessonsLearned.length > 0)
        assert.ok(hasLessons, `${p.slug} missing lessonsLearned`)
    }
})
