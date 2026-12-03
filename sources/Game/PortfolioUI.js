import quickGuideData from '../data/quickGuide.js'
import { portfolioStore, escapeHtml, sanitizeHref } from '../services/portfolioStore.js'
import {
    normalizeStatusFilter,
    formatProjectNumber,
    extractProjectTechnologies,
    filterProjects,
    resolveProjectGallery,
    buildCrossProjectGallery,
    getRelatedProjects
} from '../services/portfolioRules.js'
import { AdminApp } from '../services/adminApp.js'
import { onAuthChange, getIdToken } from '../services/firebaseClient.js'
import { GameState } from './GameState.js'

const DISCOVERY_STORAGE_KEY = 'sanjaya_portfolio_discovery_v1'
const THEME_STORAGE_KEY = 'sanjaya_reader_theme_v1'
const PORTFOLIO_SECTIONS = [ 'home', 'about', 'projects', 'skills', 'journey', 'services', 'contact', 'guide' ]
const ALL_READER_SECTIONS = [ ...PORTFOLIO_SECTIONS, 'experience', 'highlights', 'certifications', 'achievements', 'resume' ]
const GALLERY_CATEGORIES = [ 'all', 'Web', 'Mobile', 'Coursework', 'Client Work', 'Hardware' ]
const STATUS_FILTERS = [
    { id: 'all', label: 'All Statuses' },
    { id: 'client', label: 'Client Work' },
    { id: 'personal', label: 'Personal' },
    { id: 'in-development', label: 'In Development' },
    { id: 'coursework', label: 'Coursework' },
    { id: 'prototype', label: 'Prototype / Hardware' }
]

function getStatusClass(statusType)
{
    if(statusType === 'client')
        return 'is-client'
    if(statusType === 'personal')
        return 'is-personal'
    if(statusType === 'in-development')
        return 'is-development'
    if(statusType === 'coursework')
        return 'is-coursework'
    if(statusType === 'prototype')
        return 'is-exploratory'
    return ''
}

function getPhoneHref(phone)
{
    const cleaned = String(phone || '').replace(/[^\d+]/g, '')
    return cleaned ? `tel:${cleaned}` : null
}

function resolveProjectImages(project)
{
    return resolveProjectGallery(project)
}

function getInitials(label)
{
    const words = String(label || 'SL')
        .replace(/[^a-zA-Z0-9\s]/g, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean)
    if(!words.length)
        return 'SL'
    if(words.length === 1)
        return words[0].slice(0, 2).toUpperCase()
    return (words[0][0] + words[1][0]).toUpperCase()
}

function resolveVideoEmbed(url)
{
    const clean = sanitizeHref(url)
    if(!clean)
        return null
    try
    {
        const parsed = new URL(clean)
        const host = parsed.hostname.replace(/^www\./, '').toLowerCase()
        if(host === 'youtube.com' || host === 'm.youtube.com')
        {
            const id = parsed.searchParams.get('v')
            if(id)
                return { type: 'iframe', src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}`, href: clean }
        }
        if(host === 'youtu.be')
        {
            const id = parsed.pathname.replace(/^\//, '').split('/')[0]
            if(id)
                return { type: 'iframe', src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}`, href: clean }
        }
        if(host === 'vimeo.com')
        {
            const id = parsed.pathname.replace(/^\//, '').split('/')[0]
            if(id && /^\d+$/.test(id))
                return { type: 'iframe', src: `https://player.vimeo.com/video/${encodeURIComponent(id)}`, href: clean }
        }
        if(/\.(mp4|webm|ogg)(\?.*)?$/i.test(parsed.pathname))
            return { type: 'video', src: clean, href: clean }
        return { type: 'link', src: clean, href: clean }
    }
    catch
    {
        return null
    }
}

export class PortfolioUI
{
    constructor(options = {})
    {
        this.onEnter3DWorld = options.onEnter3DWorld || null
        this.isWebGLFallbackOverride = Boolean(options.isWebGLFallback)
        this._boundGame = null
        this.activeProjectFilter = 'all'
        this.activeStatusFilter = 'all'
        this.activeTechFilter = 'all'
        this.projectSearchQuery = ''
        this.activeSkillCategory = 'all'
        this.selectedSkillName = null
        this.guideSearchQuery = ''
        this.openGuideIds = new Set([ quickGuideData[0]?.id ])
        this.openExperienceIds = new Set([ 'freelance-software-dev' ])
        this.isReaderMode = false
        this.isMobileNavOpen = false
        this.sectionObserver = null
        this.tocObserver = null
        this.statObserver = null
        this.statsAnimated = false
        this.carouselKeyBound = false
        this.scrollPositions = new Map()
        this.lastRouteKey = `${window.location.pathname}${window.location.search}`

        // Daylight / Dark reader theme
        this.readerTheme = this.loadReaderTheme()

        // Auth-aware Admin header state
        this.isAdminAuthenticated = false

        // Command Palette (Ctrl/Cmd + K)
        this.isCommandPaletteOpen = false
        this.commandQuery = ''
        this.commandActiveIndex = 0
        this.commandReturnFocus = null

        // Client-side SPA route state
        this.currentRoute = { type: 'home', section: 'home', slug: null }
        this.activeCaseStudy = null
        this.relatedCaseStudies = []
        this.caseStudyIsPreview = false
        this.caseStudyLoading = false
        this.lightboxGallery = []
        this.lightboxIndex = -1
        this.lightboxImage = null
        this.lightboxZoomed = false
        this.lightboxKeyHandler = null
        this.lightboxReturnFocus = null
        this.adminApp = null

        this.discovery = this.loadDiscovery()

        this.classicNav = document.querySelector('.js-classic-nav')
        this.classicNavLinks = document.querySelector('.js-classic-nav-links')
        this.mobileNavToggle = document.querySelector('.js-classic-mobile-toggle')
        this.readerToggleBtn = document.querySelector('.js-reader-toggle')
        this.adminNavBtn = document.querySelector('.js-classic-admin-btn')
        this.achievementsNavBtn = document.querySelector('.js-classic-achievements-nav')
        this.cmdPaletteBtn = document.querySelector('.js-cmd-palette-btn')
        this.themeToggleBtn = document.querySelector('.js-theme-toggle-btn')
        this.readerContainer = document.querySelector('.js-portfolio-reader')

        this.homeContainer = document.querySelector('.js-portfolio-home')
        this.projectsContainer = document.querySelector('.js-portfolio-projects')
        this.skillsContainer = document.querySelector('.js-portfolio-skills')
        this.journeyContainer = document.querySelector('.js-portfolio-journey')
        this.servicesContainer = document.querySelector('.js-portfolio-services')
        this.contactContainer = document.querySelector('.js-portfolio-contact')
        this.guideContainer = document.querySelector('.js-portfolio-guide')
        this.contactModalContainer = document.querySelector('.js-portfolio-contact-modal')
        this.projectModalContainer = document.querySelector('.js-portfolio-project-modal')

        this.applyReaderTheme()
        this.bindClassicNavigation()
        this.bindCommandPaletteGlobals()
        this.bindAuthVisibility()
        this.bindHashNavigation()
        this.bindSpaRouting()

        portfolioStore.subscribe(() =>
        {
            this.syncNavConditionalLinks()
            this.renderAll()
            this.syncSeoMeta()
        })

        this.syncNavConditionalLinks()
        // Initial render from verified fallback + immediate async sync from Cloud SQL / API
        this.handlePathChange(`${window.location.pathname}${window.location.search}`, { push: false, initial: true })
        this.renderAll()
        portfolioStore.load()
    }

    get game()
    {
        if(typeof window !== 'undefined' && window.__SANJAYA_GAME_INSTANCE__)
            return window.__SANJAYA_GAME_INSTANCE__
        return typeof window !== 'undefined' ? (window.game || null) : null
    }

    get isWebGLAvailable()
    {
        if(this.isWebGLFallbackOverride)
            return false
        return !this.game?.isWebGLFallback
    }

    get isReducedMotion()
    {
        if(this.game?.quality && typeof this.game.quality.reducedMotion === 'boolean')
            return this.game.quality.reducedMotion
        return Boolean(typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    }

    bindGame(game)
    {
        if(!game)
            return
        this._boundGame = game
        this.bindMenuTracking()
        if(this.isReaderMode)
        {
            game.inputs?.releaseAll?.()
        }
        this.renderAll()
    }

    getState()
    {
        return portfolioStore.getState()
    }

    hasAchievementsOrCertifications()
    {
        const { profile } = this.getState()
        const certs = Array.isArray(profile.certifications) ? profile.certifications : []
        const achs = Array.isArray(profile.achievements) ? profile.achievements : []
        return certs.length > 0 || achs.length > 0
    }

    syncNavConditionalLinks()
    {
        if(this.achievementsNavBtn)
            this.achievementsNavBtn.hidden = !this.hasAchievementsOrCertifications()
    }

    bindAuthVisibility()
    {
        if(!this.adminNavBtn)
            return

        onAuthChange(async (user) =>
        {
            if(!user)
            {
                this.isAdminAuthenticated = false
                this.adminNavBtn.hidden = true
                document.documentElement.classList.remove('is-admin-authenticated')
                return
            }

            try
            {
                const token = await getIdToken()
                if(!token)
                {
                    this.isAdminAuthenticated = false
                    this.adminNavBtn.hidden = true
                    document.documentElement.classList.remove('is-admin-authenticated')
                    return
                }
                const res = await fetch('/api/admin/overview', {
                    headers: { Authorization: `Bearer ${token}` }
                })
                const allowed = res.ok
                this.isAdminAuthenticated = allowed
                this.adminNavBtn.hidden = !allowed
                document.documentElement.classList.toggle('is-admin-authenticated', allowed)
            }
            catch
            {
                this.isAdminAuthenticated = false
                this.adminNavBtn.hidden = true
                document.documentElement.classList.remove('is-admin-authenticated')
            }
        })
    }

    loadReaderTheme()
    {
        try
        {
            const stored = localStorage.getItem(THEME_STORAGE_KEY)
            return stored === 'light' ? 'light' : 'dark'
        }
        catch
        {
            return 'dark'
        }
    }

    applyReaderTheme()
    {
        const isLight = this.readerTheme === 'light'
        document.documentElement.classList.toggle('is-reader-light', isLight)
        if(this.themeToggleBtn)
        {
            this.themeToggleBtn.setAttribute('aria-pressed', String(isLight))
            this.themeToggleBtn.classList.toggle('is-active', isLight)
            const icon = this.themeToggleBtn.querySelector('.js-theme-toggle-icon')
            const label = this.themeToggleBtn.querySelector('.js-theme-toggle-label')
            if(icon)
                icon.textContent = isLight ? '☾' : '☼'
            if(label)
                label.textContent = isLight ? 'Dark' : 'Daylight'
        }
    }

    toggleReaderTheme()
    {
        this.readerTheme = this.readerTheme === 'light' ? 'dark' : 'light'
        try
        {
            localStorage.setItem(THEME_STORAGE_KEY, this.readerTheme)
        }
        catch
        {
            // Ignore private storage quota
        }
        this.applyReaderTheme()
    }

    loadDiscovery()
    {
        const fallback = {
            sections: [],
            featuredProjects: [],
            skillCategories: [],
            workstation: false,
            easterEgg: false
        }

        try
        {
            const raw = localStorage.getItem(DISCOVERY_STORAGE_KEY)
            if(!raw)
                return fallback
            const parsed = JSON.parse(raw)
            return {
                sections: Array.isArray(parsed.sections) ? parsed.sections : [],
                featuredProjects: Array.isArray(parsed.featuredProjects) ? parsed.featuredProjects : [],
                skillCategories: Array.isArray(parsed.skillCategories) ? parsed.skillCategories : [],
                workstation: Boolean(parsed.workstation),
                easterEgg: Boolean(parsed.easterEgg)
            }
        }
        catch
        {
            return fallback
        }
    }

    saveDiscovery()
    {
        try
        {
            localStorage.setItem(DISCOVERY_STORAGE_KEY, JSON.stringify(this.discovery))
        }
        catch
        {
            // Ignore private-mode storage quotas
        }
    }

    recordDiscovery(type, value = null)
    {
        let changed = false

        if(type === 'section' && value && PORTFOLIO_SECTIONS.includes(value))
        {
            if(!this.discovery.sections.includes(value))
            {
                this.discovery.sections.push(value)
                changed = true
            }
            this.game?.achievements?.setProgress('portfolioSections', value)
        }
        else if(type === 'featuredProject' && value)
        {
            if(!this.discovery.featuredProjects.includes(value))
            {
                this.discovery.featuredProjects.push(value)
                changed = true
            }
            this.game?.achievements?.setProgress('featuredProjects', value)
        }
        else if(type === 'skillCategory' && value && value !== 'all')
        {
            if(!this.discovery.skillCategories.includes(value))
            {
                this.discovery.skillCategories.push(value)
                changed = true
            }
            this.game?.achievements?.setProgress('skillCategories', value)
        }
        else if(type === 'workstation')
        {
            if(!this.discovery.workstation)
            {
                this.discovery.workstation = true
                changed = true
            }
            this.game?.achievements?.setProgress('workstationVisited', 1)
        }
        else if(type === 'easterEgg')
        {
            if(!this.discovery.easterEgg)
            {
                this.discovery.easterEgg = true
                changed = true
            }
            this.game?.achievements?.setProgress('portfolioEasterEgg', 1)
        }

        if(changed)
        {
            this.saveDiscovery()
            this.renderDiscoveryBoxes()
        }
    }

    parsePath(pathname)
    {
        const clean = String(pathname || '/').replace(/\/+$/, '') || '/'
        if(clean === '/')
            return { type: 'home', section: 'home', slug: null }
        if(clean === '/about')
            return { type: 'section', section: 'about', slug: null }
        if(clean === '/projects')
            return { type: 'section', section: 'projects', slug: null }
        if(clean === '/skills')
            return { type: 'section', section: 'skills', slug: null }
        if(clean === '/journey')
            return { type: 'section', section: 'journey', slug: null }
        if(clean === '/experience')
            return { type: 'section', section: 'experience', slug: null }
        if(clean === '/highlights')
            return { type: 'section', section: 'highlights', slug: null }
        if(clean === '/certifications')
            return { type: 'achievements', section: 'achievements', slug: null }
        if(clean === '/achievements')
            return { type: 'achievements', section: 'achievements', slug: null }
        if(clean === '/resume')
            return { type: 'resume', section: 'resume', slug: null }
        if(clean === '/services')
            return { type: 'section', section: 'services', slug: null }
        if(clean === '/contact')
            return { type: 'section', section: 'contact', slug: null }
        if(clean === '/guide')
            return { type: 'section', section: 'guide', slug: null }
        if(clean === '/admin')
            return { type: 'admin', section: null, slug: null }
        if(clean.startsWith('/projects/'))
        {
            const slug = decodeURIComponent(clean.slice('/projects/'.length))
            return { type: 'project-detail', section: 'projects', slug }
        }
        return { type: 'not-found', section: null, slug: null }
    }

    syncSeoMeta()
    {
        const { profile } = this.getState()
        const baseTitle = profile.seoTitle || `${profile.displayName} — Software Engineering Portfolio & 3D World`
        const baseDesc = profile.seoDescription || ''

        let pageTitle = baseTitle
        let pageDesc = baseDesc

        if(this.currentRoute.type === 'project-detail' && this.activeCaseStudy)
        {
            pageTitle = `${this.activeCaseStudy.title} — ${profile.displayName}`
            pageDesc = this.activeCaseStudy.shortSummary || this.activeCaseStudy.overview || baseDesc
        }
        else if(this.currentRoute.type === 'resume')
        {
            pageTitle = `Resume & CV — ${profile.displayName}`
            pageDesc = `${profile.fullName} — ${profile.title}. Education, freelance software delivery, technical capabilities, and project summary.`
        }
        else if(this.currentRoute.type === 'achievements')
        {
            pageTitle = `Achievements & Certifications — ${profile.displayName}`
        }
        else if(this.currentRoute.type === 'admin')
        {
            pageTitle = `Admin CMS — ${profile.displayName}`
            pageDesc = 'Portfolio content management dashboard.'
        }
        else if(this.currentRoute.type === 'not-found')
        {
            pageTitle = `Page Not Found (404) — ${profile.displayName}`
        }
        else if(this.currentRoute.type === 'section' && this.currentRoute.section)
        {
            const label = this.currentRoute.section.charAt(0).toUpperCase() + this.currentRoute.section.slice(1)
            pageTitle = `${label} — ${profile.displayName}`
        }

        document.title = pageTitle
        const metaDesc = document.querySelector('meta[name="description"]')
        if(metaDesc && pageDesc)
            metaDesc.setAttribute('content', pageDesc)
    }

    saveCurrentScroll()
    {
        if(this.readerContainer && this.isReaderMode)
            this.scrollPositions.set(this.lastRouteKey, this.readerContainer.scrollTop)
    }

    syncProjectFilterUrl()
    {
        if(this.currentRoute.section !== 'projects' && window.location.pathname !== '/projects')
            return
        if(this.currentRoute.type === 'project-detail')
            return
        const params = new URLSearchParams()
        if(this.activeProjectFilter && this.activeProjectFilter !== 'all')
            params.set('category', this.activeProjectFilter)
        if(this.activeStatusFilter && this.activeStatusFilter !== 'all')
            params.set('status', this.activeStatusFilter)
        if(this.activeTechFilter && this.activeTechFilter !== 'all')
            params.set('tech', this.activeTechFilter)
        if(this.projectSearchQuery && this.projectSearchQuery.trim())
            params.set('q', this.projectSearchQuery.trim())
        const qs = params.toString()
        const target = qs ? `/projects?${qs}` : '/projects'
        if(`${window.location.pathname}${window.location.search}` !== target && window.history?.replaceState)
            window.history.replaceState(null, '', target)
    }

    applyProjectQueryParams(searchParams)
    {
        if(!searchParams)
            return
        const cat = searchParams.get('category')
        const status = searchParams.get('status')
        const tech = searchParams.get('tech')
        const q = searchParams.get('q')
        if(cat && GALLERY_CATEGORIES.includes(cat))
            this.activeProjectFilter = cat
        else if(cat === null && this.currentRoute.section === 'projects')
            this.activeProjectFilter = 'all'

        if(status)
            this.activeStatusFilter = normalizeStatusFilter(status)
        else if(status === null && this.currentRoute.section === 'projects')
            this.activeStatusFilter = 'all'

        if(tech)
            this.activeTechFilter = tech
        else if(tech === null && this.currentRoute.section === 'projects')
            this.activeTechFilter = 'all'

        if(typeof q === 'string')
            this.projectSearchQuery = q
        else if(q === null && this.currentRoute.section === 'projects')
            this.projectSearchQuery = ''
    }

    navigateToRoute(path, { push = true } = {})
    {
        this.saveCurrentScroll()
        const normalized = path.startsWith('/') ? path : `/${path}`
        const currentFull = `${window.location.pathname}${window.location.search}`
        if(push && currentFull !== normalized && window.history?.pushState)
            window.history.pushState(null, '', normalized)

        this.handlePathChange(normalized, { push: false, isPopState: false })
    }

    async handlePathChange(pathname, { initial = false, isPopState = false } = {})
    {
        const [ rawPath, rawQuery = '' ] = String(pathname || '/').split('?')
        const searchStr = rawQuery || (typeof window !== 'undefined' ? window.location.search.replace(/^\?/, '') : '')
        const searchParams = new URLSearchParams(searchStr)
        const isPreviewRequest = searchParams.get('preview') === '1'

        const parsed = this.parsePath(rawPath)
        this.currentRoute = parsed
        this.lastRouteKey = `${rawPath}${searchStr ? `?${searchStr}` : ''}`
        this.caseStudyIsPreview = false
        this.lightboxGallery = []
        this.lightboxIndex = -1
        this.lightboxImage = null
        this.lightboxZoomed = false

        if(parsed.section === 'projects' && parsed.type === 'section')
            this.applyProjectQueryParams(searchParams)

        if(parsed.type === 'admin' || parsed.type === 'not-found' || parsed.type === 'resume' || parsed.type === 'achievements')
        {
            this.toggleReaderMode(true, { skipRender: true })
            this.renderAccessibleReader()
            this.updateClassicNavActive(parsed.section)
            this.syncSeoMeta()
            if(this.readerContainer)
            {
                const savedTop = isPopState ? (this.scrollPositions.get(this.lastRouteKey) || 0) : 0
                this.readerContainer.scrollTop = savedTop
            }
            return
        }

        if(parsed.type === 'project-detail')
        {
            this.toggleReaderMode(true, { skipRender: true })
            this.caseStudyLoading = true
            const { projects } = this.getState()
            const localMatch = projects.find(p => p.published !== false && (p.slug === parsed.slug || p.id === parsed.slug)) || null
            this.activeCaseStudy = localMatch
            this.relatedCaseStudies = localMatch
                ? getRelatedProjects(projects, localMatch, 3)
                : []
            this.renderAccessibleReader()
            this.updateClassicNavActive('projects')
            this.syncSeoMeta()
            if(this.readerContainer)
                this.readerContainer.scrollTop = isPopState ? (this.scrollPositions.get(this.lastRouteKey) || 0) : 0

            const result = await portfolioStore.fetchProjectBySlug(parsed.slug, { preview: isPreviewRequest })
            this.caseStudyLoading = false
            this.activeCaseStudy = result.project
            this.caseStudyIsPreview = Boolean(result.isPreview)
            this.relatedCaseStudies = result.relatedProjects?.length
                ? result.relatedProjects
                : getRelatedProjects(projects, result.project, 3)
            if(!this.activeCaseStudy)
                this.currentRoute = { type: 'not-found', section: null, slug: parsed.slug }
            else if(this.activeCaseStudy.featured)
                this.recordDiscovery('featuredProject', this.activeCaseStudy.slug)

            this.renderAccessibleReader()
            this.syncSeoMeta()
            return
        }

        if(parsed.type === 'section')
        {
            this.toggleReaderMode(true, { skipRender: true })
            this.renderAccessibleReader()
            this.updateClassicNavActive(parsed.section)
            this.syncSeoMeta()
            requestAnimationFrame(() =>
            {
                if(isPopState && this.scrollPositions.has(this.lastRouteKey) && this.readerContainer)
                {
                    this.readerContainer.scrollTop = this.scrollPositions.get(this.lastRouteKey)
                    return
                }
                const el = this.readerContainer?.querySelector(`#reader-${parsed.section}`)
                if(el)
                    el.scrollIntoView({ behavior: this.isReducedMotion ? 'auto' : 'smooth', block: 'start' })
            })
            return
        }

        // Home route '/'
        if(!initial && this.isReaderMode)
        {
            this.renderAccessibleReader()
            this.updateClassicNavActive('home')
            if(this.readerContainer)
                this.readerContainer.scrollTop = isPopState ? (this.scrollPositions.get(this.lastRouteKey) || 0) : 0
        }
        this.syncSeoMeta()
    }

    bindSpaRouting()
    {
        window.addEventListener('popstate', () =>
        {
            this.saveCurrentScroll()
            this.handlePathChange(`${window.location.pathname}${window.location.search}`, { push: false, isPopState: true })
        })

        if(this.adminNavBtn)
        {
            this.adminNavBtn.addEventListener('click', (event) =>
            {
                event.preventDefault()
                this.setMobileNavOpen(false)
                this.navigateToRoute('/admin')
            })
        }

        for(const routeBtn of document.querySelectorAll('.js-classic-route-btn'))
        {
            routeBtn.addEventListener('click', (event) =>
            {
                event.preventDefault()
                this.setMobileNavOpen(false)
                const route = routeBtn.dataset.route || routeBtn.getAttribute('href')
                if(route)
                    this.navigateToRoute(route)
            })
        }
    }

    enableFallbackMode()
    {
        this.isWebGLFallbackOverride = true
        this.isReaderMode = true
        document.documentElement.classList.add('is-portfolio-reader', 'is-webgl-fallback')
        document.documentElement.classList.remove('is-game-mode')
        document.documentElement.dataset.gameState = GameState.ERROR
        this.game?.setClassicMode?.(true)
        this.renderAccessibleReader()
        this.updateClassicNavActive(this.currentRoute.section || 'home')
    }

    showEngineErrorFallback(reason = 'Unable to start the 3D WebGL/WebGPU experience.')
    {
        this.enableFallbackMode()
        if(!this.readerContainer)
            return

        let banner = this.readerContainer.querySelector('.js-engine-error-banner')
        if(!banner)
        {
            banner = document.createElement('div')
            banner.className = 'engine-error-banner js-engine-error-banner'
            banner.setAttribute('role', 'alert')
            banner.innerHTML = /* html */`
                <div class="engine-error-copy">
                    <strong>3D Mode Unavailable — Classic Portfolio Active</strong>
                    <p>${escapeHtml(reason)} Full portfolio content, projects, and contact remain available below.</p>
                </div>
                <div class="engine-error-actions">
                    <button type="button" class="portfolio-chip-btn js-engine-retry-btn">Retry 3D World</button>
                </div>
            `
            this.readerContainer.prepend(banner)
            const retryBtn = banner.querySelector('.js-engine-retry-btn')
            if(retryBtn)
            {
                retryBtn.addEventListener('click', () =>
                {
                    if(typeof window !== 'undefined')
                        window.location.reload()
                })
            }
        }
    }

    setMobileNavOpen(isOpen)
    {
        const next = Boolean(isOpen)
        if(this.isMobileNavOpen === next)
            return
        this.isMobileNavOpen = next
        this.classicNavLinks?.classList.toggle('is-mobile-open', this.isMobileNavOpen)
        this.mobileNavToggle?.classList.toggle('is-active', this.isMobileNavOpen)
        this.mobileNavToggle?.setAttribute('aria-expanded', String(this.isMobileNavOpen))
        if(this.isMobileNavOpen)
        {
            const firstLink = this.classicNavLinks?.querySelector('.classic-nav-link:not([hidden])')
            firstLink?.focus()
        }
    }

    toggleReaderMode(forceState = null, options = {})
    {
        const next = forceState !== null ? forceState : !this.isReaderMode
        if(!next && !this.isWebGLAvailable)
            return

        this.isReaderMode = Boolean(next)
        document.documentElement.classList.toggle('is-portfolio-reader', this.isReaderMode)
        this.setMobileNavOpen(false)

        if(this.readerToggleBtn)
        {
            this.readerToggleBtn.classList.toggle('is-active', this.isReaderMode)
            this.readerToggleBtn.setAttribute('aria-pressed', String(this.isReaderMode))
            this.readerToggleBtn.innerHTML = this.isReaderMode
                ? '<span class="mode-full">Explore 3D World</span><span class="mode-short">3D World</span>'
                : '<span class="mode-full">Classic Site</span><span class="mode-short">Classic</span>'
        }

        if(this.isReaderMode)
        {
            this.game?.inputs?.releaseAll?.()
            if(this.game?.menu?.state === 1 || this.game?.menu?.state === 2)
                this.game.menu.close()
            if(this.game?.modals?.state === 1 || this.game?.modals?.state === 2)
                this.game.modals.close()
            this.game?.setClassicMode?.(true)
            if(!options.skipRender)
                this.renderAccessibleReader()
            this.updateClassicNavActive(this.currentRoute.section || 'home')
        }
        else
        {
            this.disconnectScrollObserver()
            if(window.location.pathname !== '/' && window.history?.pushState)
                window.history.pushState(null, '', '/')
            this.currentRoute = { type: 'home', section: 'home', slug: null }
            this.updateClassicNavActive(null)
            this.syncSeoMeta()
            this.game?.setClassicMode?.(false)
            if(!this.game && typeof this.onEnter3DWorld === 'function')
                void this.onEnter3DWorld()
        }
    }

    navigateToSection(tabName, options = {})
    {
        let projectsChanged = false
        if(options.filter)
        {
            this.activeProjectFilter = options.filter
            projectsChanged = true
        }
        if(options.status)
        {
            this.activeStatusFilter = normalizeStatusFilter(options.status)
            projectsChanged = true
        }
        if(options.technology)
        {
            this.activeTechFilter = options.technology
            projectsChanged = true
        }
        if(typeof options.query === 'string')
        {
            this.projectSearchQuery = options.query
            projectsChanged = true
        }
        if(projectsChanged)
            this.renderProjectsAllViews()

        if(options.category && tabName === 'skills')
        {
            this.activeSkillCategory = options.category
            this.recordDiscovery('skillCategory', options.category)
            this.renderSkillsAllViews()
        }

        this.setMobileNavOpen(false)

        if(this.isReaderMode || !this.isWebGLAvailable || !PORTFOLIO_SECTIONS.includes(tabName) || !this.game)
        {
            if(!this.isReaderMode && ALL_READER_SECTIONS.includes(tabName))
                this.toggleReaderMode(true, { skipRender: true })

            const sectionTarget = tabName === 'about' ? 'about' : tabName
            if(sectionTarget === 'resume' || sectionTarget === 'achievements')
            {
                this.navigateToRoute(`/${sectionTarget}`)
                return
            }

            if(this.currentRoute.type === 'project-detail' || this.currentRoute.type === 'admin' || this.currentRoute.type === 'not-found' || this.currentRoute.type === 'resume' || this.currentRoute.type === 'achievements')
            {
                const pathTarget = sectionTarget === 'home' ? '/' : `/${sectionTarget}`
                if(window.history?.pushState)
                    window.history.pushState(null, '', pathTarget)
                this.currentRoute = { type: sectionTarget === 'home' ? 'home' : 'section', section: sectionTarget, slug: null }
                this.renderAccessibleReader()
            }
            else if(window.history?.replaceState)
            {
                const url = sectionTarget === 'home' ? '/' : `#${sectionTarget}`
                window.history.replaceState(null, '', url)
            }

            if(PORTFOLIO_SECTIONS.includes(sectionTarget))
                this.recordDiscovery('section', sectionTarget)
            this.updateClassicNavActive(sectionTarget)
            this.syncSeoMeta()

            const targetEl = this.readerContainer?.querySelector(`#reader-${sectionTarget}`)
            if(targetEl)
                targetEl.scrollIntoView({ behavior: this.isReducedMotion ? 'auto' : 'smooth', block: 'start' })
            return
        }

        // In 3D drawer mode, 'about' maps to 'home' drawer tab
        this.game?.menu?.open(tabName === 'about' ? 'home' : tabName)
    }

    bindClassicNavigation()
    {
        if(this.classicNav)
        {
            for(const button of this.classicNav.querySelectorAll('.js-classic-nav-btn'))
            {
                button.addEventListener('click', () =>
                {
                    const tab = button.dataset.tab
                    if(tab)
                        this.navigateToSection(tab)
                })
            }

            // Mobile menu focus trap + Escape close
            this.classicNav.addEventListener('keydown', (event) =>
            {
                if(!this.isMobileNavOpen)
                    return
                if(event.key === 'Escape')
                {
                    event.preventDefault()
                    this.setMobileNavOpen(false)
                    this.mobileNavToggle?.focus()
                    return
                }
                if(event.key === 'Tab')
                {
                    const focusables = [ ...this.classicNav.querySelectorAll('a:not([hidden]), button:not([hidden])') ]
                        .filter(el => el.offsetParent !== null)
                    if(!focusables.length)
                        return
                    const first = focusables[0]
                    const last = focusables[focusables.length - 1]
                    if(event.shiftKey && document.activeElement === first)
                    {
                        event.preventDefault()
                        last.focus()
                    }
                    else if(!event.shiftKey && document.activeElement === last)
                    {
                        event.preventDefault()
                        first.focus()
                    }
                }
            })
        }

        if(this.mobileNavToggle)
        {
            this.mobileNavToggle.addEventListener('click', (event) =>
            {
                event.stopPropagation()
                this.setMobileNavOpen(!this.isMobileNavOpen)
            })
        }

        document.addEventListener('click', (event) =>
        {
            if(this.isMobileNavOpen && this.classicNav && !this.classicNav.contains(event.target))
                this.setMobileNavOpen(false)
        })

        if(this.readerToggleBtn)
        {
            this.readerToggleBtn.addEventListener('click', () =>
            {
                this.toggleReaderMode()
            })
        }

        if(this.themeToggleBtn)
        {
            this.themeToggleBtn.addEventListener('click', () =>
            {
                this.toggleReaderTheme()
            })
        }

        if(this.cmdPaletteBtn)
        {
            this.cmdPaletteBtn.addEventListener('click', () =>
            {
                this.openCommandPalette()
            })
        }

        const skipFocusBtn = document.querySelector('.js-open-reader-focus')
        if(skipFocusBtn)
        {
            skipFocusBtn.addEventListener('click', (event) =>
            {
                event.preventDefault()
                if(!this.isReaderMode && this.isWebGLAvailable)
                    this.toggleReaderMode(true)
                this.readerContainer?.focus()
            })
        }
    }

    bindCommandPaletteGlobals()
    {
        window.addEventListener('keydown', (event) =>
        {
            if((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k')
            {
                event.preventDefault()
                event.stopPropagation()
                if(this.isCommandPaletteOpen)
                    this.closeCommandPalette()
                else
                    this.openCommandPalette()
            }
            else if(event.key === 'Escape' && this.isCommandPaletteOpen)
            {
                event.preventDefault()
                event.stopPropagation()
                this.closeCommandPalette()
            }
        })
    }

    getCommandPaletteItems()
    {
        const { projects, skills } = this.getState()
        const publishedProjects = projects.filter(p => p.published !== false)
        const items = [
            { kind: 'Route', title: 'Portfolio Home', subtitle: 'Classic Reader overview', action: () => this.navigateToRoute('/') },
            { kind: 'Section', title: 'About Sanjaya', subtitle: 'Background, NIBM studies & freelance practice', action: () => this.navigateToSection('about') },
            { kind: 'Route', title: `All Projects (${publishedProjects.length})`, subtitle: 'Full catalogue & gallery', action: () => this.navigateToRoute('/projects') },
            { kind: 'Section', title: 'Skills Explorer', subtitle: 'Grouped technologies & project links', action: () => this.navigateToSection('skills') },
            { kind: 'Section', title: 'Journey Timeline', subtitle: 'Academic & career milestones', action: () => this.navigateToSection('journey') },
            { kind: 'Section', title: 'Services', subtitle: 'Established & exploratory engineering scope', action: () => this.navigateToSection('services') },
            { kind: 'Route', title: 'Resume & CV', subtitle: 'Structured printable CV & downloadable PDFs', action: () => this.navigateToRoute('/resume') },
            { kind: 'Section', title: 'Contact & Inquiry Form', subtitle: 'Email, telephone & direct message', action: () => this.navigateToSection('contact') },
            { kind: 'Section', title: 'Portfolio Quick Guide', subtitle: '10 verified questions & answers', action: () => this.navigateToSection('guide') }
        ]

        if(this.hasAchievementsOrCertifications())
            items.push({ kind: 'Route', title: 'Achievements & Certifications', subtitle: 'Verified certificates & awards', action: () => this.navigateToRoute('/achievements') })

        if(this.isWebGLAvailable)
            items.push({
                kind: '3D Mode',
                title: this.isReaderMode ? 'Enter 3D Driving World' : 'Switch to Classic Website',
                subtitle: 'Toggle interactive 3D world vs Classic Reader',
                action: () => this.toggleReaderMode()
            })

        if(this.isAdminAuthenticated)
            items.push({ kind: 'Admin', title: 'Admin CMS Dashboard', subtitle: 'Manage projects, profile, media & messages', action: () => this.navigateToRoute('/admin') })

        for(const p of publishedProjects)
        {
            items.push({
                kind: 'Project',
                title: `${formatProjectNumber(p)} · ${p.title}`,
                subtitle: `${p.category} · ${(p.technologies || []).slice(0, 4).join(', ')}`,
                keywords: `${p.shortDescription || ''} ${(p.technologies || []).join(' ')} ${p.status || ''}`,
                action: () => this.navigateToRoute(`/projects/${encodeURIComponent(p.slug || p.id)}`)
            })
        }

        for(const group of skills)
        {
            for(const skill of (group.skills || []))
            {
                items.push({
                    kind: 'Skill',
                    title: skill,
                    subtitle: group.category,
                    action: () =>
                    {
                        this.selectedSkillName = skill
                        this.navigateToSection('skills', { category: group.id })
                    }
                })
            }
        }

        for(const qa of quickGuideData)
        {
            items.push({
                kind: 'Guide',
                title: qa.question,
                subtitle: qa.answer.slice(0, 90) + '…',
                action: () =>
                {
                    this.openGuideIds.add(qa.id)
                    this.navigateToSection('guide')
                }
            })
        }

        const q = this.commandQuery.trim().toLowerCase()
        if(!q)
            return items.slice(0, 14)

        return items.filter((item) =>
            `${item.kind} ${item.title} ${item.subtitle || ''} ${item.keywords || ''}`.toLowerCase().includes(q)
        ).slice(0, 18)
    }

    openCommandPalette()
    {
        this.game?.inputs?.releaseAll?.()
        this.commandReturnFocus = document.activeElement
        this.isCommandPaletteOpen = true
        this.commandQuery = ''
        this.commandActiveIndex = 0
        this.game?.syncState?.()
        this.renderCommandPaletteModal()
    }

    closeCommandPalette()
    {
        this.isCommandPaletteOpen = false
        const host = document.getElementById('cmd-palette-host')
        if(host)
            host.innerHTML = ''
        this.commandReturnFocus?.focus?.()
        this.commandReturnFocus = null
        this.game?.syncState?.()
    }

    renderCommandPaletteModal()
    {
        let host = document.getElementById('cmd-palette-host')
        if(!host)
        {
            host = document.createElement('div')
            host.id = 'cmd-palette-host'
            document.body.appendChild(host)
        }

        if(!this.isCommandPaletteOpen)
        {
            host.innerHTML = ''
            return
        }

        const results = this.getCommandPaletteItems()
        if(this.commandActiveIndex >= results.length)
            this.commandActiveIndex = Math.max(0, results.length - 1)

        host.innerHTML = /* html */`
            <div class="cmd-palette-backdrop js-cmd-backdrop" role="dialog" aria-modal="true" aria-label="Search portfolio">
                <div class="cmd-palette-modal">
                    <div class="cmd-palette-input-row">
                        <span class="cmd-palette-icon" aria-hidden="true">&#8981;</span>
                        <input
                            type="search"
                            class="cmd-palette-input js-cmd-input"
                            placeholder="Search projects, skills, sections, or type a route..."
                            aria-label="Search portfolio"
                            value="${escapeHtml(this.commandQuery)}"
                        />
                        <button type="button" class="portfolio-chip-btn is-subtle js-cmd-close">Esc</button>
                    </div>
                    <div class="cmd-palette-results js-cmd-results" role="listbox">
                        ${results.length ? results.map((item, idx) => /* html */`
                            <button
                                type="button"
                                role="option"
                                aria-selected="${String(idx === this.commandActiveIndex)}"
                                class="cmd-palette-item js-cmd-item ${idx === this.commandActiveIndex ? 'is-active' : ''}"
                                data-cmd-idx="${idx}"
                            >
                                <span class="cmd-item-kind">${escapeHtml(item.kind)}</span>
                                <span class="cmd-item-main">
                                    <strong>${escapeHtml(item.title)}</strong>
                                    ${item.subtitle ? `<small>${escapeHtml(item.subtitle)}</small>` : ''}
                                </span>
                            </button>
                        `).join('') : '<div class="cmd-palette-empty">No matching projects, skills, or routes found.</div>'}
                    </div>
                </div>
            </div>
        `

        const backdrop = host.querySelector('.js-cmd-backdrop')
        const input = host.querySelector('.js-cmd-input')
        const closeBtn = host.querySelector('.js-cmd-close')

        const activateItem = (idx) =>
        {
            const target = results[idx]
            this.closeCommandPalette()
            target?.action?.()
        }

        if(backdrop)
        {
            backdrop.addEventListener('click', (event) =>
            {
                if(event.target === backdrop)
                    this.closeCommandPalette()
            })
        }

        if(closeBtn)
            closeBtn.addEventListener('click', () => this.closeCommandPalette())

        for(const btn of host.querySelectorAll('.js-cmd-item'))
        {
            btn.addEventListener('click', () => activateItem(Number(btn.dataset.cmdIdx || 0)))
        }

        if(input)
        {
            input.focus()
            input.setSelectionRange(input.value.length, input.value.length)
            input.addEventListener('input', () =>
            {
                this.commandQuery = input.value
                this.commandActiveIndex = 0
                this.renderCommandPaletteModal()
            })
            input.addEventListener('keydown', (event) =>
            {
                if(event.key !== 'Escape')
                    event.stopPropagation()

                if(event.key === 'ArrowDown')
                {
                    event.preventDefault()
                    if(results.length)
                    {
                        this.commandActiveIndex = (this.commandActiveIndex + 1) % results.length
                        this.renderCommandPaletteModal()
                    }
                }
                else if(event.key === 'ArrowUp')
                {
                    event.preventDefault()
                    if(results.length)
                    {
                        this.commandActiveIndex = (this.commandActiveIndex - 1 + results.length) % results.length
                        this.renderCommandPaletteModal()
                    }
                }
                else if(event.key === 'Enter' && results.length)
                {
                    event.preventDefault()
                    activateItem(this.commandActiveIndex)
                }
            })
        }
    }

    bindHashNavigation()
    {
        const applyHash = () =>
        {
            const clean = window.location.hash.replace(/^#/, '').replace(/^reader-/, '')
            if(PORTFOLIO_SECTIONS.includes(clean))
            {
                if(!this.isReaderMode && this.isWebGLAvailable)
                    this.toggleReaderMode(true)
                this.navigateToSection(clean)
            }
        }

        window.addEventListener('hashchange', applyHash)
        if(window.location.hash)
        {
            const clean = window.location.hash.replace(/^#/, '').replace(/^reader-/, '')
            if(PORTFOLIO_SECTIONS.includes(clean))
            {
                requestAnimationFrame(() => applyHash())
            }
        }
    }

    bindMenuTracking()
    {
        if(!this.game?.menu)
            return

        this.game.menu.events.on('open', () =>
        {
            const activeName = this.game?.menu?.current?.name
            if(activeName)
            {
                this.recordDiscovery('section', activeName)
                this.updateClassicNavActive(activeName)
            }
        })

        this.game.menu.events.on('close', () =>
        {
            if(!this.isReaderMode && this.isWebGLAvailable)
                this.updateClassicNavActive(null)
        })
    }

    updateClassicNavActive(activeName)
    {
        if(!this.classicNav)
            return

        for(const button of this.classicNav.querySelectorAll('.js-classic-nav-link, .js-classic-route-btn'))
        {
            const isActive = Boolean(activeName && button.dataset.tab === activeName)
            button.classList.toggle('is-active', isActive)
            if(isActive)
                button.setAttribute('aria-current', 'page')
            else
                button.removeAttribute('aria-current')
        }
    }

    renderAll()
    {
        this.renderHome()
        this.renderProjects()
        this.renderSkills()
        this.renderJourney()
        this.renderServices()
        this.renderContact()
        this.renderQuickGuide()
        this.renderContactModal()
        this.renderAccessibleReader()
    }

    renderProjectsAllViews()
    {
        this.renderProjects()
        const readerSlot = this.readerContainer?.querySelector('.js-reader-projects-mount')
        if(readerSlot)
            this.renderProjectsInto(readerSlot, { isReader: true })
        this.syncProjectFilterUrl()
    }

    renderSkillsAllViews()
    {
        this.renderSkills()
        const readerSlot = this.readerContainer?.querySelector('.js-reader-skills-mount')
        if(readerSlot)
            this.renderSkillsInto(readerSlot, { isReader: true })
    }

    renderGuideAllViews()
    {
        this.renderQuickGuide()
        const readerSlot = this.readerContainer?.querySelector('.js-reader-guide-mount')
        if(readerSlot)
            this.renderQuickGuideInto(readerSlot, { isReader: true })
    }

    getDiscoveryMarkup()
    {
        const { projects, skills } = this.getState()
        const featuredTarget = Math.max(1, projects.filter(p => p.featured).length)
        const skillsTarget = Math.max(1, skills.length)
        const items = [
            {
                label: `Sections (${this.discovery.sections.length}/${PORTFOLIO_SECTIONS.length})`,
                done: this.discovery.sections.length >= PORTFOLIO_SECTIONS.length
            },
            {
                label: `Featured Projects (${this.discovery.featuredProjects.length}/${featuredTarget})`,
                done: this.discovery.featuredProjects.length >= featuredTarget
            },
            {
                label: `Skill Categories (${this.discovery.skillCategories.length}/${skillsTarget})`,
                done: this.discovery.skillCategories.length >= skillsTarget
            },
            {
                label: '3D Workstation',
                done: this.discovery.workstation
            },
            {
                label: 'Hidden Signal',
                done: this.discovery.easterEgg
            }
        ]
        const unlockedCount = items.filter(item => item.done).length
        const pct = Math.round((unlockedCount / items.length) * 100)

        return /* html */`
            <div class="portfolio-discovery-box js-discovery-box" aria-label="Optional Portfolio Discovery Progress">
                <div class="discovery-head">
                    <span class="discovery-title">Portfolio Discovery (Optional)</span>
                    <span class="discovery-count">${unlockedCount} / ${items.length} discovered</span>
                </div>
                <div class="discovery-track"><div class="discovery-fill" style="width: ${pct}%"></div></div>
                <div class="discovery-items">
                    ${items.map(item => `<span class="discovery-badge ${item.done ? 'is-unlocked' : ''}">${item.done ? '✓ ' : ''}${escapeHtml(item.label)}</span>`).join('')}
                </div>
            </div>
        `
    }

    renderDiscoveryBoxes()
    {
        for(const slot of document.querySelectorAll('.js-discovery-slot'))
            slot.innerHTML = this.getDiscoveryMarkup()
    }

    getAvatarMarkup()
    {
        const { profile } = this.getState()
        const imgUrl = sanitizeHref(profile.profileImageUrl)
        if(imgUrl)
        {
            return /* html */`
                <div class="portfolio-avatar has-photo">
                    <img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(profile.profileImageAlt || 'Sanjaya Lakshan portrait')}" loading="lazy" />
                </div>
            `
        }

        return /* html */`
            <div class="portfolio-avatar">
                <span class="portfolio-avatar-fallback" aria-label="SL Monogram">SL</span>
            </div>
        `
    }

    getFactsGridMarkup()
    {
        const { profile } = this.getState()
        return /* html */`
            <div class="portfolio-facts-grid">
                <div class="portfolio-fact">
                    <span class="label">Education</span>
                    <span class="value">${escapeHtml(profile.educationLabel)}</span>
                </div>
                <div class="portfolio-fact">
                    <span class="label">Location</span>
                    <span class="value">${escapeHtml(profile.location)}</span>
                </div>
                <div class="portfolio-fact">
                    <span class="label">Practice</span>
                    <span class="value">${escapeHtml(profile.experienceRole)}</span>
                </div>
                <div class="portfolio-fact">
                    <span class="label">Languages</span>
                    <span class="value">${escapeHtml((profile.languages || []).join(' & '))}</span>
                </div>
            </div>
        `
    }

    getSafeMediaMarkup(url, alt, wrapperClass = 'portfolio-card-thumb', fallbackLabel = 'Project overview', badge = '')
    {
        const cleanUrl = sanitizeHref(url)
        const monogram = escapeHtml(badge || getInitials(fallbackLabel || alt))
        if(!cleanUrl)
        {
            return /* html */`
                <div class="${escapeHtml(wrapperClass)} is-missing-media">
                    <div class="media-fallback-box media-monogram-box" role="img" aria-label="${escapeHtml(alt || fallbackLabel)}">
                        <span class="media-monogram-mark" aria-hidden="true">${monogram}</span>
                        <span class="media-fallback-label">${escapeHtml(fallbackLabel || alt)}</span>
                    </div>
                </div>
            `
        }

        return /* html */`
            <div class="${escapeHtml(wrapperClass)}">
                <img src="${escapeHtml(cleanUrl)}" alt="${escapeHtml(alt || 'Project preview')}" loading="lazy" class="js-resilient-img" />
                <div class="media-fallback-box media-monogram-box is-hidden js-img-fallback" aria-hidden="true">
                    <span class="media-monogram-mark" aria-hidden="true">${monogram}</span>
                    <span class="media-fallback-label">${escapeHtml(fallbackLabel || alt)}</span>
                </div>
            </div>
        `
    }

    bindImageFallbacks(root)
    {
        if(!root)
            return
        for(const img of root.querySelectorAll('.js-resilient-img'))
        {
            const showFallback = () =>
            {
                const wrapper = img.parentElement
                const fallback = wrapper?.querySelector('.js-img-fallback')
                img.style.display = 'none'
                if(wrapper)
                    wrapper.classList.add('is-missing-media')
                if(fallback)
                {
                    fallback.classList.remove('is-hidden')
                    fallback.removeAttribute('aria-hidden')
                }
            }

            if(img.complete && img.naturalWidth === 0)
                showFallback()
            else
                img.addEventListener('error', showFallback, { once: true })
        }
    }

    bindSpotlightCards(root)
    {
        if(!root)
            return
        const supportsHover = typeof window !== 'undefined' && window.matchMedia?.('(hover: hover) and (pointer: fine)').matches
        if(!supportsHover)
            return

        for(const card of root.querySelectorAll('.js-spotlight-card'))
        {
            if(card.dataset.spotlightBound === '1')
                continue
            card.dataset.spotlightBound = '1'
            card.addEventListener('pointermove', (event) =>
            {
                const rect = card.getBoundingClientRect()
                const x = Math.round(event.clientX - rect.left)
                const y = Math.round(event.clientY - rect.top)
                card.style.setProperty('--spot-x', `${x}px`)
                card.style.setProperty('--spot-y', `${y}px`)
            })
        }
    }

    renderHome()
    {
        if(!this.homeContainer)
            return

        const { profile, projects } = this.getState()
        const publishedCount = projects.filter(p => p.published !== false).length
        const introHtml = (profile.introduction || [])
            .map(paragraph => `<p class="text">${escapeHtml(paragraph)}</p>`)
            .join('')
        const resumeUrl = sanitizeHref(profile.resumeUrl)
        const fullCvUrl = sanitizeHref(profile.fullCvUrl)

        this.homeContainer.innerHTML = /* html */`
            <div class="portfolio-profile-header">
                ${this.getAvatarMarkup()}
                <div class="portfolio-profile-meta">
                    <div class="portfolio-fullname">${escapeHtml(profile.fullName)}</div>
                    <h1 class="portfolio-displayname">${escapeHtml(profile.displayName)}</h1>
                    <div class="portfolio-role">${escapeHtml(profile.title)}</div>
                    ${profile.availabilityStatus ? `<div class="portfolio-availability-badge" title="${escapeHtml(profile.availabilityNote || '')}">${escapeHtml(profile.availabilityStatus)}</div>` : ''}
                </div>
            </div>

            ${this.getFactsGridMarkup()}

            ${introHtml}

            <div class="js-discovery-slot">${this.getDiscoveryMarkup()}</div>

            <div class="portfolio-actions">
                <button type="button" class="portfolio-chip-btn is-primary js-open-menu" data-tab="projects">Browse ${publishedCount} Projects</button>
                <button type="button" class="portfolio-chip-btn js-open-menu" data-tab="skills">Skills Explorer</button>
                <button type="button" class="portfolio-chip-btn js-open-menu" data-tab="guide">10-Q Quick Guide</button>
                <button type="button" class="portfolio-chip-btn js-open-menu" data-tab="contact">Contact</button>
                ${resumeUrl ? `<a class="portfolio-chip-btn" href="${escapeHtml(resumeUrl)}" target="_blank" rel="noreferrer" download>Download Resume</a>` : ''}
                ${fullCvUrl ? `<a class="portfolio-chip-btn" href="${escapeHtml(fullCvUrl)}" target="_blank" rel="noreferrer" download>Download Full CV</a>` : ''}
                ${this.isWebGLAvailable ? `<button type="button" class="portfolio-chip-btn js-teleport" data-respawn="projects">Drive to Projects</button>` : ''}
            </div>

            <div>
                <button type="button" class="portfolio-easter-egg-trigger js-easter-egg-btn">
                    ${this.discovery.easterEgg ? '✓ Hidden Signal decoded: Built from verified data + curiosity (Anuradhapura, LK)' : '&gt; signal::0x534C — inspect hidden portfolio note'}
                </button>
            </div>
        `

        this.bindCommonActions(this.homeContainer)
        this.bindEasterEgg(this.homeContainer)
    }

    bindEasterEgg(root)
    {
        const eggBtn = root.querySelector('.js-easter-egg-btn')
        if(eggBtn)
        {
            eggBtn.addEventListener('click', () =>
            {
                this.recordDiscovery('easterEgg')
                for(const btn of document.querySelectorAll('.js-easter-egg-btn'))
                    btn.textContent = '✓ Hidden Signal decoded: Built from verified data + curiosity (Anuradhapura, LK)'
            })
        }
    }

    getFilteredProjects()
    {
        const { projects } = this.getState()
        return filterProjects(projects, {
            category: this.activeProjectFilter,
            status: this.activeStatusFilter,
            technology: this.activeTechFilter,
            query: this.projectSearchQuery
        })
    }

    renderProjectCardsMarkup(projectsList, { isReader = false, cardClass = '' } = {})
    {
        const { projects } = this.getState()
        const publishedTotal = projects.filter(p => p.published !== false).length
        if(!projectsList.length)
        {
            return /* html */`
                <div class="portfolio-card portfolio-empty-state">
                    <div class="portfolio-card-title">No matching projects</div>
                    <p class="portfolio-card-desc">No project matched the active filters. Reset category, technology, status, or search to view all ${publishedTotal} projects.</p>
                </div>
            `
        }

        return projectsList
            .map((project, idx) =>
            {
                const gallery = resolveProjectImages(project)
                const thumbSrc = project.coverImageUrl || gallery[0]?.url || null
                const liveUrl = sanitizeHref(project.liveUrl)
                const repoUrl = sanitizeHref(project.repoUrl)
                const slug = escapeHtml(project.slug || project.id)
                const num = escapeHtml(formatProjectNumber(project, idx))

                return /* html */`
                    <article class="portfolio-card spotlight-card js-spotlight-card ${project.featured ? 'is-featured' : ''} ${cardClass}">
                        <div class="portfolio-card-grid">
                            ${this.getSafeMediaMarkup(thumbSrc, `${project.coverImageAlt || project.title}`, 'portfolio-card-thumb', `${project.title}`, num)}
                            <div class="portfolio-card-body">
                                <div class="portfolio-card-meta-row">
                                    <div class="portfolio-card-meta-left">
                                        <span class="portfolio-project-number">${num}</span>
                                        <span class="portfolio-meta-sep" aria-hidden="true">/</span>
                                        <span class="portfolio-category-label">${escapeHtml(project.category)}</span>
                                        ${project.teamType ? `<span class="portfolio-meta-sep" aria-hidden="true">&middot;</span><span class="portfolio-team-badge">${escapeHtml(project.teamType)}</span>` : ''}
                                    </div>
                                    <div class="portfolio-card-meta-right">
                                        <span class="portfolio-status-tag ${getStatusClass(project.statusType)}">${escapeHtml(project.status)}</span>
                                        ${project.featured ? '<span class="portfolio-featured-label">Featured</span>' : ''}
                                    </div>
                                </div>
                                <h3 class="portfolio-card-title">${escapeHtml(project.title)}</h3>
                                <p class="portfolio-card-desc">${escapeHtml(project.shortDescription || project.shortSummary || project.overview)}</p>
                                <div class="portfolio-tech-list">
                                    ${(project.technologies || []).map(tech => `<span class="portfolio-tech-item">${escapeHtml(tech)}</span>`).join('')}
                                </div>
                                <div class="portfolio-actions">
                                    ${isReader
                                        ? `<a href="/projects/${slug}" class="portfolio-chip-btn is-primary js-open-case-study" data-slug="${slug}">View Project</a>`
                                        : `<button type="button" class="portfolio-chip-btn is-primary js-open-project" data-id="${escapeHtml(project.id)}" data-slug="${slug}">View Project</button>`
                                    }
                                    ${liveUrl ? `<a class="portfolio-chip-btn is-subtle" href="${escapeHtml(liveUrl)}" target="_blank" rel="noreferrer">Live Demo</a>` : ''}
                                    ${repoUrl ? `<a class="portfolio-chip-btn is-subtle" href="${escapeHtml(repoUrl)}" target="_blank" rel="noreferrer">GitHub</a>` : ''}
                                </div>
                            </div>
                        </div>
                    </article>
                `
            })
            .join('')
    }

    renderFeaturedCarouselMarkup(featuredProjects)
    {
        if(!featuredProjects.length)
            return ''

        return /* html */`
            <div class="featured-carousel-shell">
                <div class="featured-carousel-head">
                    <div>
                        <h2 id="reader-featured-heading">Featured Projects (${featuredProjects.length})</h2>
                        <p class="portfolio-section-note" style="margin-bottom: 0;">Highlighted client systems, academic builds, and interactive products — drag or arrow-key through, or open any case study.</p>
                    </div>
                    <div class="featured-carousel-controls">
                        <button type="button" class="portfolio-chip-btn is-subtle js-carousel-prev" aria-label="Previous featured project">&larr; Prev</button>
                        <button type="button" class="portfolio-chip-btn is-subtle js-carousel-next" aria-label="Next featured project">Next &rarr;</button>
                        <a href="/projects" class="portfolio-chip-btn is-primary js-footer-route" data-route="/projects">View All Projects &rarr;</a>
                    </div>
                </div>
                <div class="featured-snap-track js-featured-track" tabindex="0" role="region" aria-label="Featured Projects Carousel">
                    ${featuredProjects.map((project, idx) =>
                    {
                        const gallery = resolveProjectImages(project)
                        const thumbSrc = project.coverImageUrl || gallery[0]?.url || null
                        const liveUrl = sanitizeHref(project.liveUrl)
                        const repoUrl = sanitizeHref(project.repoUrl)
                        const slug = escapeHtml(project.slug || project.id)
                        const num = escapeHtml(formatProjectNumber(project, idx))

                        return /* html */`
                            <article class="featured-snap-card spotlight-card js-spotlight-card">
                                <div class="featured-snap-top">
                                    <span class="featured-snap-number">${num}</span>
                                    <div class="portfolio-card-meta-right">
                                        ${project.teamType ? `<span class="portfolio-team-badge">${escapeHtml(project.teamType)}</span>` : ''}
                                        <span class="portfolio-status-tag ${getStatusClass(project.statusType)}">${escapeHtml(project.status)}</span>
                                    </div>
                                </div>
                                ${this.getSafeMediaMarkup(thumbSrc, `${project.coverImageAlt || project.title}`, 'featured-snap-media', project.title, num)}
                                <div class="featured-snap-body">
                                    <div class="portfolio-category-label">${escapeHtml(project.category)} &middot; ${escapeHtml(project.year || project.projectDate || '')}</div>
                                    <h3 class="portfolio-card-title">${escapeHtml(project.title)}</h3>
                                    <p class="portfolio-card-desc">${escapeHtml(project.shortDescription || project.shortSummary || project.overview)}</p>
                                    <div class="portfolio-tech-list">
                                        ${(project.technologies || []).slice(0, 5).map(tech => `<span class="portfolio-tech-item">${escapeHtml(tech)}</span>`).join('')}
                                    </div>
                                    <div class="portfolio-actions">
                                        <a href="/projects/${slug}" class="portfolio-chip-btn is-primary js-open-case-study" data-slug="${slug}">Read Case Study</a>
                                        ${liveUrl ? `<a class="portfolio-chip-btn is-subtle" href="${escapeHtml(liveUrl)}" target="_blank" rel="noreferrer">Live Demo</a>` : ''}
                                        ${repoUrl ? `<a class="portfolio-chip-btn is-subtle" href="${escapeHtml(repoUrl)}" target="_blank" rel="noreferrer">GitHub</a>` : ''}
                                    </div>
                                </div>
                            </article>
                        `
                    }).join('')}
                </div>
            </div>
        `
    }

    bindFeaturedCarousel(root)
    {
        const track = root.querySelector('.js-featured-track')
        const prevBtn = root.querySelector('.js-carousel-prev')
        const nextBtn = root.querySelector('.js-carousel-next')
        if(!track)
            return

        const getStep = () =>
        {
            const firstCard = track.querySelector('.featured-snap-card')
            return firstCard ? firstCard.getBoundingClientRect().width + 14 : 360
        }

        const behavior = this.isReducedMotion ? 'auto' : 'smooth'
        if(prevBtn)
            prevBtn.addEventListener('click', () => track.scrollBy({ left: -getStep(), behavior }))
        if(nextBtn)
            nextBtn.addEventListener('click', () => track.scrollBy({ left: getStep(), behavior }))

        track.addEventListener('keydown', (event) =>
        {
            if(event.key === 'ArrowRight')
            {
                event.preventDefault()
                track.scrollBy({ left: getStep(), behavior })
            }
            else if(event.key === 'ArrowLeft')
            {
                event.preventDefault()
                track.scrollBy({ left: -getStep(), behavior })
            }
        })

        // Pointer drag scroll on desktop
        let isDragging = false
        let startX = 0
        let scrollLeft = 0
        track.addEventListener('pointerdown', (event) =>
        {
            if(event.target.closest('a, button'))
                return
            isDragging = true
            startX = event.clientX
            scrollLeft = track.scrollLeft
            track.classList.add('is-grabbing')
        })
        track.addEventListener('pointermove', (event) =>
        {
            if(!isDragging)
                return
            const dx = event.clientX - startX
            track.scrollLeft = scrollLeft - dx
        })
        const stopDrag = () =>
        {
            isDragging = false
            track.classList.remove('is-grabbing')
        }
        track.addEventListener('pointerup', stopDrag)
        track.addEventListener('pointercancel', stopDrag)
        track.addEventListener('pointerleave', stopDrag)
    }

    renderCrossGalleryMarkup(publishedProjects)
    {
        const galleryItems = buildCrossProjectGallery(publishedProjects)
        if(!galleryItems.length)
            return ''

        return /* html */`
            <div class="project-gallery-showcase">
                <div class="project-gallery-head">
                    <div>
                        <div class="portfolio-subheading" style="margin-top: 0; margin-bottom: 2px;">Project Image Gallery</div>
                        <p class="portfolio-section-note" style="margin-bottom: 0;">Select any visual screen below to inspect full-size frames across all ${publishedProjects.length} projects.</p>
                    </div>
                    <span class="portfolio-result-count" style="margin-bottom: 0;">${galleryItems.length} visuals</span>
                </div>
                <div class="project-gallery-grid">
                    ${galleryItems.map((item, idx) => /* html */`
                        <button
                            type="button"
                            class="project-gallery-tile spotlight-card js-spotlight-card js-open-showcase-lightbox"
                            data-gallery-index="${idx}"
                            aria-label="Inspect ${escapeHtml(item.projectTitle)}: ${escapeHtml(item.caption)}"
                        >
                            ${this.getSafeMediaMarkup(item.url, item.alt, 'project-gallery-thumb', item.projectTitle, item.projectNumber)}
                            <span class="project-gallery-meta">
                                <span class="project-gallery-num">${escapeHtml(item.projectNumber)} &middot; ${escapeHtml(item.projectTitle)}</span>
                                <span class="project-gallery-cap">${escapeHtml(item.caption)}</span>
                            </span>
                        </button>
                    `).join('')}
                </div>
            </div>
        `
    }

    renderProjectsInto(container, { isReader = false } = {})
    {
        if(!container)
            return

        const { projects } = this.getState()
        const publishedProjects = projects.filter(p => p.published !== false)
        const technologies = extractProjectTechnologies(publishedProjects)

        const filters = GALLERY_CATEGORIES.map(categoryId =>
        {
            const count = categoryId === 'all'
                ? publishedProjects.length
                : publishedProjects.filter(p => (p.galleryCategories || []).includes(categoryId)).length
            return {
                id: categoryId,
                label: categoryId === 'all' ? `All (${count})` : `${categoryId} (${count})`
            }
        })

        const filterButtonsHtml = filters
            .map(filter => /* html */`
                <button
                    type="button"
                    class="portfolio-chip-btn js-project-filter ${this.activeProjectFilter === filter.id ? 'is-active' : ''}"
                    data-filter="${escapeHtml(filter.id)}"
                >${escapeHtml(filter.label)}</button>
            `)
            .join('')

        const activeStatusNorm = normalizeStatusFilter(this.activeStatusFilter)
        const statusButtonsHtml = STATUS_FILTERS
            .map(status => /* html */`
                <button
                    type="button"
                    class="portfolio-chip-btn is-subtle js-status-filter js-project-status-filter ${activeStatusNorm === status.id ? 'is-active' : ''}"
                    data-status="${escapeHtml(status.id)}"
                >${escapeHtml(status.label)}</button>
            `)
            .join('')

        const techOptionsHtml = [
            `<option value="all" ${this.activeTechFilter === 'all' ? 'selected' : ''}>All Technologies (${technologies.length})</option>`,
            ...technologies.map(tech => /* html */`
                <option value="${escapeHtml(tech)}" ${this.activeTechFilter === tech ? 'selected' : ''}>${escapeHtml(tech)}</option>
            `)
        ].join('')

        const filteredProjects = this.getFilteredProjects()
        const headingTag = isReader
            ? `<h2 id="reader-projects-heading">Complete Project Catalogue (${publishedProjects.length})</h2>`
            : `<div class="title">Projects (${publishedProjects.length})</div>`

        container.innerHTML = /* html */`
            ${headingTag}
            <p class="portfolio-section-note">
                ${publishedProjects.length} verified engineering products across Web, Mobile, Coursework, Client Work, and Hardware. Filter by category, technology, or status and open any project case study.
            </p>
            <div class="portfolio-search-row">
                <input
                    type="search"
                    class="portfolio-search-input js-project-search"
                    placeholder="Search projects, technologies, roles..."
                    aria-label="Search projects"
                    value="${escapeHtml(this.projectSearchQuery)}"
                />
                <select class="portfolio-tech-select js-project-tech-filter" aria-label="Filter projects by technology">
                    ${techOptionsHtml}
                </select>
                <button type="button" class="portfolio-chip-btn is-subtle js-project-clear">Clear</button>
            </div>
            <div class="portfolio-filter-row" role="group" aria-label="Filter projects by category">${filterButtonsHtml}</div>
            <div class="portfolio-filter-row portfolio-status-filter-row" role="group" aria-label="Filter projects by status">${statusButtonsHtml}</div>
            <div class="portfolio-result-count js-project-count" aria-live="polite">Showing ${filteredProjects.length} of ${publishedProjects.length} projects</div>
            <div class="${isReader ? 'reader-cards-grid' : 'portfolio-cards'} js-project-results">${this.renderProjectCardsMarkup(filteredProjects, { isReader })}</div>
            ${isReader ? this.renderCrossGalleryMarkup(publishedProjects) : ''}
        `

        const searchInput = container.querySelector('.js-project-search')
        if(searchInput)
        {
            searchInput.addEventListener('keydown', (event) =>
            {
                if(event.key !== 'Escape')
                    event.stopPropagation()
            })
            searchInput.addEventListener('input', () =>
            {
                this.projectSearchQuery = searchInput.value
                this.updateProjectResultsOnly(container)
                this.syncProjectFilterUrl()
            })
        }

        const techSelect = container.querySelector('.js-project-tech-filter')
        if(techSelect)
        {
            techSelect.addEventListener('change', () =>
            {
                this.activeTechFilter = techSelect.value || 'all'
                this.renderProjectsAllViews()
            })
        }

        const clearBtn = container.querySelector('.js-project-clear')
        if(clearBtn)
        {
            clearBtn.addEventListener('click', () =>
            {
                this.activeProjectFilter = 'all'
                this.activeStatusFilter = 'all'
                this.activeTechFilter = 'all'
                this.projectSearchQuery = ''
                this.renderProjectsAllViews()
            })
        }

        for(const button of container.querySelectorAll('.js-project-filter'))
        {
            button.addEventListener('click', () =>
            {
                this.activeProjectFilter = button.dataset.filter || 'all'
                this.renderProjectsAllViews()
            })
        }

        for(const button of container.querySelectorAll('.js-status-filter'))
        {
            button.addEventListener('click', () =>
            {
                this.activeStatusFilter = normalizeStatusFilter(button.dataset.status || 'all')
                this.renderProjectsAllViews()
            })
        }

        const crossGallery = buildCrossProjectGallery(publishedProjects)
        for(const tile of container.querySelectorAll('.js-open-showcase-lightbox'))
        {
            tile.addEventListener('click', () =>
            {
                const idx = Number(tile.dataset.galleryIndex || 0)
                this.openLightboxGallery(crossGallery.map(item => ({
                    url: item.url,
                    alt: item.alt,
                    caption: `${item.projectNumber} · ${item.projectTitle} — ${item.caption}`,
                    projectSlug: item.projectSlug
                })), idx, tile)
            })
        }

        this.bindProjectDetailButtons(container)
        this.bindImageFallbacks(container)
        this.bindSpotlightCards(container)
    }

    renderProjects()
    {
        this.renderProjectsInto(this.projectsContainer, { isReader: false })
    }

    updateProjectResultsOnly(sourceRoot = null)
    {
        const { projects } = this.getState()
        const publishedTotal = projects.filter(p => p.published !== false).length
        const filteredProjects = this.getFilteredProjects()
        const readerSlot = this.readerContainer?.querySelector('.js-reader-projects-mount')
        const roots = [
            { el: this.projectsContainer, isReader: false },
            { el: readerSlot, isReader: true }
        ].filter(entry => Boolean(entry.el))

        for(const { el: root, isReader } of roots)
        {
            const input = root.querySelector('.js-project-search')
            if(input && root !== sourceRoot && input.value !== this.projectSearchQuery)
                input.value = this.projectSearchQuery

            const countEl = root.querySelector('.js-project-count')
            const resultsEl = root.querySelector('.js-project-results')
            if(countEl)
                countEl.textContent = `Showing ${filteredProjects.length} of ${publishedTotal} projects`
            if(resultsEl)
            {
                resultsEl.innerHTML = this.renderProjectCardsMarkup(filteredProjects, { isReader })
                this.bindProjectDetailButtons(resultsEl)
                this.bindImageFallbacks(resultsEl)
                this.bindSpotlightCards(resultsEl)
            }
        }
    }

    bindProjectDetailButtons(root)
    {
        const { projects } = this.getState()
        for(const button of root.querySelectorAll('.js-open-project'))
        {
            button.addEventListener('click', () =>
            {
                const project = projects.find(item => String(item.id) === button.dataset.id || item.slug === button.dataset.slug)
                if(project)
                    this.openProjectDetail(project)
            })
        }

        for(const link of root.querySelectorAll('.js-open-case-study'))
        {
            link.addEventListener('click', (event) =>
            {
                event.preventDefault()
                const slug = link.dataset.slug || link.getAttribute('href')?.replace(/^\/projects\//, '')
                if(slug)
                {
                    if(this.game?.modals?.state === 1 || this.game?.modals?.state === 2)
                        this.game.modals.close()
                    if(this.game?.menu?.state === 1 || this.game?.menu?.state === 2)
                        this.game.menu.close()
                    this.navigateToRoute(`/projects/${encodeURIComponent(slug)}`)
                }
            })
        }
    }

    findSkillMatches(skillName)
    {
        const { projects, services } = this.getState()
        const normalized = skillName.toLowerCase()
        const matchedProjects = projects.filter(project =>
            (project.technologies || []).some(tech =>
            {
                const t = tech.toLowerCase()
                return t === normalized || t.includes(normalized) || normalized.includes(t)
            })
        )
        const matchedServices = services.filter(service =>
            (service.technologies || []).some(tech =>
            {
                const t = tech.toLowerCase()
                return t === normalized || t.includes(normalized) || normalized.includes(t)
            })
        )
        return { matchedProjects, matchedServices }
    }

    renderSkillsInto(container, { isReader = false } = {})
    {
        if(!container)
            return

        const { skills } = this.getState()
        const totalSkills = skills.reduce((sum, group) => sum + (group.skills || []).length, 0)

        const categoryFiltersHtml = [
            `<button type="button" class="portfolio-chip-btn js-skill-cat-btn ${this.activeSkillCategory === 'all' ? 'is-active' : ''}" data-category="all">All ${skills.length} Categories (${totalSkills})</button>`,
            ...skills.map(group => /* html */`
                <button
                    type="button"
                    class="portfolio-chip-btn js-skill-cat-btn ${this.activeSkillCategory === group.id ? 'is-active' : ''}"
                    data-category="${escapeHtml(group.id)}"
                >${escapeHtml(group.category)} (${(group.skills || []).length})</button>
            `)
        ].join('')

        const visibleGroups = this.activeSkillCategory === 'all'
            ? skills
            : skills.filter(group => group.id === this.activeSkillCategory)

        const categoriesHtml = visibleGroups
            .map(group => /* html */`
                <div class="portfolio-card">
                    <div class="portfolio-card-top">
                        <div class="portfolio-card-title">${escapeHtml(group.category)}</div>
                        <span class="portfolio-status-tag">${(group.skills || []).length} skills</span>
                    </div>
                    <div class="portfolio-card-desc">${escapeHtml(group.summary)}</div>
                    <div class="skills-tech-grid">
                        ${(group.skills || []).map(skill =>
                        {
                            const { matchedProjects } = this.findSkillMatches(skill)
                            const isSelected = this.selectedSkillName === skill
                            const metaText = matchedProjects.length
                                ? `${matchedProjects.length} project${matchedProjects.length === 1 ? '' : 's'}`
                                : 'Core capability'
                            return /* html */`
                                <button
                                    type="button"
                                    class="skill-tech-card js-skill-card ${isSelected ? 'is-selected' : ''}"
                                    data-skill="${escapeHtml(skill)}"
                                    data-category="${escapeHtml(group.id)}"
                                >
                                    <span class="tech-name">${escapeHtml(skill)}</span>
                                    <span class="tech-meta">${escapeHtml(metaText)}</span>
                                </button>
                            `
                        }).join('')}
                    </div>
                </div>
            `)
            .join('')

        let inspectorHtml = ''
        if(this.selectedSkillName)
        {
            const { matchedProjects, matchedServices } = this.findSkillMatches(this.selectedSkillName)
            inspectorHtml = /* html */`
                <div class="skill-inspector-box" aria-live="polite">
                    <div class="inspector-title">Selected Technology: ${escapeHtml(this.selectedSkillName)}</div>
                    <div class="inspector-note">
                        ${matchedProjects.length ? `Used in ${matchedProjects.length} portfolio project(s).` : 'Applied across general development and media workflows.'}
                        ${matchedServices.length ? ` Aligned with: ${matchedServices.map(s => escapeHtml(s.title)).join(', ')}.` : ''}
                    </div>
                    <div class="portfolio-actions">
                        ${matchedProjects.map(p => isReader
                            ? `<a href="/projects/${escapeHtml(p.slug || p.id)}" class="portfolio-chip-btn js-open-case-study" data-slug="${escapeHtml(p.slug || p.id)}">${escapeHtml(p.title)}</a>`
                            : `<button type="button" class="portfolio-chip-btn js-open-project" data-id="${escapeHtml(p.id)}" data-slug="${escapeHtml(p.slug || p.id)}">${escapeHtml(p.title)}</button>`
                        ).join('')}
                        ${matchedServices.length ? `<button type="button" class="portfolio-chip-btn is-subtle js-open-menu" data-tab="services">View Services</button>` : ''}
                    </div>
                </div>
            `
        }

        const headingTag = isReader
            ? `<h2 id="reader-skills-heading">Skills Explorer (${totalSkills} Capabilities across ${skills.length} Categories)</h2>`
            : `<div class="title">Skills Explorer (${totalSkills})</div>`

        container.innerHTML = /* html */`
            ${headingTag}
            <p class="portfolio-section-note">
                Verified technical capabilities grouped by domain. Select any category or technology card to inspect related projects and services.
            </p>
            <div class="portfolio-filter-row" role="group" aria-label="Skill category filter">${categoryFiltersHtml}</div>
            ${inspectorHtml}
            <div class="${isReader ? 'reader-cards-grid' : 'portfolio-cards'}">${categoriesHtml}</div>
        `

        for(const btn of container.querySelectorAll('.js-skill-cat-btn'))
        {
            btn.addEventListener('click', () =>
            {
                const category = btn.dataset.category || 'all'
                this.activeSkillCategory = category
                this.recordDiscovery('skillCategory', category)
                this.renderSkillsAllViews()
            })
        }

        for(const card of container.querySelectorAll('.js-skill-card'))
        {
            card.addEventListener('click', () =>
            {
                const skill = card.dataset.skill
                const cat = card.dataset.category
                this.selectedSkillName = this.selectedSkillName === skill ? null : skill
                if(cat)
                    this.recordDiscovery('skillCategory', cat)
                this.renderSkillsAllViews()
            })
        }

        this.bindProjectDetailButtons(container)
        this.bindCommonActions(container)
    }

    renderSkills()
    {
        this.renderSkillsInto(this.skillsContainer, { isReader: false })
    }

    getTimelineMarkup()
    {
        const { journey } = this.getState()
        const milestoneLinks = {
            'freelance-developer': { label: 'View Client Work', filter: 'Client Work' },
            'nibm-software-engineering': { label: 'View NIBM Coursework', filter: 'Coursework' },
            'continuing-craft': { label: 'Explore Hardware Prototypes', filter: 'Hardware' }
        }

        return journey
            .map((item, idx) =>
            {
                const action = milestoneLinks[item.id]
                const num = String(idx + 1).padStart(2, '0')
                const imgUrl = sanitizeHref(item.imageUrl)
                const extUrl = sanitizeHref(item.externalLink)
                return /* html */`
                    <div class="portfolio-milestone">
                        <div class="meta">${num} &middot; ${escapeHtml(item.areaTag)} &middot; ${escapeHtml(item.period)}</div>
                        <div class="name">${escapeHtml(item.title)}</div>
                        <div class="desc">${escapeHtml(item.subtitle)} — ${escapeHtml(item.description)}</div>
                        ${imgUrl ? `
                            <div class="milestone-media-preview">
                                <img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(item.title)}" loading="lazy" class="js-resilient-img" />
                                <div class="media-fallback-box media-monogram-box is-hidden js-img-fallback" aria-hidden="true">
                                    <span class="media-monogram-mark" aria-hidden="true">${num}</span>
                                    <span class="media-fallback-label">${escapeHtml(item.title)}</span>
                                </div>
                            </div>
                        ` : ''}
                        ${(action || extUrl) ? `
                            <div class="portfolio-actions">
                                ${action ? `<button type="button" class="portfolio-chip-btn is-subtle js-jump-projects" data-filter="${escapeHtml(action.filter)}">${escapeHtml(action.label)}</button>` : ''}
                                ${extUrl ? `<a href="${escapeHtml(extUrl)}" class="portfolio-chip-btn is-subtle" target="_blank" rel="noreferrer">View Story</a>` : ''}
                            </div>
                        ` : ''}
                    </div>
                `
            })
            .join('')
    }

    renderJourney()
    {
        if(!this.journeyContainer)
            return

        const { profile, journey } = this.getState()
        this.journeyContainer.innerHTML = /* html */`
            <div class="title">Journey Timeline</div>
            <p class="portfolio-section-note">
                ${journey.length} verified educational and professional milestones for ${escapeHtml(profile.shortName)}, aligned with the interactive 3D Milestones path.
            </p>

            <div class="portfolio-timeline">${this.getTimelineMarkup()}</div>

            <div class="portfolio-actions">
                ${this.isWebGLAvailable ? `<button type="button" class="portfolio-chip-btn js-teleport" data-respawn="career">Drive to 3D Milestones</button>` : ''}
                <button type="button" class="portfolio-chip-btn js-open-menu" data-tab="services">View Services</button>
                <button type="button" class="portfolio-chip-btn js-open-menu" data-tab="contact">Direct Contact</button>
            </div>
        `

        this.bindCommonActions(this.journeyContainer)
        this.bindImageFallbacks(this.journeyContainer)
    }

    getAboutDetailsMarkup()
    {
        const { profile } = this.getState()
        const details = profile.aboutDetails || {}
        const interests = Array.isArray(details.interests) ? details.interests : []
        const hobbies = Array.isArray(profile.hobbies) ? profile.hobbies : []
        return /* html */`
            <div class="about-details-grid">
                ${details.background ? `
                    <div class="portfolio-card about-detail-card">
                        <div class="portfolio-card-meta-row"><span class="portfolio-category-label">Background &amp; Focus</span></div>
                        <p class="portfolio-card-desc" style="margin-bottom: 0;">${escapeHtml(details.background)}</p>
                    </div>
                ` : ''}
                ${details.problemSolvingApproach ? `
                    <div class="portfolio-card about-detail-card">
                        <div class="portfolio-card-meta-row"><span class="portfolio-category-label">Problem-Solving Approach</span></div>
                        <p class="portfolio-card-desc" style="margin-bottom: 0;">${escapeHtml(details.problemSolvingApproach)}</p>
                    </div>
                ` : ''}
                ${interests.length ? `
                    <div class="portfolio-card about-detail-card">
                        <div class="portfolio-card-meta-row"><span class="portfolio-category-label">Development Interests</span></div>
                        <ul class="case-study-list" style="margin-bottom: 0;">
                            ${interests.map(item => `<li>${escapeHtml(item)}</li>`).join('')}
                        </ul>
                    </div>
                ` : ''}
                ${details.futureGoals ? `
                    <div class="portfolio-card about-detail-card">
                        <div class="portfolio-card-meta-row"><span class="portfolio-category-label">Future Goals</span></div>
                        <p class="portfolio-card-desc" style="margin-bottom: 0;">${escapeHtml(details.futureGoals)}</p>
                    </div>
                ` : ''}
                ${hobbies.length ? `
                    <div class="portfolio-card about-detail-card">
                        <div class="portfolio-card-meta-row"><span class="portfolio-category-label">Hobbies &amp; Creative Pursuits</span></div>
                        <div class="portfolio-tech-list" style="margin-bottom: 0;">
                            ${hobbies.map(h => `<span class="portfolio-tech-item">${escapeHtml(h)}</span>`).join('')}
                        </div>
                    </div>
                ` : ''}
            </div>
        `
    }

    getExperienceMarkup()
    {
        const { profile } = this.getState()
        const entries = Array.isArray(profile.experienceEntries) ? profile.experienceEntries : []
        if(!entries.length)
            return ''

        return /* html */`
            <div class="experience-accordion-list">
                ${entries.map((entry, idx) =>
                {
                    const isOpen = this.openExperienceIds.has(entry.id)
                    const num = String(idx + 1).padStart(2, '0')
                    return /* html */`
                        <div class="experience-card ${isOpen ? 'is-open' : ''}" data-exp-id="${escapeHtml(entry.id)}">
                            <button type="button" class="experience-trigger js-exp-toggle" aria-expanded="${String(isOpen)}">
                                <div class="experience-head-left">
                                    <span class="portfolio-project-number">${num}</span>
                                    <div>
                                        <div class="experience-role">${escapeHtml(entry.role)}</div>
                                        <div class="experience-org">${escapeHtml(entry.organization)} &middot; ${escapeHtml(entry.period)}${entry.location ? ` &middot; ${escapeHtml(entry.location)}` : ''}</div>
                                    </div>
                                </div>
                                <span class="experience-toggle-icon" aria-hidden="true">${isOpen ? '−' : '+'}</span>
                            </button>
                            <div class="experience-panel">
                                <p class="text" style="margin-bottom: 10px;">${escapeHtml(entry.description)}</p>
                                ${Array.isArray(entry.responsibilities) && entry.responsibilities.length ? `
                                    <div class="portfolio-subheading" style="margin-top: 0;">Key Responsibilities</div>
                                    <ul class="case-study-list">
                                        ${entry.responsibilities.map(item => `<li>${escapeHtml(item)}</li>`).join('')}
                                    </ul>
                                ` : ''}
                                ${Array.isArray(entry.deliverables) && entry.deliverables.length ? `
                                    <div class="portfolio-subheading">Delivered Systems &amp; Work</div>
                                    <ul class="case-study-list">
                                        ${entry.deliverables.map(item => `<li>${escapeHtml(item)}</li>`).join('')}
                                    </ul>
                                ` : ''}
                                ${Array.isArray(entry.technologies) && entry.technologies.length ? `
                                    <div class="portfolio-tech-list" style="margin-top: 8px; margin-bottom: 0;">
                                        ${entry.technologies.map(t => `<span class="portfolio-tech-item">${escapeHtml(t)}</span>`).join('')}
                                    </div>
                                ` : ''}
                            </div>
                        </div>
                    `
                }).join('')}
            </div>
        `
    }

    bindExperienceHandlers(root)
    {
        if(!root)
            return
        for(const toggle of root.querySelectorAll('.js-exp-toggle'))
        {
            toggle.addEventListener('click', () =>
            {
                const card = toggle.closest('.experience-card')
                const id = card?.dataset.expId
                const isOpen = card.classList.toggle('is-open')
                toggle.setAttribute('aria-expanded', String(isOpen))
                if(id)
                {
                    if(isOpen)
                        this.openExperienceIds.add(id)
                    else
                        this.openExperienceIds.delete(id)
                }
                const icon = toggle.querySelector('.experience-toggle-icon')
                if(icon)
                    icon.textContent = isOpen ? '−' : '+'
            })
        }
    }

    getVerifiedStatsMarkup()
    {
        const { projects, skills, journey, services } = this.getState()
        const publishedCount = projects.filter(p => p.published !== false).length
        const stats = [
            { label: 'Published Projects', value: publishedCount },
            { label: 'Skill Categories', value: skills.length },
            { label: 'Verified Milestones', value: journey.length },
            { label: 'Service Areas', value: services.length }
        ]

        return /* html */`
            <div class="reader-stats-strip js-stats-strip">
                ${stats.map(s => /* html */`
                    <div class="reader-stat-card">
                        <strong class="reader-stat-num js-stat-count" data-target="${s.value}">${this.statsAnimated ? s.value : 0}</strong>
                        <span>${escapeHtml(s.label)}</span>
                    </div>
                `).join('')}
            </div>
        `
    }

    bindStatCounters(root)
    {
        if(this.statObserver)
        {
            this.statObserver.disconnect()
            this.statObserver = null
        }
        const strip = root.querySelector('.js-stats-strip')
        if(!strip || this.statsAnimated)
            return

        const runCountUp = () =>
        {
            this.statsAnimated = true
            const reduced = this.isReducedMotion
            for(const el of strip.querySelectorAll('.js-stat-count'))
            {
                const target = Number(el.dataset.target || 0)
                if(reduced || target <= 0)
                {
                    el.textContent = String(target)
                    continue
                }
                const start = performance.now()
                const duration = 550
                const tick = (now) =>
                {
                    const t = Math.min(1, (now - start) / duration)
                    el.textContent = String(Math.round(target * (1 - Math.pow(1 - t, 3))))
                    if(t < 1)
                        requestAnimationFrame(tick)
                    else
                        el.textContent = String(target)
                }
                requestAnimationFrame(tick)
            }
        }

        if(typeof IntersectionObserver === 'undefined')
        {
            runCountUp()
            return
        }

        this.statObserver = new IntersectionObserver((entries) =>
        {
            if(entries.some(e => e.isIntersecting))
            {
                runCountUp()
                this.statObserver?.disconnect()
            }
        }, { threshold: 0.25 })
        this.statObserver.observe(strip)
    }

    getHighlightsMarkup()
    {
        const { profile } = this.getState()
        const highlights = Array.isArray(profile.highlights) ? profile.highlights : []
        if(!highlights.length)
            return ''

        return /* html */`
            <div class="reader-cards-grid">
                ${highlights.map((item, idx) => /* html */`
                    <div class="portfolio-card spotlight-card js-spotlight-card">
                        <div class="portfolio-card-meta-row">
                            <span class="portfolio-project-number">${String(idx + 1).padStart(2, '0')}</span>
                            <span class="portfolio-meta-sep" aria-hidden="true">/</span>
                            <span class="portfolio-category-label">${escapeHtml(item.kicker || 'Highlight')}</span>
                        </div>
                        <div class="portfolio-card-title">${escapeHtml(item.title)}</div>
                        <p class="portfolio-card-desc" style="margin-bottom: 0;">${escapeHtml(item.description)}</p>
                    </div>
                `).join('')}
            </div>
        `
    }

    renderCredentialCards(items = [], emptyHeading = 'Academic & Credential Record')
    {
        if(!items.length)
        {
            return /* html */`
                <div class="portfolio-card certification-ready-card">
                    <div class="portfolio-card-meta-row">
                        <span class="portfolio-category-label">${escapeHtml(emptyHeading)}</span>
                        <span class="portfolio-meta-sep" aria-hidden="true">&middot;</span>
                        <span class="portfolio-status-tag is-coursework">Verified Standing</span>
                    </div>
                    <div class="portfolio-card-title">Formal Studies at NIBM &amp; Shipped Software Systems</div>
                    <p class="portfolio-card-desc" style="margin-bottom: 0;">
                        No third-party certificates or awards are fabricated. Active academic work is anchored in ongoing Software Engineering studies at NIBM, Sri Lanka (2024 – Present), alongside verified project case studies. Records added in Admin CMS appear automatically here.
                    </p>
                </div>
            `
        }

        return /* html */`
            <div class="reader-cards-grid">
                ${items.map((item) =>
                {
                    const verifyUrl = sanitizeHref(item.credentialUrl || item.verificationUrl)
                    const imgUrl = sanitizeHref(item.imageUrl || item.assetUrl)
                    const title = item.title || item.name
                    const period = item.period || item.date
                    return /* html */`
                        <div class="portfolio-card spotlight-card js-spotlight-card">
                            ${imgUrl ? this.getSafeMediaMarkup(imgUrl, title, 'portfolio-card-thumb', title) : ''}
                            <div class="portfolio-card-meta-row" ${imgUrl ? 'style="margin-top: 8px;"' : ''}>
                                <span class="portfolio-category-label">${escapeHtml(item.issuer || 'Verified Record')}</span>
                                ${period ? `<span class="portfolio-status-tag is-personal">${escapeHtml(period)}</span>` : ''}
                            </div>
                            <div class="portfolio-card-title">${escapeHtml(title)}</div>
                            ${item.description ? `<p class="portfolio-card-desc">${escapeHtml(item.description)}</p>` : ''}
                            ${verifyUrl ? `
                                <div class="portfolio-actions">
                                    <a href="${escapeHtml(verifyUrl)}" class="portfolio-chip-btn is-primary" target="_blank" rel="noreferrer">Verify Record</a>
                                </div>
                            ` : ''}
                        </div>
                    `
                }).join('')}
            </div>
        `
    }

    getCertificationsMarkup()
    {
        const { profile } = this.getState()
        const certs = Array.isArray(profile.certifications) ? profile.certifications : []
        return this.renderCredentialCards(certs, 'Academic & Credential Record')
    }

    getMarqueeMarkup()
    {
        const { skills } = this.getState()
        const allTech = []
        for(const group of skills)
        {
            for(const item of (group.skills || []))
                allTech.push(item)
        }
        if(!allTech.length)
            return ''

        const rowHtml = allTech
            .map(t => `<span class="marquee-pill">${escapeHtml(t)}</span>`)
            .join('<span class="marquee-sep" aria-hidden="true">&middot;</span>')
        return /* html */`
            <div class="reader-marquee-wrap" aria-label="Core technologies and tools">
                <div class="reader-marquee-track">
                    <div class="reader-marquee-group">${rowHtml}<span class="marquee-sep" aria-hidden="true">&middot;</span></div>
                    <div class="reader-marquee-group" aria-hidden="true">${rowHtml}<span class="marquee-sep" aria-hidden="true">&middot;</span></div>
                </div>
            </div>
        `
    }

    getServiceCardMarkup(service, { isReader = false } = {})
    {
        const { projects } = this.getState()
        const exampleProjects = (service.exampleSlugs || [])
            .map(slug => projects.find(p => p.published !== false && (p.slug === slug || p.id === slug)))
            .filter(Boolean)

        return /* html */`
            <div class="portfolio-card spotlight-card js-spotlight-card">
                <div class="portfolio-card-top">
                    <div class="portfolio-card-title">${escapeHtml(service.title)}</div>
                    <span class="portfolio-status-tag ${service.tier === 'exploratory' ? 'is-exploratory' : 'is-client'}">${escapeHtml(service.tierLabel)}</span>
                </div>
                <div class="portfolio-card-desc">${escapeHtml(service.description)}</div>
                <div class="portfolio-tech-list">
                    ${(service.technologies || []).map(tech => `<span class="portfolio-tech-item">${escapeHtml(tech)}</span>`).join('')}
                </div>
                <div class="portfolio-actions" style="margin-top: 8px;">
                    ${exampleProjects.map(p => isReader
                        ? `<a href="/projects/${escapeHtml(p.slug || p.id)}" class="portfolio-chip-btn is-subtle js-open-case-study" data-slug="${escapeHtml(p.slug || p.id)}">Example: ${escapeHtml(p.title)}</a>`
                        : `<button type="button" class="portfolio-chip-btn is-subtle js-open-project" data-id="${escapeHtml(p.id)}" data-slug="${escapeHtml(p.slug || p.id)}">Example: ${escapeHtml(p.title)}</button>`
                    ).join('')}
                    ${isReader
                        ? `<button type="button" class="portfolio-chip-btn is-subtle js-scroll-section" data-tab="contact">Inquire</button>`
                        : `<button type="button" class="portfolio-chip-btn is-subtle js-open-menu" data-tab="contact">Inquire</button>`
                    }
                </div>
            </div>
        `
    }

    renderServices()
    {
        if(!this.servicesContainer)
            return

        const { services } = this.getState()
        const established = services.filter(service => service.tier === 'established')
        const exploratory = services.filter(service => service.tier === 'exploratory')

        this.servicesContainer.innerHTML = /* html */`
            <div class="title">Services (${services.length})</div>
            <p class="portfolio-section-note">
                Core client capabilities paired transparently with ongoing exploratory hardware and automation prototyping.
            </p>

            <div class="portfolio-subheading" style="margin-top: 0;">Established Services</div>
            <div class="portfolio-cards">${established.map(s => this.getServiceCardMarkup(s, { isReader: false })).join('')}</div>

            <div class="portfolio-subheading">Exploratory Technologies</div>
            <div class="portfolio-cards">${exploratory.map(s => this.getServiceCardMarkup(s, { isReader: false })).join('')}</div>

            <div class="portfolio-actions">
                <button type="button" class="portfolio-chip-btn js-open-menu" data-tab="contact">Discuss a Project</button>
                <button type="button" class="portfolio-chip-btn js-open-menu" data-tab="projects">See Real Projects</button>
            </div>
        `

        this.bindProjectDetailButtons(this.servicesContainer)
        this.bindCommonActions(this.servicesContainer)
        this.bindSpotlightCards(this.servicesContainer)
    }

    getContactBlockMarkup()
    {
        const { profile } = this.getState()
        const phoneHref = getPhoneHref(profile.phone)
        const githubUrl = sanitizeHref(profile.githubUrl)
        const linkedinUrl = sanitizeHref(profile.linkedinUrl)

        return /* html */`
            ${profile.availabilityStatus ? `
                <div class="portfolio-availability-card">
                    <div class="portfolio-availability-badge">${escapeHtml(profile.availabilityStatus)}</div>
                    ${profile.availabilityNote ? `<p class="portfolio-section-note" style="margin: 6px 0 0;">${escapeHtml(profile.availabilityNote)}</p>` : ''}
                </div>
            ` : ''}
            <div class="portfolio-facts-grid">
                <div class="portfolio-fact">
                    <span class="label">Email</span>
                    <span class="value"><a href="mailto:${escapeHtml(profile.email)}">${escapeHtml(profile.email)}</a></span>
                </div>
                ${phoneHref ? `
                    <div class="portfolio-fact">
                        <span class="label">Telephone</span>
                        <span class="value"><a href="${escapeHtml(phoneHref)}">${escapeHtml(profile.phone)}</a></span>
                    </div>
                ` : ''}
                ${githubUrl ? `
                    <div class="portfolio-fact">
                        <span class="label">GitHub</span>
                        <span class="value"><a href="${escapeHtml(githubUrl)}" target="_blank" rel="noreferrer">${escapeHtml(githubUrl.replace(/^https?:\/\/(www\.)?/, ''))}</a></span>
                    </div>
                ` : ''}
                ${linkedinUrl ? `
                    <div class="portfolio-fact">
                        <span class="label">LinkedIn</span>
                        <span class="value"><a href="${escapeHtml(linkedinUrl)}" target="_blank" rel="noreferrer">${escapeHtml(linkedinUrl.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''))}</a></span>
                    </div>
                ` : ''}
            </div>

            <div class="portfolio-actions">
                <a class="portfolio-chip-btn is-primary" href="mailto:${escapeHtml(profile.email)}">Send Email</a>
                ${phoneHref ? `<a class="portfolio-chip-btn" href="${escapeHtml(phoneHref)}">Call Telephone</a>` : ''}
                ${githubUrl ? `<a class="portfolio-chip-btn" href="${escapeHtml(githubUrl)}" target="_blank" rel="noreferrer">Open GitHub</a>` : ''}
                ${linkedinUrl ? `<a class="portfolio-chip-btn" href="${escapeHtml(linkedinUrl)}" target="_blank" rel="noreferrer">Open LinkedIn</a>` : ''}
                <button type="button" class="portfolio-chip-btn is-subtle js-copy-contact js-copy-email" data-copy="${escapeHtml(profile.email)}" data-label="Email">Copy Email</button>
                <button type="button" class="portfolio-chip-btn is-subtle js-copy-contact" data-copy="${escapeHtml(profile.phone)}" data-label="Phone">Copy Phone</button>
            </div>
            <div class="portfolio-copy-status js-copy-status" aria-live="polite"></div>

            <form class="portfolio-contact-form js-contact-form" novalidate>
                <div class="portfolio-subheading">Send a Direct Message</div>
                <div class="contact-form-grid">
                    <label class="contact-field">
                        <span>Your Name *</span>
                        <input type="text" name="senderName" required minlength="2" maxlength="120" placeholder="Jane Perera" />
                    </label>
                    <label class="contact-field">
                        <span>Your Email *</span>
                        <input type="email" name="senderEmail" required maxlength="255" placeholder="jane@example.com" />
                    </label>
                </div>
                <label class="contact-field">
                    <span>Subject *</span>
                    <input type="text" name="subject" required minlength="2" maxlength="180" placeholder="Project inquiry or collaboration" />
                </label>
                <label class="contact-field">
                    <span>Message *</span>
                    <textarea name="message" required minlength="10" maxlength="4000" rows="4" placeholder="Share your project scope, timeline, or question..."></textarea>
                </label>
                <input type="text" name="website" class="contact-honeypot" tabindex="-1" autocomplete="off" aria-hidden="true" />
                <div class="portfolio-actions">
                    <button type="submit" class="portfolio-chip-btn is-primary js-contact-submit">Send Message</button>
                </div>
                <div class="portfolio-form-feedback js-contact-feedback" aria-live="polite"></div>
            </form>
        `
    }

    bindContactForm(root)
    {
        const form = root.querySelector('.js-contact-form')
        if(!form)
            return

        for(const field of form.querySelectorAll('input, textarea'))
        {
            field.addEventListener('keydown', (event) =>
            {
                if(event.key !== 'Escape')
                    event.stopPropagation()
            })
        }

        const feedbackEl = form.querySelector('.js-contact-feedback')
        const submitBtn = form.querySelector('.js-contact-submit')

        form.addEventListener('submit', async (event) =>
        {
            event.preventDefault()
            const formData = new FormData(form)
            const payload = {
                senderName: String(formData.get('senderName') || '').trim(),
                senderEmail: String(formData.get('senderEmail') || '').trim(),
                subject: String(formData.get('subject') || '').trim(),
                message: String(formData.get('message') || '').trim(),
                website: String(formData.get('website') || '')
            }

            if(payload.senderName.length < 2)
            {
                feedbackEl.textContent = 'Please enter your name (at least 2 characters).'
                feedbackEl.className = 'portfolio-form-feedback is-error js-contact-feedback'
                return
            }
            if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.senderEmail))
            {
                feedbackEl.textContent = 'Please enter a valid email address.'
                feedbackEl.className = 'portfolio-form-feedback is-error js-contact-feedback'
                return
            }
            if(payload.subject.length < 2)
            {
                feedbackEl.textContent = 'Please add a short subject.'
                feedbackEl.className = 'portfolio-form-feedback is-error js-contact-feedback'
                return
            }
            if(payload.message.length < 10)
            {
                feedbackEl.textContent = 'Please enter a message of at least 10 characters.'
                feedbackEl.className = 'portfolio-form-feedback is-error js-contact-feedback'
                return
            }

            if(submitBtn)
            {
                submitBtn.disabled = true
                submitBtn.textContent = 'Sending...'
            }
            feedbackEl.textContent = ''

            try
            {
                const res = await fetch('/api/contact', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                })
                const body = await res.json().catch(() => ({}))
                if(!res.ok)
                    throw new Error(body.error || 'Unable to send message.')

                form.reset()
                feedbackEl.textContent = 'Message sent! Thank you for reaching out — Sanjaya will reply shortly.'
                feedbackEl.className = 'portfolio-form-feedback is-success js-contact-feedback'
            }
            catch (err)
            {
                feedbackEl.textContent = err.message || 'Unable to send message right now.'
                feedbackEl.className = 'portfolio-form-feedback is-error js-contact-feedback'
            }
            finally
            {
                if(submitBtn)
                {
                    submitBtn.disabled = false
                    submitBtn.textContent = 'Send Message'
                }
            }
        })
    }

    renderContact()
    {
        if(!this.contactContainer)
            return

        const { profile } = this.getState()
        this.contactContainer.innerHTML = /* html */`
            <div class="title">Contact ${escapeHtml(profile.displayName)}</div>
            <p class="portfolio-section-note">
                ${escapeHtml(profile.title)} &middot; ${escapeHtml(profile.location)} &middot; Languages: ${escapeHtml((profile.languages || []).join(' & '))}.
            </p>
            ${this.getContactBlockMarkup()}
            ${this.isWebGLAvailable ? `
                <div class="portfolio-actions">
                    <button type="button" class="portfolio-chip-btn js-teleport" data-respawn="social">Drive to 3D Social Hub</button>
                </div>
            ` : ''}
        `

        this.bindCopyButtons(this.contactContainer)
        this.bindContactForm(this.contactContainer)
        this.bindCommonActions(this.contactContainer)
    }

    renderQuickGuideInto(container, { isReader = false } = {})
    {
        if(!container)
            return

        const q = this.guideSearchQuery.trim().toLowerCase()
        const filteredGuide = q
            ? quickGuideData.filter(item =>
                item.question.toLowerCase().includes(q) || item.answer.toLowerCase().includes(q)
            )
            : quickGuideData

        const itemsHtml = filteredGuide
            .map(item =>
            {
                const isOpen = this.openGuideIds.has(item.id)
                const actionsHtml = (item.actions || [])
                    .map(action => /* html */`
                        <button
                            type="button"
                            class="portfolio-chip-btn is-subtle js-guide-action"
                            data-action-type="${escapeHtml(action.type)}"
                            data-target="${escapeHtml(action.target || '')}"
                            data-filter="${escapeHtml(action.filter || '')}"
                            data-query="${escapeHtml(action.query || '')}"
                            data-category="${escapeHtml(action.category || '')}"
                        >${escapeHtml(action.label)}</button>
                    `)
                    .join('')

                return /* html */`
                    <div class="portfolio-faq-item ${isOpen ? 'is-open' : ''}" data-guide-id="${escapeHtml(item.id)}">
                        <button type="button" class="faq-question js-guide-toggle" aria-expanded="${String(isOpen)}">
                            <span>${item.number}. ${escapeHtml(item.question)}</span>
                            <span aria-hidden="true">${isOpen ? '−' : '+'}</span>
                        </button>
                        <div class="faq-answer">
                            <p>${escapeHtml(item.answer)}</p>
                            ${actionsHtml ? `<div class="portfolio-actions">${actionsHtml}</div>` : ''}
                        </div>
                    </div>
                `
            })
            .join('')

        const headingTag = isReader
            ? `<h2 id="reader-guide-heading">Portfolio Quick Guide (10 Fixed Answers)</h2>`
            : `<div class="title">Portfolio Quick Guide</div>`

        container.innerHTML = /* html */`
            ${headingTag}
            <p class="portfolio-section-note">
                Deterministic 10-question reference built exclusively from verified portfolio data — instant navigation to every section.
            </p>
            <div class="portfolio-search-row">
                <input
                    type="search"
                    class="portfolio-search-input js-guide-search"
                    placeholder="Filter 10 Quick Guide questions..."
                    aria-label="Filter Quick Guide questions"
                    value="${escapeHtml(this.guideSearchQuery)}"
                />
                <button type="button" class="portfolio-chip-btn is-subtle js-guide-expand-all">${this.openGuideIds.size === quickGuideData.length ? 'Collapse All' : 'Expand All'}</button>
            </div>
            <div class="js-guide-list">${itemsHtml || '<div class="portfolio-card">No Quick Guide topic matched your filter.</div>'}</div>
        `

        const guideInput = container.querySelector('.js-guide-search')
        if(guideInput)
        {
            guideInput.addEventListener('keydown', (event) =>
            {
                if(event.key !== 'Escape')
                    event.stopPropagation()
            })
            guideInput.addEventListener('input', () =>
            {
                this.guideSearchQuery = guideInput.value
                this.renderGuideAllViews()
                const nextInput = container.querySelector('.js-guide-search')
                if(nextInput)
                {
                    nextInput.focus()
                    nextInput.setSelectionRange(nextInput.value.length, nextInput.value.length)
                }
            })
        }

        const expandAllBtn = container.querySelector('.js-guide-expand-all')
        if(expandAllBtn)
        {
            expandAllBtn.addEventListener('click', () =>
            {
                if(this.openGuideIds.size === quickGuideData.length)
                    this.openGuideIds.clear()
                else
                    quickGuideData.forEach(item => this.openGuideIds.add(item.id))
                this.renderGuideAllViews()
            })
        }

        this.bindGuideHandlers(container)
    }

    renderQuickGuide()
    {
        this.renderQuickGuideInto(this.guideContainer, { isReader: false })
    }

    bindGuideHandlers(root)
    {
        for(const toggle of root.querySelectorAll('.js-guide-toggle'))
        {
            toggle.addEventListener('click', () =>
            {
                const item = toggle.closest('.portfolio-faq-item')
                const id = item?.dataset.guideId
                const isOpen = item.classList.toggle('is-open')
                toggle.setAttribute('aria-expanded', String(isOpen))
                if(id)
                {
                    if(isOpen)
                        this.openGuideIds.add(id)
                    else
                        this.openGuideIds.delete(id)
                }
                const iconSpan = toggle.querySelector('span:last-child')
                if(iconSpan)
                    iconSpan.textContent = isOpen ? '−' : '+'
            })
        }

        for(const btn of root.querySelectorAll('.js-guide-action'))
        {
            btn.addEventListener('click', () =>
            {
                const type = btn.dataset.actionType
                const target = btn.dataset.target
                if(type === 'menu' && target)
                {
                    this.navigateToSection(target, { category: btn.dataset.category || undefined })
                }
                else if(type === 'projects')
                {
                    this.navigateToSection('projects', {
                        filter: btn.dataset.filter || 'all',
                        query: btn.dataset.query || ''
                    })
                }
                else if(type === 'modal' && target)
                {
                    this.game?.modals?.open(target)
                }
                else if(type === 'teleport' && target && this.isWebGLAvailable)
                {
                    if(this.isReaderMode)
                        this.toggleReaderMode(false)
                    this.game?.menu?.close()
                    this.game?.player?.respawn(target, () =>
                    {
                        if(this.game?.view)
                            this.game.view.focusPoint.isTracking = true
                    })
                }
            })
        }
    }

    bindCopyButtons(root)
    {
        const statusEl = root.querySelector('.js-copy-status')
        for(const btn of root.querySelectorAll('.js-copy-contact'))
        {
            btn.addEventListener('click', async () =>
            {
                const text = btn.dataset.copy || ''
                const label = btn.dataset.label || 'Contact'
                let copied = false

                if(navigator.clipboard?.writeText)
                {
                    try
                    {
                        await navigator.clipboard.writeText(text)
                        copied = true
                    }
                    catch
                    {
                        copied = false
                    }
                }

                if(!copied)
                {
                    try
                    {
                        const ta = document.createElement('textarea')
                        ta.value = text
                        ta.style.position = 'fixed'
                        ta.style.opacity = '0'
                        document.body.appendChild(ta)
                        ta.select()
                        copied = document.execCommand('copy')
                        ta.remove()
                    }
                    catch
                    {
                        copied = false
                    }
                }

                if(statusEl)
                    statusEl.textContent = copied
                        ? `${label} copied to clipboard: ${text}`
                        : `${label}: ${text}`
            })
        }
    }

    renderContactModal()
    {
        if(!this.contactModalContainer)
            return

        const { profile } = this.getState()
        this.contactModalContainer.innerHTML = /* html */`
            <div class="title" style="padding-right: 48px;">Contact ${escapeHtml(profile.displayName)}</div>
            <p class="portfolio-section-note">${escapeHtml(profile.educationLabel)} &middot; ${escapeHtml(profile.location)}</p>
            ${this.getContactBlockMarkup()}
        `

        this.bindCopyButtons(this.contactModalContainer)
        this.bindContactForm(this.contactModalContainer)
    }

    openProjectDetail(projectOrId)
    {
        const { projects } = this.getState()
        const project = typeof projectOrId === 'string'
            ? projects.find(item => String(item.id) === projectOrId || item.slug === projectOrId || item.title === projectOrId)
            : projectOrId

        if(!project || !this.projectModalContainer)
            return

        if(project.featured)
            this.recordDiscovery('featuredProject', project.slug || project.id)

        const publishedProjects = projects.filter(p => p.published !== false)
        const pool = publishedProjects.length ? publishedProjects : projects
        const currentIndex = pool.findIndex(item => item.slug === project.slug || item.id === project.id)
        const safeIdx = currentIndex >= 0 ? currentIndex : 0
        const prevProject = pool[(safeIdx - 1 + pool.length) % pool.length]
        const nextProject = pool[(safeIdx + 1) % pool.length]
        const gallery = resolveProjectImages(project)
        const previewImage = project.coverImageUrl || gallery[0]?.url || null
        const liveUrl = sanitizeHref(project.liveUrl)
        const repoUrl = sanitizeHref(project.repoUrl)
        const docsUrl = sanitizeHref(project.docsUrl)
        const slug = escapeHtml(project.slug || project.id)
        const num = escapeHtml(formatProjectNumber(project, safeIdx))
        const metaParts = [ num, project.category, project.year || project.projectDate, project.teamType, `Role: ${project.role}` ].filter(Boolean)

        this.projectModalContainer.innerHTML = /* html */`
            <div class="portfolio-card-top" style="padding-right: 48px;">
                <div>
                    <div class="portfolio-card-meta-row" style="margin-bottom: 4px;">
                        <span class="portfolio-category-label">${escapeHtml(metaParts.join(' · '))}</span>
                    </div>
                    <div class="title" style="margin-bottom: 4px;">${escapeHtml(project.title)}</div>
                </div>
                <span class="portfolio-status-tag ${getStatusClass(project.statusType)}">${escapeHtml(project.status)}</span>
            </div>

            ${this.getSafeMediaMarkup(previewImage, project.coverImageAlt || project.title, 'project-detail-preview', `${project.title} preview`, num)}

            <p class="text">${escapeHtml(project.overview)}</p>

            <div class="portfolio-tech-list">
                ${(project.technologies || []).map(tech => `<span class="portfolio-tech-item">${escapeHtml(tech)}</span>`).join('')}
            </div>

            <div class="project-detail-columns">
                <div>
                    <div class="portfolio-subheading" style="margin-top: 0;">Key / Implemented Features</div>
                    <ul>
                        ${(project.implementedFeatures || []).map(f => `<li>${escapeHtml(f)}</li>`).join('')}
                    </ul>
                </div>
                <div>
                    <div class="portfolio-subheading" style="margin-top: 0;">Planned Features</div>
                    <ul>
                        ${(project.plannedFeatures || []).map(f => `<li>${escapeHtml(f)}</li>`).join('')}
                    </ul>
                </div>
            </div>

            <div class="portfolio-subheading">Implementation Details</div>
            <p class="text text-small text-faded">${escapeHtml(project.implementationDetails)}</p>

            <div class="portfolio-actions project-modal-nav">
                <button type="button" class="portfolio-chip-btn is-subtle js-prev-project js-modal-prev" data-id="${escapeHtml(prevProject.id)}">&larr; Prev: ${escapeHtml(prevProject.title)}</button>
                <button type="button" class="portfolio-chip-btn is-subtle js-next-project js-modal-next" data-id="${escapeHtml(nextProject.id)}">Next: ${escapeHtml(nextProject.title)} &rarr;</button>
            </div>

            <div class="portfolio-actions">
                <a href="/projects/${slug}" class="portfolio-chip-btn is-primary js-open-case-study" data-slug="${slug}">Open Full Case Study</a>
                ${liveUrl ? `<a class="portfolio-chip-btn" href="${escapeHtml(liveUrl)}" target="_blank" rel="noreferrer">Live Demo</a>` : ''}
                ${repoUrl ? `<a class="portfolio-chip-btn" href="${escapeHtml(repoUrl)}" target="_blank" rel="noreferrer">GitHub</a>` : ''}
                ${docsUrl ? `<a class="portfolio-chip-btn" href="${escapeHtml(docsUrl)}" target="_blank" rel="noreferrer">Documentation</a>` : ''}
                <button type="button" class="portfolio-chip-btn js-open-projects-menu">Browse All ${pool.length} Projects</button>
                <button type="button" class="portfolio-chip-btn js-open-contact-modal">Inquire About Similar Work</button>
            </div>
        `

        const prevBtn = this.projectModalContainer.querySelector('.js-prev-project')
        const nextBtn = this.projectModalContainer.querySelector('.js-next-project')
        if(prevBtn)
            prevBtn.addEventListener('click', () => this.openProjectDetail(prevProject))
        if(nextBtn)
            nextBtn.addEventListener('click', () => this.openProjectDetail(nextProject))

        this.bindProjectDetailButtons(this.projectModalContainer)
        this.bindImageFallbacks(this.projectModalContainer)

        const browseBtn = this.projectModalContainer.querySelector('.js-open-projects-menu')
        if(browseBtn)
        {
            browseBtn.addEventListener('click', () =>
            {
                this.game?.modals?.close()
                this.navigateToSection('projects')
            })
        }

        const contactBtn = this.projectModalContainer.querySelector('.js-open-contact-modal')
        if(contactBtn)
        {
            contactBtn.addEventListener('click', () =>
            {
                this.game?.modals?.open('contact')
            })
        }

        this.game?.modals?.open('project-detail')
    }

    disconnectScrollObserver()
    {
        if(this.sectionObserver)
        {
            this.sectionObserver.disconnect()
            this.sectionObserver = null
        }
        if(this.tocObserver)
        {
            this.tocObserver.disconnect()
            this.tocObserver = null
        }
        if(this.statObserver)
        {
            this.statObserver.disconnect()
            this.statObserver = null
        }
    }

    setupReaderScrollObserver()
    {
        if(this.sectionObserver)
            this.sectionObserver.disconnect()
        if(!this.readerContainer || (!this.isReaderMode && this.isWebGLAvailable))
            return
        if(typeof IntersectionObserver === 'undefined')
            return

        const sections = this.readerContainer.querySelectorAll('.reader-section[id^="reader-"]')
        if(!sections.length)
            return

        this.sectionObserver = new IntersectionObserver((entries) =>
        {
            let topVisible = null
            for(const entry of entries)
            {
                if(entry.isIntersecting && (!topVisible || entry.intersectionRatio > topVisible.intersectionRatio))
                    topVisible = entry
            }

            if(topVisible)
            {
                const sectionId = topVisible.target.id.replace(/^reader-/, '')
                if(ALL_READER_SECTIONS.includes(sectionId))
                {
                    this.updateClassicNavActive(sectionId)
                    if(PORTFOLIO_SECTIONS.includes(sectionId))
                        this.recordDiscovery('section', sectionId)
                }
            }
        }, {
            root: this.readerContainer,
            threshold: [ 0.25, 0.55 ]
        })

        sections.forEach(section => this.sectionObserver.observe(section))
    }

    setupCaseStudyTocObserver()
    {
        if(this.tocObserver)
            this.tocObserver.disconnect()
        if(!this.readerContainer || typeof IntersectionObserver === 'undefined')
            return

        const sections = this.readerContainer.querySelectorAll('[data-toc-section]')
        const links = this.readerContainer.querySelectorAll('.js-toc-link')
        if(!sections.length || !links.length)
            return

        this.tocObserver = new IntersectionObserver((entries) =>
        {
            let visible = null
            for(const entry of entries)
            {
                if(entry.isIntersecting && (!visible || entry.intersectionRatio > visible.intersectionRatio))
                    visible = entry
            }
            if(visible)
            {
                const id = visible.target.id
                for(const link of links)
                    link.classList.toggle('is-active', link.getAttribute('href') === `#${id}`)
            }
        }, {
            root: this.readerContainer,
            threshold: [ 0.2, 0.5 ]
        })

        sections.forEach(section => this.tocObserver.observe(section))
    }

    renderFooterMarkup()
    {
        const { profile } = this.getState()
        const year = new Date().getFullYear()
        const hasCreds = this.hasAchievementsOrCertifications()
        return /* html */`
            <footer class="reader-footer">
                <div class="reader-footer-grid">
                    <div>
                        <div class="reader-footer-brand">${escapeHtml(profile.displayName)}</div>
                        <p class="portfolio-section-note" style="margin-bottom: 4px;">
                            ${escapeHtml(profile.title)} &middot; ${escapeHtml(profile.location)}
                        </p>
                        <p class="portfolio-section-note" style="margin-bottom: 0;">
                            &copy; ${year} ${escapeHtml(profile.fullName)}. All rights reserved.
                        </p>
                    </div>
                    <div class="reader-footer-links">
                        <a href="/about" class="js-footer-route" data-route="/about">About</a>
                        <a href="/projects" class="js-footer-route" data-route="/projects">Projects</a>
                        <a href="/skills" class="js-footer-route" data-route="/skills">Skills</a>
                        <a href="/experience" class="js-footer-route" data-route="/experience">Experience</a>
                        <a href="/services" class="js-footer-route" data-route="/services">Services</a>
                        <a href="/resume" class="js-footer-route" data-route="/resume">Resume / CV</a>
                        ${hasCreds ? `<a href="/achievements" class="js-footer-route" data-route="/achievements">Achievements</a>` : ''}
                        <a href="/guide" class="js-footer-route" data-route="/guide">Quick Guide</a>
                        <a href="/contact" class="js-footer-route" data-route="/contact">Contact</a>
                        <a href="/admin" class="js-footer-route" data-route="/admin">Admin CMS</a>
                    </div>
                </div>
                <p class="reader-footer-attribution">
                    3D world engine adapted under the <a href="https://choosealicense.com/licenses/mit/" target="_blank" rel="noreferrer">MIT License</a> from <a href="https://github.com/brunosimon/folio-2025" target="_blank" rel="noreferrer">Bruno Simon's Folio 2025</a>. Music by <a href="https://linktr.ee/Kounine" target="_blank" rel="noreferrer">Kounine</a> (CC0 1.0).
                </p>
            </footer>
        `
    }

    openLightboxGallery(galleryItems = [], startIndex = 0, returnFocusEl = null)
    {
        const items = Array.isArray(galleryItems) ? galleryItems.filter(item => item && sanitizeHref(item.url)) : []
        if(!items.length)
            return

        this.lightboxReturnFocus = returnFocusEl || document.activeElement
        const clamped = Math.max(0, Math.min(Number(startIndex) || 0, items.length - 1))
        this.lightboxGallery = items
        this.lightboxIndex = clamped
        this.lightboxImage = items[clamped]
        this.lightboxZoomed = false
        this.syncLightboxDom()
    }

    closeLightbox()
    {
        this.lightboxGallery = []
        this.lightboxIndex = -1
        this.lightboxImage = null
        this.lightboxZoomed = false
        if(this.lightboxKeyHandler)
        {
            document.removeEventListener('keydown', this.lightboxKeyHandler)
            this.lightboxKeyHandler = null
        }
        this.syncLightboxDom()
        this.lightboxReturnFocus?.focus?.()
        this.lightboxReturnFocus = null
    }

    stepLightbox(delta)
    {
        if(!this.lightboxGallery.length)
            return
        const len = this.lightboxGallery.length
        this.lightboxIndex = (this.lightboxIndex + delta + len) % len
        this.lightboxImage = this.lightboxGallery[this.lightboxIndex]
        this.lightboxZoomed = false
        this.syncLightboxDom()
    }

    syncLightboxDom()
    {
        const host = this.readerContainer?.querySelector('.js-lightbox-host')
        if(host)
        {
            host.innerHTML = this.renderLightboxMarkup()
            this.bindLightboxHandlers()
        }
        else
        {
            this.renderAccessibleReader()
        }
    }

    renderLightboxMarkup()
    {
        if(!this.lightboxImage)
            return ''

        const total = this.lightboxGallery.length || 1
        const current = Math.max(0, this.lightboxIndex) + 1
        const showNav = total > 1
        const slug = this.lightboxImage.projectSlug

        return /* html */`
            <div class="case-study-lightbox js-lightbox-backdrop" role="dialog" aria-modal="true" aria-label="Image preview">
                <div class="case-study-lightbox-inner ${this.lightboxZoomed ? 'is-zoomed' : ''}">
                    <div class="lightbox-toolbar">
                        <span class="lightbox-counter">${current} / ${total}</span>
                        <div class="lightbox-controls">
                            ${showNav ? `<button type="button" class="portfolio-chip-btn is-subtle js-lightbox-prev" aria-label="Previous image">&larr; Prev</button>` : ''}
                            ${showNav ? `<button type="button" class="portfolio-chip-btn is-subtle js-lightbox-next" aria-label="Next image">Next &rarr;</button>` : ''}
                            <button type="button" class="portfolio-chip-btn is-subtle js-lightbox-zoom" aria-pressed="${String(this.lightboxZoomed)}">${this.lightboxZoomed ? '1× Fit' : '2× Zoom'}</button>
                            ${slug ? `<a href="/projects/${escapeHtml(slug)}" class="portfolio-chip-btn is-subtle js-open-case-study" data-slug="${escapeHtml(slug)}">Case Study</a>` : ''}
                            <button type="button" class="portfolio-chip-btn js-close-lightbox">Close &times;</button>
                        </div>
                    </div>
                    <div class="lightbox-stage js-lightbox-stage">
                        <img src="${escapeHtml(this.lightboxImage.url)}" alt="${escapeHtml(this.lightboxImage.alt)}" class="${this.lightboxZoomed ? 'is-zoomed' : ''}" />
                    </div>
                    ${this.lightboxImage.caption ? `<p class="text text-small lightbox-caption">${escapeHtml(this.lightboxImage.caption)}</p>` : ''}
                </div>
            </div>
        `
    }

    renderGroupedStackMarkup(project)
    {
        const grouped = project.groupedStack && typeof project.groupedStack === 'object' ? project.groupedStack : {}
        const entries = Object.entries(grouped).filter(([, arr]) => Array.isArray(arr) && arr.length)
        if(entries.length)
        {
            return /* html */`
                <div class="case-study-stack-groups">
                    ${entries.map(([groupName, items]) => /* html */`
                        <div class="case-study-stack-group">
                            <span class="stack-group-label">${escapeHtml(groupName)}</span>
                            <div class="portfolio-tech-list" style="margin-bottom: 0;">
                                ${items.map(t => `<span class="portfolio-tech-item">${escapeHtml(t)}</span>`).join('')}
                            </div>
                        </div>
                    `).join('')}
                </div>
            `
        }

        if(!(project.technologies || []).length)
            return ''

        return /* html */`
            <div class="portfolio-tech-list">
                ${(project.technologies || []).map(t => `<span class="portfolio-tech-item">${escapeHtml(t)}</span>`).join('')}
            </div>
        `
    }

    renderCaseStudyView()
    {
        const project = this.activeCaseStudy
        if(this.caseStudyLoading && !project)
        {
            return /* html */`
                <div class="portfolio-reader-inner reader-view-enter">
                    <section class="reader-section">
                        <h1>Loading case study...</h1>
                    </section>
                </div>
            `
        }

        if(!project)
            return this.renderNotFoundView()

        const { projects } = this.getState()
        const publishedPool = projects.filter(p => p.published !== false)
        const currentPoolIdx = publishedPool.findIndex(p => p.slug === project.slug || p.id === project.id)
        const prevCaseStudy = currentPoolIdx > 0 ? publishedPool[currentPoolIdx - 1] : null
        const nextCaseStudy = currentPoolIdx >= 0 && currentPoolIdx < publishedPool.length - 1 ? publishedPool[currentPoolIdx + 1] : null

        const gallery = resolveProjectImages(project)
        const heroImg = gallery[0] || null
        const heroUrl = project.coverImageUrl || heroImg?.url || null
        const liveUrl = sanitizeHref(project.liveUrl)
        const repoUrl = sanitizeHref(project.repoUrl)
        const docsUrl = sanitizeHref(project.docsUrl || project.documentationUrl)
        const pdfUrl = sanitizeHref(project.caseStudyPdfUrl)
        const videoMedia = resolveVideoEmbed(project.videoUrl)

        const objectives = Array.isArray(project.objectives) ? project.objectives : []
        const implemented = Array.isArray(project.implementedFeatures) ? project.implementedFeatures : []
        const planned = Array.isArray(project.plannedFeatures) ? project.plannedFeatures : []
        const challengePairs = Array.isArray(project.challengePairs) ? project.challengePairs : []
        const processSteps = Array.isArray(project.processSteps) ? project.processSteps : []
        const futureImprovements = Array.isArray(project.futureImprovements)
            ? project.futureImprovements
            : (project.futureImprovements ? [ project.futureImprovements ] : [])
        const lessonsLearned = Array.isArray(project.lessonsLearned)
            ? project.lessonsLearned
            : (project.lessonsLearned ? [ project.lessonsLearned ] : [])
        const projectNum = formatProjectNumber(project)
        const yearOrDate = project.year || project.projectDate || 'Verified Build'
        const teamLabel = project.teamType || 'Project Build'
        const statement = project.shortDescription || project.shortSummary || project.overview

        const tocSections = [
            { id: 'cs-overview', label: 'Overview' },
            ...(project.problemSolved || project.problem || project.whyCreated ? [{ id: 'cs-problem', label: 'Problem & Why' }] : []),
            ...(objectives.length ? [{ id: 'cs-objectives', label: 'Objectives' }] : []),
            { id: 'cs-architecture', label: 'Architecture & Stack' },
            ...(processSteps.length ? [{ id: 'cs-process', label: 'Development Process' }] : []),
            ...(challengePairs.length || project.challenges || project.solutions ? [{ id: 'cs-challenges', label: 'Challenges & Solutions' }] : []),
            { id: 'cs-features', label: 'Features & Build' },
            ...(project.results || lessonsLearned.length || futureImprovements.length ? [{ id: 'cs-outcomes', label: 'Outcomes & Lessons' }] : []),
            ...(videoMedia ? [{ id: 'cs-video', label: 'Video Preview' }] : []),
            ...(gallery.length ? [{ id: 'cs-gallery', label: 'Visual Gallery' }] : []),
            ...(this.relatedCaseStudies.length ? [{ id: 'cs-related', label: 'Related Projects' }] : [])
        ]

        return /* html */`
            <div class="reader-progress-bar" aria-hidden="true"><div class="reader-progress-fill js-reader-progress-fill"></div></div>
            <div class="portfolio-reader-inner case-study-page reader-view-enter">
                ${(this.caseStudyIsPreview || project.published === false) ? `
                    <div class="portfolio-draft-preview-banner" role="status">
                        <div>
                            <strong>ADMIN DRAFT PREVIEW</strong> — This unpublished project is hidden from public visitors and the 3D world.
                        </div>
                        <a href="/admin" class="portfolio-chip-btn is-subtle js-footer-route" data-route="/admin">Return to Admin CMS</a>
                    </div>
                ` : ''}
                <div class="case-study-topbar">
                    <a href="/projects" class="portfolio-chip-btn js-back-projects">&larr; Back to Projects</a>
                    <div class="case-study-topbar-actions">
                        <button type="button" class="portfolio-chip-btn is-subtle js-copy-case-link">Copy Link</button>
                        ${this.isWebGLAvailable ? `<button type="button" class="portfolio-chip-btn is-subtle js-exit-reader">Enter 3D Driving World</button>` : ''}
                    </div>
                </div>
                <div class="portfolio-copy-status js-copy-link-status" aria-live="polite"></div>

                <div class="case-study-shell">
                    <aside class="case-study-toc" aria-label="Case study table of contents">
                        <div class="toc-title">On this page</div>
                        <nav class="toc-links">
                            ${tocSections.map((sec, idx) => `<a href="#${sec.id}" class="toc-link js-toc-link ${idx === 0 ? 'is-active' : ''}">${escapeHtml(sec.label)}</a>`).join('')}
                        </nav>
                    </aside>

                    <div class="case-study-main">
                        <article id="cs-overview" data-toc-section class="reader-section case-study-hero">
                            <div class="portfolio-card-top">
                                <div>
                                    <div class="portfolio-card-meta-row" style="margin-bottom: 6px;">
                                        <span class="portfolio-project-number">${escapeHtml(projectNum)}</span>
                                        <span class="portfolio-meta-sep" aria-hidden="true">/</span>
                                        <span class="portfolio-category-label">${escapeHtml(project.category)}</span>
                                        <span class="portfolio-meta-sep" aria-hidden="true">&middot;</span>
                                        <span class="portfolio-category-label">${escapeHtml(yearOrDate)}</span>
                                        <span class="portfolio-meta-sep" aria-hidden="true">&middot;</span>
                                        <span class="portfolio-team-badge">${escapeHtml(teamLabel)}</span>
                                    </div>
                                    <h1 class="portfolio-displayname case-study-title">${escapeHtml(project.title)}</h1>
                                    <p class="case-study-statement">${escapeHtml(statement)}</p>
                                </div>
                                <span class="portfolio-status-tag ${getStatusClass(project.statusType)}">${escapeHtml(project.status)}</span>
                            </div>

                            <div class="case-study-meta-grid">
                                <div class="portfolio-fact">
                                    <span class="label">My Role</span>
                                    <span class="value">${escapeHtml(project.role)}</span>
                                </div>
                                <div class="portfolio-fact">
                                    <span class="label">Contribution</span>
                                    <span class="value">${escapeHtml(teamLabel)}</span>
                                </div>
                                <div class="portfolio-fact">
                                    <span class="label">Year / Stage</span>
                                    <span class="value">${escapeHtml(yearOrDate)}</span>
                                </div>
                                <div class="portfolio-fact">
                                    <span class="label">Status</span>
                                    <span class="value">${escapeHtml(project.status)}</span>
                                </div>
                            </div>

                            ${this.getSafeMediaMarkup(heroUrl, heroImg?.alt || project.coverImageAlt || project.title, 'case-study-hero-media', `${project.title}`, projectNum)}

                            <div class="case-study-callout">
                                <span class="callout-label">Executive Overview</span>
                                <p>${escapeHtml(project.overview)}</p>
                            </div>

                            <div class="portfolio-actions">
                                ${liveUrl ? `<a class="portfolio-chip-btn is-primary" href="${escapeHtml(liveUrl)}" target="_blank" rel="noreferrer">Live Demo</a>` : ''}
                                ${repoUrl
                                    ? `<a class="portfolio-chip-btn" href="${escapeHtml(repoUrl)}" target="_blank" rel="noreferrer">GitHub Repository</a>`
                                    : `<span class="portfolio-chip-btn is-disabled-badge" title="Source repository is private or unpublished">Private Repository</span>`
                                }
                                ${docsUrl ? `<a class="portfolio-chip-btn" href="${escapeHtml(docsUrl)}" target="_blank" rel="noreferrer">Documentation</a>` : ''}
                                ${pdfUrl ? `<a class="portfolio-chip-btn" href="${escapeHtml(pdfUrl)}" target="_blank" rel="noreferrer" download>Case Study PDF</a>` : ''}
                                <a href="/contact" class="portfolio-chip-btn js-footer-route" data-route="/contact">Discuss Similar Work</a>
                            </div>
                        </article>

                        ${(project.problemSolved || project.problem || project.whyCreated) ? `
                            <section id="cs-problem" data-toc-section class="reader-section">
                                <h2>The Problem &amp; Why It Was Created</h2>
                                ${(project.problemSolved || project.problem) ? `
                                    <div class="portfolio-subheading" style="margin-top: 0;">Problem Being Solved</div>
                                    <p class="text">${escapeHtml(project.problemSolved || project.problem)}</p>
                                ` : ''}
                                ${project.whyCreated ? `
                                    <div class="portfolio-subheading">Why This Project Was Built</div>
                                    <p class="text" style="margin-bottom: 0;">${escapeHtml(project.whyCreated)}</p>
                                ` : ''}
                            </section>
                        ` : ''}

                        ${objectives.length ? `
                            <section id="cs-objectives" data-toc-section class="reader-section">
                                <h2>Main Objectives &amp; Contributions</h2>
                                <ul class="case-study-list">${objectives.map(o => `<li>${escapeHtml(o)}</li>`).join('')}</ul>
                                ${(project.contribution || project.contributions) ? `
                                    <div class="portfolio-subheading">My Contributions</div>
                                    <p class="text" style="margin-bottom: 0;">${escapeHtml(project.contribution || project.contributions)}</p>
                                ` : ''}
                            </section>
                        ` : ''}

                        <section id="cs-architecture" data-toc-section class="reader-section">
                            <h2>Architecture &amp; Technical Stack</h2>
                            ${!objectives.length && (project.contribution || project.contributions) ? `
                                <div class="portfolio-subheading" style="margin-top: 0;">My Contributions</div>
                                <p class="text">${escapeHtml(project.contribution || project.contributions)}</p>
                            ` : ''}
                            ${project.architecture ? `
                                <div class="portfolio-subheading" style="margin-top: 0;">System Architecture &amp; Technical Approach</div>
                                <p class="text">${escapeHtml(project.architecture)}</p>
                            ` : ''}
                            <div class="portfolio-subheading">Technology Stack</div>
                            ${this.renderGroupedStackMarkup(project)}
                        </section>

                        ${processSteps.length ? `
                            <section id="cs-process" data-toc-section class="reader-section">
                                <h2>Development Process</h2>
                                <ol class="case-study-process-grid">
                                    ${processSteps.map((step, idx) => /* html */`
                                        <li class="process-step-card">
                                            <span class="portfolio-project-number">${String(idx + 1).padStart(2, '0')}</span>
                                            <p>${escapeHtml(step)}</p>
                                        </li>
                                    `).join('')}
                                </ol>
                            </section>
                        ` : ''}

                        ${(challengePairs.length || project.challenges || project.solutions) ? `
                            <section id="cs-challenges" data-toc-section class="reader-section">
                                <h2>Engineering Challenges &amp; Solutions</h2>
                                ${challengePairs.length ? `
                                    <div class="challenge-pairs-grid">
                                        ${challengePairs.map((pair, idx) => /* html */`
                                            <div class="challenge-pair-card">
                                                <div class="pair-col">
                                                    <span class="portfolio-category-label">Challenge ${String(idx + 1).padStart(2, '0')}</span>
                                                    <p>${escapeHtml(pair.challenge)}</p>
                                                </div>
                                                <div class="pair-col is-solution">
                                                    <span class="portfolio-category-label">Engineering Solution</span>
                                                    <p>${escapeHtml(pair.solution)}</p>
                                                </div>
                                            </div>
                                        `).join('')}
                                    </div>
                                ` : ''}
                                ${(!challengePairs.length && project.challenges) ? `
                                    <div class="portfolio-subheading" style="margin-top: 0;">Challenges</div>
                                    <p class="text">${escapeHtml(project.challenges)}</p>
                                ` : ''}
                                ${(!challengePairs.length && project.solutions) ? `
                                    <div class="portfolio-subheading">Solutions</div>
                                    <p class="text" style="margin-bottom: 0;">${escapeHtml(project.solutions)}</p>
                                ` : ''}
                            </section>
                        ` : ''}

                        <section id="cs-features" data-toc-section class="reader-section">
                            <h2>Features &amp; Implementation Details</h2>
                            <div class="project-detail-columns">
                                <div>
                                    <div class="portfolio-subheading" style="margin-top: 0;">Implemented Features</div>
                                    <ul class="case-study-list">
                                        ${implemented.map(f => `<li>${escapeHtml(f)}</li>`).join('')}
                                    </ul>
                                </div>
                                ${planned.length ? `
                                    <div>
                                        <div class="portfolio-subheading" style="margin-top: 0;">Planned Enhancements</div>
                                        <ul class="case-study-list">
                                            ${planned.map(f => `<li>${escapeHtml(f)}</li>`).join('')}
                                        </ul>
                                    </div>
                                ` : ''}
                            </div>
                            ${project.implementationDetails ? `
                                <div class="portfolio-subheading">Implementation Details</div>
                                <p class="text" style="margin-bottom: 0;">${escapeHtml(project.implementationDetails)}</p>
                            ` : ''}
                        </section>

                        ${(project.results || lessonsLearned.length || futureImprovements.length) ? `
                            <section id="cs-outcomes" data-toc-section class="reader-section">
                                <h2>Outcomes, Future Work &amp; Lessons Learned</h2>
                                ${project.results ? `
                                    <div class="portfolio-subheading" style="margin-top: 0;">Results &amp; Impact</div>
                                    <p class="text">${escapeHtml(project.results)}</p>
                                ` : ''}
                                ${futureImprovements.length ? `
                                    <div class="portfolio-subheading">Future Improvements</div>
                                    <ul class="case-study-list">${futureImprovements.map(item => `<li>${escapeHtml(item)}</li>`).join('')}</ul>
                                ` : ''}
                                ${lessonsLearned.length ? `
                                    <blockquote class="case-study-quote">
                                        <span class="quote-kicker">Lessons Learned</span>
                                        ${lessonsLearned.length === 1 && !Array.isArray(project.lessonsLearned)
                                            ? `<p>${escapeHtml(lessonsLearned[0])}</p>`
                                            : `<ul class="case-study-list" style="margin-bottom: 0;">${lessonsLearned.map(item => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`
                                        }
                                    </blockquote>
                                ` : ''}
                            </section>
                        ` : ''}

                        ${videoMedia ? `
                            <section id="cs-video" data-toc-section class="reader-section">
                                <h2>Video Walkthrough</h2>
                                ${videoMedia.type === 'iframe' ? `
                                    <div class="case-study-video-wrap">
                                        <iframe src="${escapeHtml(videoMedia.src)}" title="${escapeHtml(project.title)} video walkthrough" loading="lazy" allowfullscreen></iframe>
                                    </div>
                                ` : videoMedia.type === 'video' ? `
                                    <div class="case-study-video-wrap">
                                        <video controls preload="metadata" src="${escapeHtml(videoMedia.src)}"></video>
                                    </div>
                                ` : `
                                    <a href="${escapeHtml(videoMedia.href)}" class="portfolio-chip-btn is-primary" target="_blank" rel="noreferrer">Watch Walkthrough Video</a>
                                `}
                            </section>
                        ` : ''}

                        ${gallery.length > 0 ? `
                            <section id="cs-gallery" data-toc-section class="reader-section">
                                <h2>Screenshots &amp; Visual Gallery</h2>
                                <div class="case-study-gallery">
                                    ${gallery.map((img, idx) => /* html */`
                                        <button type="button" class="case-study-thumb js-open-lightbox" data-img-index="${idx}" aria-label="Enlarge ${escapeHtml(img.alt)}">
                                            ${this.getSafeMediaMarkup(img.url, img.alt, 'case-study-thumb-media', img.caption || project.title, projectNum)}
                                            ${img.caption ? `<span class="case-study-caption">${escapeHtml(img.caption)}</span>` : ''}
                                        </button>
                                    `).join('')}
                                </div>
                            </section>
                        ` : ''}

                        ${this.relatedCaseStudies.length ? `
                            <section id="cs-related" data-toc-section class="reader-section">
                                <h2>Related Projects</h2>
                                <div class="reader-cards-grid">
                                    ${this.renderProjectCardsMarkup(this.relatedCaseStudies, { isReader: true })}
                                </div>
                            </section>
                        ` : ''}

                        ${(prevCaseStudy || nextCaseStudy) ? `
                            <nav class="case-study-prev-next" aria-label="Previous and next projects">
                                ${prevCaseStudy ? `
                                    <a href="/projects/${escapeHtml(prevCaseStudy.slug || prevCaseStudy.id)}" class="portfolio-card spotlight-card js-spotlight-card js-open-case-study" data-slug="${escapeHtml(prevCaseStudy.slug || prevCaseStudy.id)}">
                                        <span class="portfolio-category-label">&larr; Previous Project</span>
                                        <strong class="portfolio-card-title">${escapeHtml(formatProjectNumber(prevCaseStudy))} &middot; ${escapeHtml(prevCaseStudy.title)}</strong>
                                    </a>
                                ` : '<div></div>'}
                                ${nextCaseStudy ? `
                                    <a href="/projects/${escapeHtml(nextCaseStudy.slug || nextCaseStudy.id)}" class="portfolio-card spotlight-card js-spotlight-card js-open-case-study is-next" data-slug="${escapeHtml(nextCaseStudy.slug || nextCaseStudy.id)}">
                                        <span class="portfolio-category-label">Next Project &rarr;</span>
                                        <strong class="portfolio-card-title">${escapeHtml(formatProjectNumber(nextCaseStudy))} &middot; ${escapeHtml(nextCaseStudy.title)}</strong>
                                    </a>
                                ` : ''}
                            </nav>
                        ` : ''}
                    </div>
                </div>

                ${this.renderFooterMarkup()}
            </div>
            <div class="js-lightbox-host">${this.renderLightboxMarkup()}</div>
            <button type="button" class="reader-back-to-top js-back-to-top" aria-label="Back to top">&uarr; Top</button>
        `
    }

    renderResumeView()
    {
        const { profile, projects, skills, journey } = this.getState()
        const resumeUrl = sanitizeHref(profile.resumeUrl)
        const fullCvUrl = sanitizeHref(profile.fullCvUrl)
        const githubUrl = sanitizeHref(profile.githubUrl)
        const linkedinUrl = sanitizeHref(profile.linkedinUrl)
        const featured = projects.filter(p => p.published !== false && p.featured).slice(0, 4)

        return /* html */`
            <div class="reader-progress-bar" aria-hidden="true"><div class="reader-progress-fill js-reader-progress-fill"></div></div>
            <div class="portfolio-reader-inner resume-page reader-view-enter">
                <div class="case-study-topbar">
                    <a href="/" class="portfolio-chip-btn js-footer-route" data-route="/">&larr; Portfolio Home</a>
                    <div class="case-study-topbar-actions">
                        ${resumeUrl ? `<a class="portfolio-chip-btn is-primary" href="${escapeHtml(resumeUrl)}" target="_blank" rel="noreferrer" download>Download Resume PDF</a>` : ''}
                        ${fullCvUrl ? `<a class="portfolio-chip-btn is-primary" href="${escapeHtml(fullCvUrl)}" target="_blank" rel="noreferrer" download>Download Full CV</a>` : ''}
                        <button type="button" class="portfolio-chip-btn js-print-resume">Print / Save PDF</button>
                    </div>
                </div>

                <section class="reader-section resume-sheet">
                    <div class="resume-head">
                        <div>
                            <div class="portfolio-fullname">${escapeHtml(profile.fullName)}</div>
                            <h1 class="portfolio-displayname">${escapeHtml(profile.displayName)}</h1>
                            <div class="portfolio-role">${escapeHtml(profile.title)}</div>
                        </div>
                        <div class="resume-contact-col">
                            <div>${escapeHtml(profile.location)}</div>
                            <div><a href="mailto:${escapeHtml(profile.email)}">${escapeHtml(profile.email)}</a></div>
                            ${profile.phone ? `<div>${escapeHtml(profile.phone)}</div>` : ''}
                            <div class="resume-links-inline">
                                ${githubUrl ? `<a href="${escapeHtml(githubUrl)}" target="_blank" rel="noreferrer">GitHub</a>` : ''}
                                ${linkedinUrl ? `<a href="${escapeHtml(linkedinUrl)}" target="_blank" rel="noreferrer">LinkedIn</a>` : ''}
                            </div>
                        </div>
                    </div>

                    <div class="portfolio-subheading">Summary</div>
                    ${(profile.introduction || []).map(p => `<p class="text">${escapeHtml(p)}</p>`).join('')}

                    <div class="portfolio-subheading">Experience &amp; Practice</div>
                    ${(profile.experienceEntries || []).map(entry => /* html */`
                        <div class="resume-block">
                            <div class="resume-block-head">
                                <strong>${escapeHtml(entry.role)} — ${escapeHtml(entry.organization)}</strong>
                                <span>${escapeHtml(entry.period)}</span>
                            </div>
                            <p class="text text-small">${escapeHtml(entry.description)}</p>
                            ${Array.isArray(entry.deliverables) && entry.deliverables.length ? `
                                <ul class="case-study-list">
                                    ${entry.deliverables.map(d => `<li>${escapeHtml(d)}</li>`).join('')}
                                </ul>
                            ` : ''}
                        </div>
                    `).join('')}

                    <div class="portfolio-subheading">Education &amp; Milestones</div>
                    <div class="portfolio-timeline">${this.getTimelineMarkup()}</div>

                    <div class="portfolio-subheading">Technical Skills</div>
                    <div class="resume-skills-grid">
                        ${skills.map(g => /* html */`
                            <div class="resume-skill-row">
                                <strong>${escapeHtml(g.category)}:</strong>
                                <span>${escapeHtml((g.skills || []).join(', '))}</span>
                            </div>
                        `).join('')}
                    </div>

                    <div class="portfolio-subheading">Selected Projects</div>
                    <ul class="case-study-list">
                        ${featured.map(p => /* html */`
                            <li>
                                <strong>${escapeHtml(p.title)}</strong> (${escapeHtml(p.category)} · ${(p.technologies || []).slice(0, 4).join(', ')}) — ${escapeHtml(p.shortDescription || p.overview)}
                                <a href="/projects/${escapeHtml(p.slug || p.id)}" class="js-open-case-study" data-slug="${escapeHtml(p.slug || p.id)}">Case Study</a>
                            </li>
                        `).join('')}
                    </ul>

                    <div class="portfolio-subheading">Languages</div>
                    <p class="text" style="margin-bottom: 0;">${escapeHtml((profile.languages || []).join(' · '))}</p>
                </section>

                ${this.renderFooterMarkup()}
            </div>
        `
    }

    renderAchievementsPageView()
    {
        const { profile } = this.getState()
        const certs = Array.isArray(profile.certifications) ? profile.certifications : []
        const achs = Array.isArray(profile.achievements) ? profile.achievements : []

        return /* html */`
            <div class="reader-progress-bar" aria-hidden="true"><div class="reader-progress-fill js-reader-progress-fill"></div></div>
            <div class="portfolio-reader-inner reader-view-enter">
                <div class="case-study-topbar">
                    <a href="/" class="portfolio-chip-btn js-footer-route" data-route="/">&larr; Portfolio Home</a>
                    <a href="/projects" class="portfolio-chip-btn js-footer-route" data-route="/projects">Browse Projects</a>
                </div>

                <section class="reader-section">
                    <h1>Achievements &amp; Certifications</h1>
                    <p class="portfolio-section-note">Verified certificates, academic honors, and earned recognitions managed directly through the portfolio repository and CMS.</p>

                    <div class="portfolio-subheading">Achievements</div>
                    ${achs.length ? this.renderCredentialCards(achs, 'Verified Achievements') : '<p class="portfolio-section-note">No external achievements have been published yet.</p>'}

                    <div class="portfolio-subheading">Certifications &amp; Credentials</div>
                    ${this.renderCredentialCards(certs, 'Academic & Credential Record')}
                </section>

                ${this.renderFooterMarkup()}
            </div>
        `
    }

    renderNotFoundView()
    {
        return /* html */`
            <div class="portfolio-reader-inner reader-view-enter">
                <section class="reader-section not-found-section">
                    <div class="portfolio-fullname">HTTP 404</div>
                    <h1>Page Not Found</h1>
                    <p class="text">The requested portfolio route or project case study does not exist or is currently unpublished.</p>
                    <div class="portfolio-actions">
                        <a href="/" class="portfolio-chip-btn is-primary js-footer-route" data-route="/">Portfolio Home</a>
                        <a href="/projects" class="portfolio-chip-btn js-footer-route" data-route="/projects">Browse Projects</a>
                        ${this.isWebGLAvailable ? `<button type="button" class="portfolio-chip-btn js-exit-reader">Enter 3D Driving World</button>` : ''}
                    </div>
                </section>
                ${this.renderFooterMarkup()}
            </div>
        `
    }

    renderAdminView()
    {
        return /* html */`
            <div class="portfolio-reader-inner admin-shell-inner reader-view-enter">
                <div class="case-study-topbar">
                    <a href="/" class="portfolio-chip-btn js-footer-route" data-route="/">&larr; Back to Portfolio</a>
                    ${this.isWebGLAvailable ? `<button type="button" class="portfolio-chip-btn is-subtle js-exit-reader">Return to 3D World</button>` : ''}
                </div>
                <div id="admin-cms-root" class="admin-cms-root"></div>
            </div>
        `
    }

    renderAccessibleReader()
    {
        if(!this.readerContainer)
            return

        if(this.currentRoute.type === 'admin')
        {
            this.disconnectScrollObserver()
            this.readerContainer.innerHTML = this.renderAdminView()
            const adminRoot = this.readerContainer.querySelector('#admin-cms-root')
            if(adminRoot)
            {
                if(!this.adminApp || this.adminApp.container !== adminRoot)
                {
                    this.adminApp = new AdminApp(adminRoot, {
                        onNavigate: (route) => this.navigateToRoute(route)
                    })
                }
                this.adminApp.mount()
            }
            this.bindReaderUtilityHandlers()
            return
        }

        if(this.currentRoute.type === 'project-detail')
        {
            this.disconnectScrollObserver()
            this.readerContainer.innerHTML = this.renderCaseStudyView()
            this.bindProjectDetailButtons(this.readerContainer)
            this.bindImageFallbacks(this.readerContainer)
            this.bindSpotlightCards(this.readerContainer)
            this.bindCaseStudyGalleryButtons()
            this.bindLightboxHandlers()
            this.bindReaderUtilityHandlers()
            this.setupCaseStudyTocObserver()
            return
        }

        if(this.currentRoute.type === 'resume')
        {
            this.disconnectScrollObserver()
            this.readerContainer.innerHTML = this.renderResumeView()
            this.bindProjectDetailButtons(this.readerContainer)
            this.bindImageFallbacks(this.readerContainer)
            this.bindReaderUtilityHandlers()
            return
        }

        if(this.currentRoute.type === 'achievements')
        {
            this.disconnectScrollObserver()
            this.readerContainer.innerHTML = this.renderAchievementsPageView()
            this.bindImageFallbacks(this.readerContainer)
            this.bindSpotlightCards(this.readerContainer)
            this.bindReaderUtilityHandlers()
            return
        }

        if(this.currentRoute.type === 'not-found')
        {
            this.disconnectScrollObserver()
            this.readerContainer.innerHTML = this.renderNotFoundView()
            this.bindReaderUtilityHandlers()
            return
        }

        const { profile, projects, services } = this.getState()
        const visibility = {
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
            world3d: true,
            ...(profile.sectionVisibility || {})
        }
        const resumeUrl = sanitizeHref(profile.resumeUrl)
        const fullCvUrl = sanitizeHref(profile.fullCvUrl)
        const githubUrl = sanitizeHref(profile.githubUrl)
        const linkedinUrl = sanitizeHref(profile.linkedinUrl)
        const publishedProjects = projects.filter(p => p.published !== false)
        const featuredProjects = publishedProjects.filter(p => p.featured).slice(0, 4)
        const hasCreds = this.hasAchievementsOrCertifications()

        const heroLead = (profile.introduction && profile.introduction[0]) ? profile.introduction[0] : ''
        const established = services.filter(service => service.tier === 'established')
        const exploratory = services.filter(service => service.tier === 'exploratory')

        this.readerContainer.innerHTML = /* html */`
            <div class="reader-progress-bar" aria-hidden="true"><div class="reader-progress-fill js-reader-progress-fill"></div></div>
            <div class="portfolio-reader-inner reader-view-enter">

                <!-- 1. Hero -->
                <section id="reader-home" class="reader-section reader-hero" aria-labelledby="reader-hero-heading">
                    <div class="reader-hero-layout">
                        <div class="reader-hero-copy">
                            <div class="reader-hero-kicker">${escapeHtml(profile.educationLabel || profile.experienceRole || 'Software Engineering')}</div>
                            <h1 id="reader-hero-heading" class="portfolio-displayname">${escapeHtml(profile.displayName)}</h1>
                            <div class="portfolio-role">${escapeHtml(profile.title)}</div>
                            ${heroLead ? `<p class="reader-hero-lead">${escapeHtml(heroLead)}</p>` : ''}
                            ${profile.availabilityStatus ? `<div class="portfolio-availability-badge" title="${escapeHtml(profile.availabilityNote || '')}">${escapeHtml(profile.availabilityStatus)}</div>` : ''}
                            <div class="portfolio-actions">
                                <button type="button" class="portfolio-chip-btn is-primary js-scroll-section" data-tab="projects">View Projects</button>
                                <button type="button" class="portfolio-chip-btn js-scroll-section" data-tab="contact">Contact Me</button>
                                ${resumeUrl ? `<a class="portfolio-chip-btn" href="${escapeHtml(resumeUrl)}" target="_blank" rel="noreferrer" download>Download CV</a>` : `<a class="portfolio-chip-btn js-footer-route" href="/resume" data-route="/resume">Resume / CV</a>`}
                                ${fullCvUrl ? `<a class="portfolio-chip-btn is-subtle" href="${escapeHtml(fullCvUrl)}" target="_blank" rel="noreferrer" download>Full CV</a>` : ''}
                                ${githubUrl ? `<a class="portfolio-chip-btn is-subtle" href="${escapeHtml(githubUrl)}" target="_blank" rel="noreferrer">GitHub</a>` : ''}
                                ${linkedinUrl ? `<a class="portfolio-chip-btn is-subtle" href="${escapeHtml(linkedinUrl)}" target="_blank" rel="noreferrer">LinkedIn</a>` : ''}
                                ${this.isWebGLAvailable && visibility.world3d ? `<button type="button" class="portfolio-chip-btn is-subtle js-exit-reader">Enter 3D Driving Experience</button>` : ''}
                            </div>
                        </div>
                        <aside class="reader-hero-aside" aria-label="Profile overview">
                            <div class="reader-hero-identity">
                                ${this.getAvatarMarkup()}
                                <div class="reader-hero-meta-rows">
                                    <div><span>Full Name</span><strong>${escapeHtml(profile.fullName)}</strong></div>
                                    <div><span>Location</span><strong>${escapeHtml(profile.location)}</strong></div>
                                    <div><span>Practice</span><strong>${escapeHtml(profile.experienceRole)}</strong></div>
                                </div>
                            </div>
                        </aside>
                    </div>
                </section>

                <!-- 2. Infinite Marquee Ticker -->
                ${this.getMarqueeMarkup()}

                <!-- About Section -->
                ${visibility.about !== false ? `
                    <section id="reader-about" class="reader-section" aria-labelledby="reader-about-heading">
                        <h2 id="reader-about-heading">About Sanjaya</h2>
                        ${this.getFactsGridMarkup()}
                        ${(profile.introduction || []).map(p => `<p class="text">${escapeHtml(p)}</p>`).join('')}
                        ${this.getAboutDetailsMarkup()}
                        <div class="js-discovery-slot">${this.getDiscoveryMarkup()}</div>
                    </section>
                ` : ''}

                <!-- 3. Numbered Horizontal Scroll-Snap Featured Projects Carousel -->
                ${featuredProjects.length && visibility.projects !== false ? `
                    <section id="reader-featured" class="reader-section" aria-labelledby="reader-featured-heading">
                        ${this.renderFeaturedCarouselMarkup(featuredProjects)}
                    </section>
                ` : ''}

                <!-- 4. Highlights & Verified Live Counts -->
                ${visibility.highlights !== false ? `
                    <section id="reader-highlights" class="reader-section" aria-labelledby="reader-highlights-heading">
                        <h2 id="reader-highlights-heading">Highlights &amp; Portfolio Snapshot</h2>
                        <p class="portfolio-section-note">Verified scope across real shipped projects, skill domains, academic milestones, and freelance deliverables.</p>
                        ${this.getVerifiedStatsMarkup()}
                        ${this.getHighlightsMarkup()}
                    </section>
                ` : ''}

                <!-- 5. Grouped Skills Explorer -->
                ${visibility.skills !== false ? `<section id="reader-skills" class="reader-section js-reader-skills-mount" aria-labelledby="reader-skills-heading"></section>` : ''}

                <!-- Complete Project Catalogue & Image Gallery -->
                ${visibility.projects !== false ? `<section id="reader-projects" class="reader-section js-reader-projects-mount" aria-labelledby="reader-projects-heading"></section>` : ''}

                <!-- 6. Experience & Journey Timeline -->
                ${visibility.journey !== false ? `
                    <section id="reader-journey" class="reader-section" aria-labelledby="reader-journey-heading">
                        <h2 id="reader-journey-heading">Journey Timeline</h2>
                        <p class="portfolio-section-note">Verified educational and professional milestones for ${escapeHtml(profile.shortName)}.</p>
                        <div class="portfolio-timeline">${this.getTimelineMarkup()}</div>
                    </section>
                ` : ''}

                ${visibility.experience !== false ? `
                    <section id="reader-experience" class="reader-section" aria-labelledby="reader-experience-heading">
                        <h2 id="reader-experience-heading">Experience &amp; Engineering Practice</h2>
                        <p class="portfolio-section-note">Independent freelance delivery and academic system engineering at NIBM — verified roles and deliverables without fabricated dates.</p>
                        ${this.getExperienceMarkup()}
                    </section>
                ` : ''}

                <!-- Conditional Achievements & Certifications (only visible when records exist) -->
                ${(visibility.certifications !== false && hasCreds) ? `
                    <section id="reader-certifications" class="reader-section" aria-labelledby="reader-certifications-heading">
                        <h2 id="reader-certifications-heading">Achievements &amp; Certifications</h2>
                        <p class="portfolio-section-note">Earned credentials and recognitions published through the portfolio CMS.</p>
                        ${this.renderCredentialCards([ ...(profile.achievements || []), ...(profile.certifications || []) ])}
                    </section>
                ` : ''}

                <!-- 7. Services -->
                ${visibility.services !== false ? `
                    <section id="reader-services" class="reader-section" aria-labelledby="reader-services-heading">
                        <h2 id="reader-services-heading">Services (${services.length})</h2>
                        <div class="portfolio-subheading" style="margin-top: 0;">Established Services</div>
                        <div class="reader-cards-grid" style="margin-bottom: 12px;">${established.map(s => this.getServiceCardMarkup(s, { isReader: true })).join('')}</div>
                        <div class="portfolio-subheading">Exploratory Technologies</div>
                        <div class="reader-cards-grid">${exploratory.map(s => this.getServiceCardMarkup(s, { isReader: true })).join('')}</div>
                    </section>
                ` : ''}

                <!-- 8. Contact, Quick Guide & Footer -->
                <section id="reader-guide" class="reader-section js-reader-guide-mount" aria-labelledby="reader-guide-heading"></section>

                ${visibility.contact !== false ? `
                    <section id="reader-contact" class="reader-section" aria-labelledby="reader-contact-heading">
                        <h2 id="reader-contact-heading">Contact &amp; Inquiries</h2>
                        <p class="portfolio-section-note">${escapeHtml(profile.title)} &middot; ${escapeHtml(profile.location)} &middot; Languages: ${escapeHtml((profile.languages || []).join(' & '))}.</p>
                        ${this.getContactBlockMarkup()}
                    </section>
                ` : ''}

                ${this.renderFooterMarkup()}
            </div>
            <div class="js-lightbox-host">${this.renderLightboxMarkup()}</div>
            <button type="button" class="reader-back-to-top js-back-to-top" aria-label="Back to top">&uarr; Top</button>
        `

        const projectsMount = this.readerContainer.querySelector('.js-reader-projects-mount')
        const skillsMount = this.readerContainer.querySelector('.js-reader-skills-mount')
        const guideMount = this.readerContainer.querySelector('.js-reader-guide-mount')

        this.renderProjectsInto(projectsMount, { isReader: true })
        this.renderSkillsInto(skillsMount, { isReader: true })
        this.renderQuickGuideInto(guideMount, { isReader: true })

        this.bindFeaturedCarousel(this.readerContainer)
        this.bindStatCounters(this.readerContainer)
        this.bindProjectDetailButtons(this.readerContainer)
        this.bindExperienceHandlers(this.readerContainer)
        this.bindImageFallbacks(this.readerContainer)
        this.bindSpotlightCards(this.readerContainer)
        this.bindCopyButtons(this.readerContainer)
        this.bindContactForm(this.readerContainer)
        this.bindCommonActions(this.readerContainer)
        this.bindLightboxHandlers()
        this.bindReaderUtilityHandlers()
        this.setupReaderScrollObserver()
    }

    bindCaseStudyGalleryButtons()
    {
        const gallery = resolveProjectImages(this.activeCaseStudy)
        const items = gallery.map(img => ({
            url: img.url,
            alt: img.alt,
            caption: img.caption || this.activeCaseStudy?.title || ''
        }))
        for(const btn of this.readerContainer.querySelectorAll('.js-open-lightbox'))
        {
            btn.addEventListener('click', () =>
            {
                const idx = Number(btn.dataset.imgIndex || 0)
                this.openLightboxGallery(items, idx, btn)
            })
        }
    }

    bindLightboxHandlers()
    {
        const host = this.readerContainer?.querySelector('.js-lightbox-host') || this.readerContainer
        if(!host)
            return

        if(this.lightboxKeyHandler)
        {
            document.removeEventListener('keydown', this.lightboxKeyHandler)
            this.lightboxKeyHandler = null
        }

        if(!this.lightboxImage)
            return

        const closeBtn = host.querySelector('.js-close-lightbox')
        const prevBtn = host.querySelector('.js-lightbox-prev')
        const nextBtn = host.querySelector('.js-lightbox-next')
        const zoomBtn = host.querySelector('.js-lightbox-zoom')
        const stage = host.querySelector('.js-lightbox-stage')
        const backdrop = host.querySelector('.js-lightbox-backdrop')

        if(closeBtn)
        {
            closeBtn.addEventListener('click', () => this.closeLightbox())
            closeBtn.focus()
        }
        if(prevBtn)
            prevBtn.addEventListener('click', () => this.stepLightbox(-1))
        if(nextBtn)
            nextBtn.addEventListener('click', () => this.stepLightbox(1))
        if(zoomBtn)
        {
            zoomBtn.addEventListener('click', () =>
            {
                this.lightboxZoomed = !this.lightboxZoomed
                this.syncLightboxDom()
            })
        }
        if(stage)
        {
            let touchStartX = 0
            stage.addEventListener('touchstart', (event) =>
            {
                touchStartX = event.changedTouches?.[0]?.clientX || 0
            }, { passive: true })
            stage.addEventListener('touchend', (event) =>
            {
                const endX = event.changedTouches?.[0]?.clientX || 0
                const delta = endX - touchStartX
                if(Math.abs(delta) > 48)
                    this.stepLightbox(delta < 0 ? 1 : -1)
            }, { passive: true })
        }
        if(backdrop)
        {
            backdrop.addEventListener('click', (event) =>
            {
                if(event.target === backdrop)
                    this.closeLightbox()
            })
        }

        this.bindProjectDetailButtons(host)

        this.lightboxKeyHandler = (event) =>
        {
            if(!this.lightboxImage)
                return
            if(event.key === 'Escape')
            {
                event.stopPropagation()
                this.closeLightbox()
            }
            else if(event.key === 'ArrowLeft')
            {
                event.stopPropagation()
                this.stepLightbox(-1)
            }
            else if(event.key === 'ArrowRight')
            {
                event.stopPropagation()
                this.stepLightbox(1)
            }
            else if(event.key.toLowerCase() === 'z')
            {
                event.stopPropagation()
                this.lightboxZoomed = !this.lightboxZoomed
                this.syncLightboxDom()
            }
        }
        document.addEventListener('keydown', this.lightboxKeyHandler)
    }

    bindReaderUtilityHandlers()
    {
        for(const exitBtn of this.readerContainer.querySelectorAll('.js-exit-reader'))
        {
            exitBtn.addEventListener('click', () =>
            {
                this.toggleReaderMode(false)
            })
        }

        for(const scrollBtn of this.readerContainer.querySelectorAll('.js-scroll-section'))
        {
            scrollBtn.addEventListener('click', () =>
            {
                const tab = scrollBtn.dataset.tab
                if(tab)
                    this.navigateToSection(tab)
            })
        }

        for(const backBtn of this.readerContainer.querySelectorAll('.js-back-projects'))
        {
            backBtn.addEventListener('click', (event) =>
            {
                event.preventDefault()
                this.navigateToRoute('/projects')
            })
        }

        for(const routeLink of this.readerContainer.querySelectorAll('.js-footer-route'))
        {
            routeLink.addEventListener('click', (event) =>
            {
                event.preventDefault()
                const route = routeLink.dataset.route || routeLink.getAttribute('href')
                if(route)
                    this.navigateToRoute(route)
            })
        }

        const printBtn = this.readerContainer.querySelector('.js-print-resume')
        if(printBtn)
        {
            printBtn.addEventListener('click', () =>
            {
                if(typeof window.print === 'function')
                    window.print()
            })
        }

        const copyCaseBtn = this.readerContainer.querySelector('.js-copy-case-link')
        const copyCaseStatus = this.readerContainer.querySelector('.js-copy-link-status')
        if(copyCaseBtn)
        {
            copyCaseBtn.addEventListener('click', async () =>
            {
                const url = window.location.href
                let copied = false
                if(navigator.clipboard?.writeText)
                {
                    try
                    {
                        await navigator.clipboard.writeText(url)
                        copied = true
                    }
                    catch
                    {
                        copied = false
                    }
                }
                if(copyCaseStatus)
                    copyCaseStatus.textContent = copied ? `Case study link copied: ${url}` : `Share URL: ${url}`
            })
        }

        const progressFill = this.readerContainer.querySelector('.js-reader-progress-fill')
        const topBtn = this.readerContainer.querySelector('.js-back-to-top')
        const updateScrollIndicators = () =>
        {
            if(topBtn)
                topBtn.classList.toggle('is-visible', this.readerContainer.scrollTop > 380)
            if(progressFill)
            {
                const max = Math.max(1, this.readerContainer.scrollHeight - this.readerContainer.clientHeight)
                const pct = Math.min(100, Math.max(0, (this.readerContainer.scrollTop / max) * 100))
                progressFill.style.width = `${pct.toFixed(1)}%`
            }
        }
        this.readerContainer.addEventListener('scroll', updateScrollIndicators, { passive: true })
        updateScrollIndicators()

        if(topBtn)
        {
            topBtn.addEventListener('click', () =>
            {
                this.readerContainer.scrollTo({
                    top: 0,
                    behavior: this.isReducedMotion ? 'auto' : 'smooth'
                })
            })
        }
    }

    bindCommonActions(root)
    {
        for(const button of root.querySelectorAll('.js-open-menu'))
        {
            button.addEventListener('click', () =>
            {
                const tab = button.dataset.tab
                if(tab)
                    this.navigateToSection(tab)
            })
        }

        for(const button of root.querySelectorAll('.js-jump-projects'))
        {
            button.addEventListener('click', () =>
            {
                this.navigateToSection('projects', { filter: button.dataset.filter || 'all' })
            })
        }

        for(const button of root.querySelectorAll('.js-teleport'))
        {
            button.addEventListener('click', () =>
            {
                const respawnName = button.dataset.respawn
                if(respawnName)
                {
                    if(this.isReaderMode)
                        this.toggleReaderMode(false)
                    this.game?.menu?.close()
                    this.game?.player?.respawn(respawnName, () =>
                    {
                        if(this.game?.view)
                            this.game.view.focusPoint.isTracking = true
                    })
                }
            })
        }
    }
}
