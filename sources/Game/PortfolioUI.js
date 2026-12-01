import { Game } from './Game.js'
import quickGuideData from '../data/quickGuide.js'
import { portfolioStore, escapeHtml, sanitizeHref } from '../services/portfolioStore.js'
import { AdminApp } from '../services/adminApp.js'

const DISCOVERY_STORAGE_KEY = 'sanjaya_portfolio_discovery_v1'
const PORTFOLIO_SECTIONS = [ 'home', 'about', 'projects', 'skills', 'journey', 'services', 'contact', 'guide' ]
const GALLERY_CATEGORIES = [ 'all', 'Web', 'Mobile', 'Coursework', 'Client Work', 'Hardware' ]
const STATUS_FILTERS = [
    { id: 'all', label: 'All Statuses' },
    { id: 'client', label: 'Client Work' },
    { id: 'personal', label: 'Personal' },
    { id: 'in-development', label: 'In Development' },
    { id: 'coursework', label: 'Coursework' },
    { id: 'prototype', label: 'Prototype / Hardware' }
]

const STATUS_ALIASES = {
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

function normalizeStatusFilter(value)
{
    const key = String(value || 'all').trim().toLowerCase()
    return STATUS_ALIASES[key] || key || 'all'
}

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
    if(!project)
        return []
    if(Array.isArray(project.media) && project.media.length)
        return project.media.map(m => ({
            url: sanitizeHref(m.imageUrl),
            alt: m.altText || `${project.title} screenshot`,
            caption: m.caption || ''
        })).filter(m => Boolean(m.url))

    if(project.coverImageUrl)
        return [ {
            url: sanitizeHref(project.coverImageUrl),
            alt: project.coverImageAlt || `${project.title} preview`,
            caption: ''
        } ].filter(m => Boolean(m.url))

    return []
}

export class PortfolioUI
{
    constructor()
    {
        this.game = Game.getInstance()
        this.activeProjectFilter = 'all'
        this.activeStatusFilter = 'all'
        this.projectSearchQuery = ''
        this.activeSkillCategory = 'all'
        this.selectedSkillName = null
        this.guideSearchQuery = ''
        this.openGuideIds = new Set([ quickGuideData[0]?.id ])
        this.isReaderMode = false
        this.isMobileNavOpen = false
        this.sectionObserver = null

        // Client-side SPA route state
        this.currentRoute = { type: 'home', section: 'home', slug: null }
        this.activeCaseStudy = null
        this.relatedCaseStudies = []
        this.caseStudyLoading = false
        this.lightboxImage = null
        this.adminApp = null

        this.discovery = this.loadDiscovery()

        this.classicNav = document.querySelector('.js-classic-nav')
        this.classicNavLinks = document.querySelector('.js-classic-nav-links')
        this.mobileNavToggle = document.querySelector('.js-classic-mobile-toggle')
        this.readerToggleBtn = document.querySelector('.js-reader-toggle')
        this.adminNavBtn = document.querySelector('.js-classic-admin-btn')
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

        this.bindClassicNavigation()
        this.bindMenuTracking()
        this.bindHashNavigation()
        this.bindSpaRouting()

        portfolioStore.subscribe(() =>
        {
            this.renderAll()
            this.syncSeoMeta()
        })

        // Initial render from verified fallback + immediate async sync from Cloud SQL / API
        this.handlePathChange(window.location.pathname, { push: false, initial: true })
        this.renderAll()
        portfolioStore.load()
    }

    getState()
    {
        return portfolioStore.getState()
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
            this.game.achievements?.setProgress('portfolioSections', value)
        }
        else if(type === 'featuredProject' && value)
        {
            if(!this.discovery.featuredProjects.includes(value))
            {
                this.discovery.featuredProjects.push(value)
                changed = true
            }
            this.game.achievements?.setProgress('featuredProjects', value)
        }
        else if(type === 'skillCategory' && value && value !== 'all')
        {
            if(!this.discovery.skillCategories.includes(value))
            {
                this.discovery.skillCategories.push(value)
                changed = true
            }
            this.game.achievements?.setProgress('skillCategories', value)
        }
        else if(type === 'workstation')
        {
            if(!this.discovery.workstation)
            {
                this.discovery.workstation = true
                changed = true
            }
            this.game.achievements?.setProgress('workstationVisited', 1)
        }
        else if(type === 'easterEgg')
        {
            if(!this.discovery.easterEgg)
            {
                this.discovery.easterEgg = true
                changed = true
            }
            this.game.achievements?.setProgress('portfolioEasterEgg', 1)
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

    navigateToRoute(path, { push = true } = {})
    {
        const normalized = path.startsWith('/') ? path : `/${path}`
        if(push && window.location.pathname !== normalized && window.history?.pushState)
            window.history.pushState(null, '', normalized)

        this.handlePathChange(normalized, { push: false })
    }

    async handlePathChange(pathname, { initial = false } = {})
    {
        const parsed = this.parsePath(pathname)
        this.currentRoute = parsed
        this.lightboxImage = null

        if(parsed.type === 'admin')
        {
            this.toggleReaderMode(true, { skipRender: true })
            this.renderAccessibleReader()
            this.updateClassicNavActive(null)
            this.syncSeoMeta()
            return
        }

        if(parsed.type === 'not-found')
        {
            this.toggleReaderMode(true, { skipRender: true })
            this.renderAccessibleReader()
            this.updateClassicNavActive(null)
            this.syncSeoMeta()
            return
        }

        if(parsed.type === 'project-detail')
        {
            this.toggleReaderMode(true, { skipRender: true })
            this.caseStudyLoading = true
            const { projects } = this.getState()
            const localMatch = projects.find(p => p.slug === parsed.slug || p.id === parsed.slug) || null
            this.activeCaseStudy = localMatch
            this.relatedCaseStudies = localMatch
                ? projects.filter(p => p.slug !== localMatch.slug && p.category === localMatch.category).slice(0, 3)
                : []
            this.renderAccessibleReader()
            this.updateClassicNavActive('projects')
            this.syncSeoMeta()

            const result = await portfolioStore.fetchProjectBySlug(parsed.slug)
            this.caseStudyLoading = false
            this.activeCaseStudy = result.project
            this.relatedCaseStudies = result.relatedProjects || []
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
                const el = this.readerContainer?.querySelector(`#reader-${parsed.section}`)
                if(el)
                    el.scrollIntoView({ behavior: this.game.quality?.reducedMotion ? 'auto' : 'smooth', block: 'start' })
            })
            return
        }

        // Home route '/'
        if(!initial && this.isReaderMode)
        {
            this.renderAccessibleReader()
            this.updateClassicNavActive('home')
        }
        this.syncSeoMeta()
    }

    bindSpaRouting()
    {
        window.addEventListener('popstate', () =>
        {
            this.handlePathChange(window.location.pathname, { push: false })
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
    }

    enableFallbackMode()
    {
        this.isReaderMode = true
        this.renderAccessibleReader()
        this.updateClassicNavActive(this.currentRoute.section || 'home')
    }

    setMobileNavOpen(isOpen)
    {
        this.isMobileNavOpen = Boolean(isOpen)
        this.classicNavLinks?.classList.toggle('is-mobile-open', this.isMobileNavOpen)
        this.mobileNavToggle?.classList.toggle('is-active', this.isMobileNavOpen)
        this.mobileNavToggle?.setAttribute('aria-expanded', String(this.isMobileNavOpen))
    }

    toggleReaderMode(forceState = null, options = {})
    {
        const next = forceState !== null ? forceState : !this.isReaderMode
        this.isReaderMode = Boolean(next)
        document.documentElement.classList.toggle('is-portfolio-reader', this.isReaderMode)
        this.setMobileNavOpen(false)

        if(this.readerToggleBtn)
        {
            this.readerToggleBtn.classList.toggle('is-active', this.isReaderMode)
            this.readerToggleBtn.setAttribute('aria-pressed', String(this.isReaderMode))
            this.readerToggleBtn.textContent = this.isReaderMode ? 'Explore 3D World' : 'Classic Site'
        }

        if(this.isReaderMode)
        {
            if(this.game.menu?.state === 1 || this.game.menu?.state === 2)
                this.game.menu.close()
            if(this.game.modals?.state === 1 || this.game.modals?.state === 2)
                this.game.modals.close()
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

        if(this.isReaderMode || this.game.isWebGLFallback)
        {
            const sectionTarget = tabName === 'about' ? 'about' : tabName
            if(this.currentRoute.type === 'project-detail' || this.currentRoute.type === 'admin' || this.currentRoute.type === 'not-found')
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

            this.recordDiscovery('section', sectionTarget)
            this.updateClassicNavActive(sectionTarget)
            this.syncSeoMeta()

            const targetEl = this.readerContainer?.querySelector(`#reader-${sectionTarget}`)
            if(targetEl)
                targetEl.scrollIntoView({ behavior: this.game.quality?.reducedMotion ? 'auto' : 'smooth', block: 'start' })
            return
        }

        // In 3D drawer mode, 'about' maps to 'home' drawer tab
        this.game.menu?.open(tabName === 'about' ? 'home' : tabName)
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

        const skipFocusBtn = document.querySelector('.js-open-reader-focus')
        if(skipFocusBtn)
        {
            skipFocusBtn.addEventListener('click', (event) =>
            {
                event.preventDefault()
                if(!this.isReaderMode && !this.game.isWebGLFallback)
                    this.toggleReaderMode(true)
                this.readerContainer?.focus()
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
                if(!this.isReaderMode && !this.game.isWebGLFallback)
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
        if(!this.game.menu)
            return

        this.game.menu.events.on('open', () =>
        {
            const activeName = this.game.menu.current?.name
            if(activeName)
            {
                this.recordDiscovery('section', activeName)
                this.updateClassicNavActive(activeName)
            }
        })

        this.game.menu.events.on('close', () =>
        {
            if(!this.isReaderMode && !this.game.isWebGLFallback)
                this.updateClassicNavActive(null)
        })
    }

    updateClassicNavActive(activeName)
    {
        if(!this.classicNav)
            return

        for(const button of this.classicNav.querySelectorAll('.js-classic-nav-link'))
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
            this.renderQuickGuideInto(readerSlot)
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

    renderHome()
    {
        if(!this.homeContainer)
            return

        const { profile, projects } = this.getState()
        const introHtml = (profile.introduction || [])
            .map(paragraph => `<p class="text">${escapeHtml(paragraph)}</p>`)
            .join('')
        const resumeUrl = sanitizeHref(profile.resumeUrl)

        this.homeContainer.innerHTML = /* html */`
            <div class="portfolio-profile-header">
                ${this.getAvatarMarkup()}
                <div class="portfolio-profile-meta">
                    <div class="portfolio-fullname">${escapeHtml(profile.fullName)}</div>
                    <h1 class="portfolio-displayname">${escapeHtml(profile.displayName)}</h1>
                    <div class="portfolio-role">${escapeHtml(profile.title)}</div>
                </div>
            </div>

            ${this.getFactsGridMarkup()}

            ${introHtml}

            <div class="js-discovery-slot">${this.getDiscoveryMarkup()}</div>

            <div class="portfolio-actions">
                <button type="button" class="portfolio-chip-btn is-primary js-open-menu" data-tab="projects">Browse ${projects.length} Projects</button>
                <button type="button" class="portfolio-chip-btn js-open-menu" data-tab="skills">Skills Explorer</button>
                <button type="button" class="portfolio-chip-btn js-open-menu" data-tab="guide">10-Q Quick Guide</button>
                <button type="button" class="portfolio-chip-btn js-open-menu" data-tab="contact">Contact</button>
                ${resumeUrl ? `<a class="portfolio-chip-btn" href="${escapeHtml(resumeUrl)}" target="_blank" rel="noreferrer" download>Download CV</a>` : ''}
                ${!this.game.isWebGLFallback ? `<button type="button" class="portfolio-chip-btn js-teleport" data-respawn="projects">Drive to Projects</button>` : ''}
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
        const q = this.projectSearchQuery.trim().toLowerCase()
        const activeStatusNorm = normalizeStatusFilter(this.activeStatusFilter)

        return projects.filter(project =>
        {
            const matchesCategory = this.activeProjectFilter === 'all'
                || (project.galleryCategories || []).includes(this.activeProjectFilter)

            if(!matchesCategory)
                return false

            const projStatusNorm = normalizeStatusFilter(project.statusType || project.status)
            const matchesStatus = activeStatusNorm === 'all' || projStatusNorm === activeStatusNorm

            if(!matchesStatus)
                return false

            if(!q)
                return true

            const haystack = [
                project.title,
                project.category,
                project.status,
                project.role,
                project.shortSummary,
                project.overview,
                ...(project.technologies || []),
                ...(project.galleryCategories || []),
                ...(project.implementedFeatures || [])
            ].join(' ').toLowerCase()

            return haystack.includes(q)
        })
    }

    renderProjectCardsMarkup(projectsList, { isReader = false } = {})
    {
        const { projects } = this.getState()
        if(!projectsList.length)
        {
            return /* html */`
                <div class="portfolio-card">
                    <div class="portfolio-card-title">No matching projects</div>
                    <p class="portfolio-card-desc">Try clearing the search query or switching back to All (${projects.length}) projects.</p>
                </div>
            `
        }

        return projectsList
            .map(project =>
            {
                const gallery = resolveProjectImages(project)
                const thumbSrc = gallery[0]?.url || null
                const liveUrl = sanitizeHref(project.liveUrl)
                const repoUrl = sanitizeHref(project.repoUrl)
                const slug = escapeHtml(project.slug || project.id)

                return /* html */`
                    <article class="portfolio-card ${project.featured ? 'is-featured' : ''}">
                        <div class="portfolio-card-grid">
                            ${thumbSrc ? `
                                <div class="portfolio-card-thumb">
                                    <img src="${escapeHtml(thumbSrc)}" alt="${escapeHtml(project.coverImageAlt || project.title)} preview" loading="lazy" />
                                </div>
                            ` : ''}
                            <div class="portfolio-card-body">
                                <div class="portfolio-card-top">
                                    <div class="portfolio-card-title">
                                        ${escapeHtml(project.title)}
                                        ${project.featured ? '<span class="portfolio-featured-label">Featured</span>' : ''}
                                    </div>
                                    <span class="portfolio-status-tag ${getStatusClass(project.statusType)}">${escapeHtml(project.status)}</span>
                                </div>
                                <div class="portfolio-card-desc">${escapeHtml(project.category)} &middot; ${escapeHtml(project.shortSummary || project.overview)}</div>
                                <div class="portfolio-tech-list">
                                    ${(project.technologies || []).map(tech => `<span class="portfolio-tech-item">${escapeHtml(tech)}</span>`).join('')}
                                </div>
                                <div class="portfolio-actions">
                                    ${isReader
                                        ? `<a href="/projects/${slug}" class="portfolio-chip-btn is-primary js-open-case-study" data-slug="${slug}">View Details</a>`
                                        : `<button type="button" class="portfolio-chip-btn js-open-project" data-id="${escapeHtml(project.id)}" data-slug="${slug}">View Details</button>`
                                    }
                                    ${liveUrl ? `<a class="portfolio-chip-btn is-subtle" href="${escapeHtml(liveUrl)}" target="_blank" rel="noreferrer">Live Demo</a>` : ''}
                                    ${repoUrl ? `<a class="portfolio-chip-btn is-subtle" href="${escapeHtml(repoUrl)}" target="_blank" rel="noreferrer">Source Code</a>` : ''}
                                </div>
                            </div>
                        </div>
                    </article>
                `
            })
            .join('')
    }

    renderProjectsInto(container, { isReader = false } = {})
    {
        if(!container)
            return

        const { projects } = this.getState()
        const filters = GALLERY_CATEGORIES.map(categoryId =>
        {
            const count = categoryId === 'all'
                ? projects.length
                : projects.filter(p => (p.galleryCategories || []).includes(categoryId)).length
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

        const filteredProjects = this.getFilteredProjects()
        const headingTag = isReader
            ? `<h2 id="reader-projects-heading">Projects (${projects.length})</h2>`
            : `<div class="title">Projects (${projects.length})</div>`

        container.innerHTML = /* html */`
            ${headingTag}
            <p class="portfolio-section-note">
                ${projects.length} verified engineering projects across Web, Mobile, Coursework, Client Work, and Hardware. Select any card for a complete engineering case study.
            </p>
            <div class="portfolio-search-row">
                <input
                    type="search"
                    class="portfolio-search-input js-project-search"
                    placeholder="Search projects, technologies, roles..."
                    aria-label="Search projects"
                    value="${escapeHtml(this.projectSearchQuery)}"
                />
                <button type="button" class="portfolio-chip-btn is-subtle js-project-clear">Clear</button>
            </div>
            <div class="portfolio-filter-row" role="group" aria-label="Filter projects by category">${filterButtonsHtml}</div>
            <div class="portfolio-filter-row portfolio-status-filter-row" role="group" aria-label="Filter projects by status">${statusButtonsHtml}</div>
            <div class="portfolio-result-count js-project-count" aria-live="polite">Showing ${filteredProjects.length} of ${projects.length} projects</div>
            <div class="${isReader ? 'reader-cards-grid' : 'portfolio-cards'} js-project-results">${this.renderProjectCardsMarkup(filteredProjects, { isReader })}</div>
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
            })
        }

        const clearBtn = container.querySelector('.js-project-clear')
        if(clearBtn)
        {
            clearBtn.addEventListener('click', () =>
            {
                this.activeProjectFilter = 'all'
                this.activeStatusFilter = 'all'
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

        this.bindProjectDetailButtons(container)
    }

    renderProjects()
    {
        this.renderProjectsInto(this.projectsContainer, { isReader: false })
    }

    updateProjectResultsOnly(sourceRoot = null)
    {
        const { projects } = this.getState()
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
                countEl.textContent = `Showing ${filteredProjects.length} of ${projects.length} projects`
            if(resultsEl)
            {
                resultsEl.innerHTML = this.renderProjectCardsMarkup(filteredProjects, { isReader })
                this.bindProjectDetailButtons(resultsEl)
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
                    if(this.game.modals?.state === 1 || this.game.modals?.state === 2)
                        this.game.modals.close()
                    if(this.game.menu?.state === 1 || this.game.menu?.state === 2)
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
                Verified technical capabilities grouped by category. Select any category or technology card to inspect related projects and services.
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
                return /* html */`
                    <div class="portfolio-milestone">
                        <div class="meta">${num} &middot; ${escapeHtml(item.areaTag)} &middot; ${escapeHtml(item.period)}</div>
                        <div class="name">${escapeHtml(item.title)}</div>
                        <div class="desc">${escapeHtml(item.subtitle)} — ${escapeHtml(item.description)}</div>
                        ${action ? `
                            <div class="portfolio-actions">
                                <button type="button" class="portfolio-chip-btn is-subtle js-jump-projects" data-filter="${escapeHtml(action.filter)}">${escapeHtml(action.label)}</button>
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
                ${!this.game.isWebGLFallback ? `<button type="button" class="portfolio-chip-btn js-teleport" data-respawn="career">Drive to 3D Milestones</button>` : ''}
                <button type="button" class="portfolio-chip-btn js-open-menu" data-tab="services">View Services</button>
                <button type="button" class="portfolio-chip-btn js-open-menu" data-tab="contact">Direct Contact</button>
            </div>
        `

        this.bindCommonActions(this.journeyContainer)
    }

    getServiceCardMarkup(service)
    {
        return /* html */`
            <div class="portfolio-card">
                <div class="portfolio-card-top">
                    <div class="portfolio-card-title">${escapeHtml(service.title)}</div>
                    <span class="portfolio-status-tag ${service.tier === 'exploratory' ? 'is-exploratory' : 'is-client'}">${escapeHtml(service.tierLabel)}</span>
                </div>
                <div class="portfolio-card-desc">${escapeHtml(service.description)}</div>
                <div class="portfolio-tech-list">
                    ${(service.technologies || []).map(tech => `<span class="portfolio-tech-item">${escapeHtml(tech)}</span>`).join('')}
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
            <div class="portfolio-cards">${established.map(s => this.getServiceCardMarkup(s)).join('')}</div>

            <div class="portfolio-subheading">Exploratory Technologies</div>
            <div class="portfolio-cards">${exploratory.map(s => this.getServiceCardMarkup(s)).join('')}</div>

            <div class="portfolio-actions">
                <button type="button" class="portfolio-chip-btn js-open-menu" data-tab="contact">Discuss a Project</button>
                <button type="button" class="portfolio-chip-btn js-open-menu" data-tab="projects">See Real Projects</button>
            </div>
        `

        this.bindCommonActions(this.servicesContainer)
    }

    getContactBlockMarkup()
    {
        const { profile } = this.getState()
        const phoneHref = getPhoneHref(profile.phone)
        const githubUrl = sanitizeHref(profile.githubUrl)
        const linkedinUrl = sanitizeHref(profile.linkedinUrl)

        return /* html */`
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
            ${!this.game.isWebGLFallback ? `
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
                    this.game.modals?.open(target)
                }
                else if(type === 'teleport' && target && !this.game.isWebGLFallback)
                {
                    if(this.isReaderMode)
                        this.toggleReaderMode(false)
                    this.game.menu?.close()
                    this.game.player?.respawn(target, () =>
                    {
                        if(this.game.view)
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

        const currentIndex = projects.findIndex(item => item.slug === project.slug || item.id === project.id)
        const prevProject = projects[(currentIndex - 1 + projects.length) % projects.length]
        const nextProject = projects[(currentIndex + 1) % projects.length]
        const gallery = resolveProjectImages(project)
        const previewImage = gallery[0]?.url || null
        const liveUrl = sanitizeHref(project.liveUrl)
        const repoUrl = sanitizeHref(project.repoUrl)
        const docsUrl = sanitizeHref(project.docsUrl)
        const slug = escapeHtml(project.slug || project.id)

        this.projectModalContainer.innerHTML = /* html */`
            <div class="portfolio-card-top" style="padding-right: 48px;">
                <div>
                    <div class="title" style="margin-bottom: 4px;">${escapeHtml(project.title)}</div>
                    <p class="portfolio-section-note" style="margin-bottom: 0;">${escapeHtml(project.category)} &middot; Role: ${escapeHtml(project.role)}</p>
                </div>
                <span class="portfolio-status-tag ${getStatusClass(project.statusType)}">${escapeHtml(project.status)}</span>
            </div>

            ${previewImage ? `
                <div class="project-detail-preview">
                    <img src="${escapeHtml(previewImage)}" alt="${escapeHtml(project.coverImageAlt || project.title)}" />
                </div>
            ` : ''}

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
                ${repoUrl ? `<a class="portfolio-chip-btn" href="${escapeHtml(repoUrl)}" target="_blank" rel="noreferrer">Source Code</a>` : ''}
                ${docsUrl ? `<a class="portfolio-chip-btn" href="${escapeHtml(docsUrl)}" target="_blank" rel="noreferrer">Documentation</a>` : ''}
                <button type="button" class="portfolio-chip-btn js-open-projects-menu">Browse All ${projects.length} Projects</button>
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

        const browseBtn = this.projectModalContainer.querySelector('.js-open-projects-menu')
        if(browseBtn)
        {
            browseBtn.addEventListener('click', () =>
            {
                this.game.modals?.close()
                this.navigateToSection('projects')
            })
        }

        const contactBtn = this.projectModalContainer.querySelector('.js-open-contact-modal')
        if(contactBtn)
        {
            contactBtn.addEventListener('click', () =>
            {
                this.game.modals?.open('contact')
            })
        }

        this.game.modals?.open('project-detail')
    }

    disconnectScrollObserver()
    {
        if(this.sectionObserver)
        {
            this.sectionObserver.disconnect()
            this.sectionObserver = null
        }
    }

    setupReaderScrollObserver()
    {
        this.disconnectScrollObserver()
        if(!this.readerContainer || (!this.isReaderMode && !this.game.isWebGLFallback))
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
                if(PORTFOLIO_SECTIONS.includes(sectionId))
                {
                    this.updateClassicNavActive(sectionId)
                    this.recordDiscovery('section', sectionId)
                }
            }
        }, {
            root: this.readerContainer,
            threshold: [ 0.25, 0.55 ]
        })

        sections.forEach(section => this.sectionObserver.observe(section))
    }

    renderFooterMarkup()
    {
        const { profile } = this.getState()
        const year = new Date().getFullYear()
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

    renderCaseStudyView()
    {
        const project = this.activeCaseStudy
        if(this.caseStudyLoading && !project)
        {
            return /* html */`
                <div class="portfolio-reader-inner">
                    <section class="reader-section">
                        <h1>Loading case study...</h1>
                    </section>
                </div>
            `
        }

        if(!project)
            return this.renderNotFoundView()

        const gallery = resolveProjectImages(project)
        const heroImg = gallery[0] || null
        const liveUrl = sanitizeHref(project.liveUrl)
        const repoUrl = sanitizeHref(project.repoUrl)
        const docsUrl = sanitizeHref(project.docsUrl)
        const objectives = Array.isArray(project.objectives) ? project.objectives : []
        const implemented = Array.isArray(project.implementedFeatures) ? project.implementedFeatures : []
        const planned = Array.isArray(project.plannedFeatures) ? project.plannedFeatures : []

        return /* html */`
            <div class="portfolio-reader-inner case-study-page">
                <div class="case-study-topbar">
                    <a href="/projects" class="portfolio-chip-btn js-back-projects">&larr; Back to Projects</a>
                    ${!this.game.isWebGLFallback ? `<button type="button" class="portfolio-chip-btn is-subtle js-exit-reader">Enter 3D Driving World</button>` : ''}
                </div>

                <article class="reader-section case-study-hero">
                    <div class="portfolio-card-top">
                        <div>
                            <div class="portfolio-fullname">${escapeHtml(project.category)} ${project.projectDate ? `&middot; ${escapeHtml(project.projectDate)}` : ''}</div>
                            <h1 class="portfolio-displayname case-study-title">${escapeHtml(project.title)}</h1>
                            <div class="portfolio-role">Role: ${escapeHtml(project.role)}</div>
                        </div>
                        <span class="portfolio-status-tag ${getStatusClass(project.statusType)}">${escapeHtml(project.status)}</span>
                    </div>

                    ${heroImg ? `
                        <div class="case-study-hero-media">
                            <img src="${escapeHtml(heroImg.url)}" alt="${escapeHtml(heroImg.alt)}" />
                        </div>
                    ` : ''}

                    <div class="portfolio-tech-list">
                        ${(project.technologies || []).map(t => `<span class="portfolio-tech-item">${escapeHtml(t)}</span>`).join('')}
                    </div>

                    <div class="portfolio-actions">
                        ${liveUrl ? `<a class="portfolio-chip-btn is-primary" href="${escapeHtml(liveUrl)}" target="_blank" rel="noreferrer">Live Demo</a>` : ''}
                        ${repoUrl ? `<a class="portfolio-chip-btn" href="${escapeHtml(repoUrl)}" target="_blank" rel="noreferrer">Source Code</a>` : ''}
                        ${docsUrl ? `<a class="portfolio-chip-btn" href="${escapeHtml(docsUrl)}" target="_blank" rel="noreferrer">Documentation</a>` : ''}
                        <a href="/contact" class="portfolio-chip-btn js-footer-route" data-route="/contact">Discuss Similar Work</a>
                    </div>
                </article>

                <section class="reader-section">
                    <h2>Project Overview</h2>
                    <p class="text">${escapeHtml(project.overview)}</p>
                    ${project.problemSolved ? `
                        <div class="portfolio-subheading">Problem Solved</div>
                        <p class="text">${escapeHtml(project.problemSolved)}</p>
                    ` : ''}
                    ${objectives.length ? `
                        <div class="portfolio-subheading">Main Objectives</div>
                        <ul class="case-study-list">${objectives.map(o => `<li>${escapeHtml(o)}</li>`).join('')}</ul>
                    ` : ''}
                </section>

                <section class="reader-section">
                    <h2>Features &amp; Architecture</h2>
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
                    ${project.contribution ? `
                        <div class="portfolio-subheading">My Role &amp; Contribution</div>
                        <p class="text">${escapeHtml(project.contribution)}</p>
                    ` : ''}
                    <div class="portfolio-subheading">Technical Implementation</div>
                    <p class="text">${escapeHtml(project.implementationDetails)}</p>
                    ${project.challenges ? `
                        <div class="portfolio-subheading">Challenges</div>
                        <p class="text">${escapeHtml(project.challenges)}</p>
                    ` : ''}
                    ${project.solutions ? `
                        <div class="portfolio-subheading">Engineering Solutions</div>
                        <p class="text">${escapeHtml(project.solutions)}</p>
                    ` : ''}
                    ${project.results ? `
                        <div class="portfolio-subheading">Outcomes &amp; Results</div>
                        <p class="text">${escapeHtml(project.results)}</p>
                    ` : ''}
                </section>

                ${gallery.length > 0 ? `
                    <section class="reader-section">
                        <h2>Screenshots &amp; Visual Gallery</h2>
                        <div class="case-study-gallery">
                            ${gallery.map((img, idx) => /* html */`
                                <button type="button" class="case-study-thumb js-open-lightbox" data-img-index="${idx}" aria-label="Enlarge ${escapeHtml(img.alt)}">
                                    <img src="${escapeHtml(img.url)}" alt="${escapeHtml(img.alt)}" loading="lazy" />
                                    ${img.caption ? `<span class="case-study-caption">${escapeHtml(img.caption)}</span>` : ''}
                                </button>
                            `).join('')}
                        </div>
                    </section>
                ` : ''}

                ${this.relatedCaseStudies.length ? `
                    <section class="reader-section">
                        <h2>Related Projects</h2>
                        <div class="reader-cards-grid">
                            ${this.renderProjectCardsMarkup(this.relatedCaseStudies, { isReader: true })}
                        </div>
                    </section>
                ` : ''}

                ${this.renderFooterMarkup()}
            </div>
            ${this.lightboxImage ? `
                <div class="case-study-lightbox js-lightbox-backdrop" role="dialog" aria-modal="true" aria-label="Image preview">
                    <div class="case-study-lightbox-inner">
                        <button type="button" class="portfolio-chip-btn js-close-lightbox">Close &times;</button>
                        <img src="${escapeHtml(this.lightboxImage.url)}" alt="${escapeHtml(this.lightboxImage.alt)}" />
                        ${this.lightboxImage.caption ? `<p class="text text-small">${escapeHtml(this.lightboxImage.caption)}</p>` : ''}
                    </div>
                </div>
            ` : ''}
        `
    }

    renderNotFoundView()
    {
        return /* html */`
            <div class="portfolio-reader-inner">
                <section class="reader-section not-found-section">
                    <div class="portfolio-fullname">HTTP 404</div>
                    <h1>Page Not Found</h1>
                    <p class="text">The requested portfolio route or project case study does not exist or is currently unpublished.</p>
                    <div class="portfolio-actions">
                        <a href="/" class="portfolio-chip-btn is-primary js-footer-route" data-route="/">Portfolio Home</a>
                        <a href="/projects" class="portfolio-chip-btn js-footer-route" data-route="/projects">Browse Projects</a>
                        ${!this.game.isWebGLFallback ? `<button type="button" class="portfolio-chip-btn js-exit-reader">Enter 3D Driving World</button>` : ''}
                    </div>
                </section>
                ${this.renderFooterMarkup()}
            </div>
        `
    }

    renderAdminView()
    {
        return /* html */`
            <div class="portfolio-reader-inner admin-shell-inner">
                <div class="case-study-topbar">
                    <a href="/" class="portfolio-chip-btn js-footer-route" data-route="/">&larr; Back to Portfolio</a>
                    ${!this.game.isWebGLFallback ? `<button type="button" class="portfolio-chip-btn is-subtle js-exit-reader">Return to 3D World</button>` : ''}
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
            this.bindLightboxHandlers()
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
        const visibility = profile.sectionVisibility || {
            about: true,
            projects: true,
            skills: true,
            journey: true,
            services: true,
            contact: true,
            world3d: true
        }
        const resumeUrl = sanitizeHref(profile.resumeUrl)
        const githubUrl = sanitizeHref(profile.githubUrl)
        const linkedinUrl = sanitizeHref(profile.linkedinUrl)
        const featuredProjects = projects.filter(p => p.featured).slice(0, 4)

        const bannerNote = this.game.isWebGLFallback
            ? '3D hardware acceleration is unavailable in this environment — viewing full classic portfolio website.'
            : 'Classic Portfolio Website — synced live with the interactive 3D driving world.'

        const established = services.filter(service => service.tier === 'established')
        const exploratory = services.filter(service => service.tier === 'exploratory')

        this.readerContainer.innerHTML = /* html */`
            <div class="portfolio-reader-inner">
                <div class="reader-banner">
                    <div>
                        <strong>${escapeHtml(profile.displayName)}</strong> &middot; ${escapeHtml(profile.title)}
                        <div class="portfolio-section-note" style="margin-bottom: 0; margin-top: 2px;">${escapeHtml(bannerNote)}</div>
                    </div>
                    ${!this.game.isWebGLFallback && visibility.world3d ? `<button type="button" class="portfolio-chip-btn is-primary js-exit-reader">Enter 3D Driving World</button>` : ''}
                </div>

                <section id="reader-home" class="reader-section reader-hero" aria-labelledby="reader-hero-heading">
                    <div class="portfolio-profile-header">
                        ${this.getAvatarMarkup()}
                        <div class="portfolio-profile-meta">
                            <div class="portfolio-fullname">${escapeHtml(profile.fullName)}</div>
                            <h1 id="reader-hero-heading" class="portfolio-displayname">${escapeHtml(profile.displayName)}</h1>
                            <div class="portfolio-role">${escapeHtml(profile.title)}</div>
                            <p class="portfolio-section-note" style="margin-top: 6px; margin-bottom: 0;">
                                ${escapeHtml(profile.educationLabel)} &middot; ${escapeHtml(profile.experienceRole)} &middot; ${escapeHtml(profile.location)}
                            </p>
                        </div>
                    </div>
                    <div class="portfolio-actions" style="margin-bottom: 8px;">
                        <button type="button" class="portfolio-chip-btn is-primary js-scroll-section" data-tab="projects">View Projects</button>
                        <button type="button" class="portfolio-chip-btn js-scroll-section" data-tab="contact">Contact Me</button>
                        ${resumeUrl ? `<a class="portfolio-chip-btn" href="${escapeHtml(resumeUrl)}" target="_blank" rel="noreferrer" download>Download CV</a>` : ''}
                        ${githubUrl ? `<a class="portfolio-chip-btn is-subtle" href="${escapeHtml(githubUrl)}" target="_blank" rel="noreferrer">GitHub</a>` : ''}
                        ${linkedinUrl ? `<a class="portfolio-chip-btn is-subtle" href="${escapeHtml(linkedinUrl)}" target="_blank" rel="noreferrer">LinkedIn</a>` : ''}
                        ${!this.game.isWebGLFallback && visibility.world3d ? `<button type="button" class="portfolio-chip-btn is-subtle js-exit-reader">Enter 3D Driving Experience</button>` : ''}
                    </div>
                </section>

                ${visibility.about !== false ? `
                    <section id="reader-about" class="reader-section" aria-labelledby="reader-about-heading">
                        <h2 id="reader-about-heading">About Sanjaya</h2>
                        ${this.getFactsGridMarkup()}
                        ${(profile.introduction || []).map(p => `<p class="text">${escapeHtml(p)}</p>`).join('')}
                        <div class="js-discovery-slot">${this.getDiscoveryMarkup()}</div>
                    </section>
                ` : ''}

                ${featuredProjects.length && visibility.projects !== false ? `
                    <section class="reader-section" aria-labelledby="reader-featured-heading">
                        <h2 id="reader-featured-heading">Featured Work</h2>
                        <div class="reader-cards-grid">${this.renderProjectCardsMarkup(featuredProjects, { isReader: true })}</div>
                    </section>
                ` : ''}

                ${visibility.projects !== false ? `<section id="reader-projects" class="reader-section js-reader-projects-mount" aria-labelledby="reader-projects-heading"></section>` : ''}

                ${visibility.skills !== false ? `<section id="reader-skills" class="reader-section js-reader-skills-mount" aria-labelledby="reader-skills-heading"></section>` : ''}

                ${visibility.journey !== false ? `
                    <section id="reader-journey" class="reader-section" aria-labelledby="reader-journey-heading">
                        <h2 id="reader-journey-heading">Journey Timeline</h2>
                        <p class="portfolio-section-note">Verified educational and professional milestones for ${escapeHtml(profile.shortName)}.</p>
                        <div class="portfolio-timeline">${this.getTimelineMarkup()}</div>
                    </section>
                ` : ''}

                ${visibility.services !== false ? `
                    <section id="reader-services" class="reader-section" aria-labelledby="reader-services-heading">
                        <h2 id="reader-services-heading">Services (${services.length})</h2>
                        <div class="portfolio-subheading" style="margin-top: 0;">Established Services</div>
                        <div class="reader-cards-grid" style="margin-bottom: 12px;">${established.map(s => this.getServiceCardMarkup(s)).join('')}</div>
                        <div class="portfolio-subheading">Exploratory Technologies</div>
                        <div class="reader-cards-grid">${exploratory.map(s => this.getServiceCardMarkup(s)).join('')}</div>
                    </section>
                ` : ''}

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
            <button type="button" class="reader-back-to-top js-back-to-top" aria-label="Back to top">&uarr; Top</button>
        `

        const projectsMount = this.readerContainer.querySelector('.js-reader-projects-mount')
        const skillsMount = this.readerContainer.querySelector('.js-reader-skills-mount')
        const guideMount = this.readerContainer.querySelector('.js-reader-guide-mount')

        this.renderProjectsInto(projectsMount, { isReader: true })
        this.renderSkillsInto(skillsMount, { isReader: true })
        this.renderQuickGuideInto(guideMount, { isReader: true })

        this.bindProjectDetailButtons(this.readerContainer)
        this.bindCopyButtons(this.readerContainer)
        this.bindContactForm(this.readerContainer)
        this.bindCommonActions(this.readerContainer)
        this.bindReaderUtilityHandlers()
        this.setupReaderScrollObserver()
    }

    bindLightboxHandlers()
    {
        const gallery = resolveProjectImages(this.activeCaseStudy)
        for(const btn of this.readerContainer.querySelectorAll('.js-open-lightbox'))
        {
            btn.addEventListener('click', () =>
            {
                const idx = Number(btn.dataset.imgIndex || 0)
                this.lightboxImage = gallery[idx] || null
                this.renderAccessibleReader()
            })
        }

        const closeBtn = this.readerContainer.querySelector('.js-close-lightbox')
        const backdrop = this.readerContainer.querySelector('.js-lightbox-backdrop')
        if(closeBtn)
        {
            closeBtn.addEventListener('click', () =>
            {
                this.lightboxImage = null
                this.renderAccessibleReader()
            })
        }
        if(backdrop)
        {
            backdrop.addEventListener('click', (event) =>
            {
                if(event.target === backdrop)
                {
                    this.lightboxImage = null
                    this.renderAccessibleReader()
                }
            })
        }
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

        const topBtn = this.readerContainer.querySelector('.js-back-to-top')
        if(topBtn)
        {
            const onScroll = () =>
            {
                topBtn.classList.toggle('is-visible', this.readerContainer.scrollTop > 380)
            }
            this.readerContainer.addEventListener('scroll', onScroll, { passive: true })
            topBtn.addEventListener('click', () =>
            {
                this.readerContainer.scrollTo({
                    top: 0,
                    behavior: this.game.quality?.reducedMotion ? 'auto' : 'smooth'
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
                    this.game.menu?.close()
                    this.game.player?.respawn(respawnName, () =>
                    {
                        if(this.game.view)
                            this.game.view.focusPoint.isTracking = true
                    })
                }
            })
        }
    }
}
