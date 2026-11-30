import { Game } from './Game.js'
import profileData from '../data/profile.js'
import projectsData from '../data/projects.js'
import skillsData from '../data/skills.js'
import journeyData from '../data/journey.js'
import servicesData from '../data/services.js'
import quickGuideData from '../data/quickGuide.js'

const DISCOVERY_STORAGE_KEY = 'sanjaya_portfolio_discovery_v1'
const PORTFOLIO_SECTIONS = [ 'home', 'projects', 'skills', 'journey', 'services', 'contact' ]
const WEBSITE_SECTIONS = [ 'home', 'about', 'projects', 'skills', 'journey', 'services', 'contact', 'guide' ]
const GALLERY_CATEGORIES = [ 'all', 'Web', 'Mobile', 'Coursework', 'Client Work', 'Hardware' ]
const PROJECT_STATUSES = [
    { id: 'all', label: 'All Statuses' },
    { id: 'Client work', label: 'Client work' },
    { id: 'Personal project', label: 'Personal project' },
    { id: 'In development', label: 'In development' },
    { id: 'Coursework', label: 'Coursework' },
    { id: 'Prototype / Design', label: 'Prototype / Design' },
    { id: 'Electronics prototype', label: 'Electronics prototype' }
]

function escapeHtml(value)
{
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
}

function getStatusClass(statusType)
{
    if(statusType === 'client')
        return 'is-client'
    if(statusType === 'personal')
        return 'is-personal'
    if(statusType === 'prototype')
        return 'is-exploratory'
    return ''
}

export class PortfolioUI
{
    constructor()
    {
        this.game = Game.getInstance()
        this.activeProjectFilter = 'all'
        this.activeStatusFilter = 'all'
        this.featuredOnly = false
        this.projectSearchQuery = ''
        this.activeSkillCategory = 'all'
        this.selectedSkillName = null
        this.guideSearchQuery = ''
        this.openGuideIds = new Set([ quickGuideData[0]?.id ])
        this.isReaderMode = false
        this.activeWebsiteSection = 'home'
        this.activeModalProjectId = null
        this.activeModalImageIndex = 0
        this.isHandlingPopState = false
        this.scrollSpyRaf = null

        this.discovery = this.loadDiscovery()

        this.classicNav = document.querySelector('.js-classic-nav')
        this.classicNavMenu = document.querySelector('.js-classic-nav-menu')
        this.mobileNavToggleBtn = document.querySelector('.js-mobile-nav-toggle')
        this.readerToggleBtn = document.querySelector('.js-reader-toggle')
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
        this.bindHistoryNavigation()
        this.bindScrollSpy()
        this.renderAll()
        this.applyInitialHashRoute()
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
            this.renderDiscoverySlots()
        }
    }

    enableFallbackMode()
    {
        this.isReaderMode = true
        this.renderAccessibleReader()
        this.updateClassicNavActive(this.activeWebsiteSection)
    }

    pushHistoryRoute(hashValue, statePayload = {})
    {
        if(this.isHandlingPopState)
            return

        const nextHash = hashValue ? `#${hashValue.replace(/^#/, '')}` : '#world'
        if(window.location.hash === nextHash)
            return

        try
        {
            window.history.pushState(
                { portfolioRoute: nextHash, ...statePayload },
                '',
                nextHash
            )
        }
        catch
        {
            // Ignore sandboxed history restrictions
        }
    }

    bindHistoryNavigation()
    {
        window.addEventListener('popstate', () =>
        {
            this.isHandlingPopState = true
            try
            {
                this.applyHashRoute(window.location.hash)
            }
            finally
            {
                this.isHandlingPopState = false
            }
        })

        this.game.modals?.events.on('close', () =>
        {
            if(!this.isHandlingPopState && window.location.hash.startsWith('#project/'))
            {
                const fallbackRoute = (this.isReaderMode || this.game.isWebGLFallback)
                    ? (this.activeWebsiteSection || 'projects')
                    : 'world'
                this.pushHistoryRoute(fallbackRoute, { reader: this.isReaderMode })
            }
        })
    }

    applyInitialHashRoute()
    {
        const hash = window.location.hash
        if(!hash || /skip/i.test(hash))
            return

        this.isHandlingPopState = true
        try
        {
            this.applyHashRoute(hash)
        }
        finally
        {
            this.isHandlingPopState = false
        }
    }

    applyHashRoute(rawHash)
    {
        const cleaned = String(rawHash || '').replace(/^#/, '').trim()
        if(!cleaned || cleaned === 'world' || /skip/i.test(cleaned))
        {
            if(this.game.modals?.state === 1 || this.game.modals?.state === 2)
                this.game.modals.close()
            if(this.game.menu?.state === 1 || this.game.menu?.state === 2)
                this.game.menu.close()
            if(this.isReaderMode && !this.game.isWebGLFallback)
                this.toggleReaderMode(false, { recordHistory: false })
            return
        }

        if(cleaned.startsWith('project/'))
        {
            const projectId = cleaned.slice('project/'.length)
            const project = projectsData.find(item => item.id === projectId)
            if(project)
            {
                this.openProjectDetail(project, { recordHistory: false })
                return
            }
        }

        if(cleaned === 'website' || cleaned === 'reader' || cleaned === 'accessible-portfolio')
        {
            if(!this.isReaderMode && !this.game.isWebGLFallback)
                this.toggleReaderMode(true, { recordHistory: false })
            return
        }

        if(WEBSITE_SECTIONS.includes(cleaned))
        {
            if(!this.isReaderMode && !this.game.isWebGLFallback)
                this.toggleReaderMode(true, { recordHistory: false })
            this.scrollToWebsiteSection(cleaned, { instant: true, recordHistory: false })
        }
    }

    toggleReaderMode(forceState = null, options = {})
    {
        const { recordHistory = true } = options
        const next = forceState !== null ? forceState : !this.isReaderMode
        this.isReaderMode = Boolean(next)
        document.documentElement.classList.toggle('is-portfolio-reader', this.isReaderMode)
        this.closeMobileNav()

        if(this.readerToggleBtn)
        {
            this.readerToggleBtn.classList.toggle('is-active', this.isReaderMode)
            this.readerToggleBtn.setAttribute('aria-pressed', String(this.isReaderMode))
            this.readerToggleBtn.textContent = this.isReaderMode ? '3D World' : 'Website View'
        }

        if(this.isReaderMode)
        {
            if(this.game.menu?.state === 1 || this.game.menu?.state === 2)
                this.game.menu.close()
            if(this.game.modals?.state === 1 || this.game.modals?.state === 2)
                this.game.modals.close()
            this.renderAccessibleReader()
            this.updateClassicNavActive(this.activeWebsiteSection || 'home')
            if(recordHistory)
                this.pushHistoryRoute(this.activeWebsiteSection || 'website', { reader: true })
        }
        else
        {
            this.updateClassicNavActive(null)
            if(recordHistory)
                this.pushHistoryRoute('world', { reader: false })
        }
    }

    scrollToWebsiteSection(sectionName, options = {})
    {
        const { instant = false, recordHistory = true } = options
        const resolved = WEBSITE_SECTIONS.includes(sectionName) ? sectionName : 'home'
        this.activeWebsiteSection = resolved
        const discoveryKey = resolved === 'about' ? 'home' : resolved
        this.recordDiscovery('section', discoveryKey)
        this.updateClassicNavActive(resolved)

        const targetEl = this.readerContainer?.querySelector(`#reader-${resolved}`)
        if(targetEl)
        {
            targetEl.scrollIntoView({
                behavior: (instant || this.game.quality?.reducedMotion) ? 'auto' : 'smooth',
                block: 'start'
            })
        }

        if(recordHistory)
            this.pushHistoryRoute(resolved, { reader: true, section: resolved })
    }

    navigateToSection(tabName, options = {})
    {
        const { recordHistory = true } = options
        let updatedFilters = false

        if(options.filter)
        {
            this.activeProjectFilter = options.filter
            if(typeof options.query === 'string')
                this.projectSearchQuery = options.query
            updatedFilters = true
        }

        if(options.status)
        {
            this.activeStatusFilter = options.status
            updatedFilters = true
        }

        if(updatedFilters)
            this.renderProjectsSections()

        if(options.category && tabName === 'skills')
        {
            this.activeSkillCategory = options.category
            this.recordDiscovery('skillCategory', options.category)
            this.renderSkillsSections()
        }

        this.closeMobileNav()

        if(this.isReaderMode || this.game.isWebGLFallback)
        {
            this.scrollToWebsiteSection(tabName, { recordHistory })
            return
        }

        const menuTab = tabName === 'about' ? 'home' : tabName
        this.game.menu?.open(menuTab)
    }

    toggleMobileNav(forceOpen = null)
    {
        if(!this.classicNavMenu || !this.mobileNavToggleBtn)
            return

        const nextOpen = forceOpen !== null ? Boolean(forceOpen) : !this.classicNavMenu.classList.contains('is-mobile-open')
        this.classicNavMenu.classList.toggle('is-mobile-open', nextOpen)
        this.mobileNavToggleBtn.setAttribute('aria-expanded', String(nextOpen))
        this.mobileNavToggleBtn.classList.toggle('is-active', nextOpen)
    }

    closeMobileNav()
    {
        if(!this.classicNavMenu || !this.mobileNavToggleBtn)
            return
        this.classicNavMenu.classList.remove('is-mobile-open')
        this.mobileNavToggleBtn.setAttribute('aria-expanded', 'false')
        this.mobileNavToggleBtn.classList.remove('is-active')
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

        if(this.mobileNavToggleBtn)
        {
            this.mobileNavToggleBtn.addEventListener('click', (event) =>
            {
                event.stopPropagation()
                this.toggleMobileNav()
            })

            document.addEventListener('click', (event) =>
            {
                if(this.classicNav && !this.classicNav.contains(event.target))
                    this.closeMobileNav()
            })

            document.addEventListener('keydown', (event) =>
            {
                if(event.key === 'Escape')
                    this.closeMobileNav()
            })
        }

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

    bindScrollSpy()
    {
        if(!this.readerContainer)
            return

        const updateFromScroll = () =>
        {
            this.scrollSpyRaf = null
            if(!this.isReaderMode && !this.game.isWebGLFallback)
                return

            const sections = [ ...this.readerContainer.querySelectorAll('[data-website-section]') ]
            if(!sections.length)
                return

            const threshold = 150
            let currentId = sections[0].dataset.websiteSection

            for(const section of sections)
            {
                const rect = section.getBoundingClientRect()
                if(rect.top <= threshold)
                    currentId = section.dataset.websiteSection
            }

            if(currentId && currentId !== this.activeWebsiteSection)
            {
                this.activeWebsiteSection = currentId
                this.updateClassicNavActive(currentId)
                const discoveryKey = currentId === 'about' ? 'home' : currentId
                this.recordDiscovery('section', discoveryKey)
            }
        }

        this.readerContainer.addEventListener('scroll', () =>
        {
            if(this.scrollSpyRaf === null)
                this.scrollSpyRaf = requestAnimationFrame(updateFromScroll)
        }, { passive: true })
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

    getDiscoveryMarkup()
    {
        const featuredTarget = projectsData.filter(p => p.featured).length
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
                label: `Skill Categories (${this.discovery.skillCategories.length}/${skillsData.length})`,
                done: this.discovery.skillCategories.length >= skillsData.length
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

    renderDiscoverySlots()
    {
        for(const root of [ this.homeContainer, this.readerContainer ])
        {
            const slot = root?.querySelector('.js-discovery-slot')
            if(slot)
                slot.innerHTML = this.getDiscoveryMarkup()
        }
    }

    renderProfileVisual(variant = 'drawer')
    {
        if(profileData.profileImage?.available && profileData.profileImage?.path)
        {
            return `<img src="${escapeHtml(profileData.profileImage.path)}" alt="${escapeHtml(profileData.profileImage.alt)}" />`
        }

        if(variant === 'hero')
        {
            return /* html */`
                <div class="hero-portrait-placeholder" aria-label="${escapeHtml(profileData.displayName)} editorial profile emblem">
                    <div class="portrait-grid-lines" aria-hidden="true"></div>
                    <div class="portrait-monogram">SL</div>
                    <div class="portrait-caption">
                        <strong>${escapeHtml(profileData.fullName)}</strong>
                        <span>${escapeHtml(profileData.education.institution)} &middot; ${escapeHtml(profileData.education.period)}</span>
                        <span>${escapeHtml(profileData.location)} &middot; ${escapeHtml(profileData.languages.join(' / '))}</span>
                    </div>
                </div>
            `
        }

        return `<span class="portfolio-avatar-fallback" aria-label="${escapeHtml(profileData.displayName)}">SL</span>`
    }

    renderHome()
    {
        if(!this.homeContainer)
            return

        const introHtml = profileData.introduction
            .map(paragraph => `<p class="text">${escapeHtml(paragraph)}</p>`)
            .join('')

        this.homeContainer.innerHTML = /* html */`
            <div class="portfolio-profile-header">
                <div class="portfolio-avatar">
                    ${this.renderProfileVisual('drawer')}
                </div>
                <div class="portfolio-profile-meta">
                    <div class="portfolio-fullname">${escapeHtml(profileData.fullName)}</div>
                    <h1 class="portfolio-displayname">${escapeHtml(profileData.displayName)}</h1>
                    <div class="portfolio-role">${escapeHtml(profileData.title)}</div>
                </div>
            </div>

            <div class="portfolio-facts-grid">
                <div class="portfolio-fact">
                    <span class="label">Education</span>
                    <span class="value">${escapeHtml(profileData.education.label)}</span>
                </div>
                <div class="portfolio-fact">
                    <span class="label">Location</span>
                    <span class="value">${escapeHtml(profileData.location)}</span>
                </div>
                <div class="portfolio-fact">
                    <span class="label">Experience</span>
                    <span class="value">${escapeHtml(profileData.experience.role)}</span>
                </div>
                <div class="portfolio-fact">
                    <span class="label">Languages</span>
                    <span class="value">${escapeHtml(profileData.languages.join(' & '))}</span>
                </div>
            </div>

            ${introHtml}

            <div class="js-discovery-slot">${this.getDiscoveryMarkup()}</div>

            <div class="portfolio-actions">
                <button type="button" class="portfolio-chip-btn js-open-menu" data-tab="projects">Browse 11 Projects</button>
                <button type="button" class="portfolio-chip-btn js-open-menu" data-tab="skills">Skills Explorer</button>
                <button type="button" class="portfolio-chip-btn js-open-menu" data-tab="guide">10-Q Quick Guide</button>
                <button type="button" class="portfolio-chip-btn js-open-menu" data-tab="contact">Direct Contact</button>
                ${!this.game.isWebGLFallback ? `<button type="button" class="portfolio-chip-btn js-switch-website">Open Website View</button>` : ''}
                ${!this.game.isWebGLFallback ? `<button type="button" class="portfolio-chip-btn js-teleport" data-respawn="projects">Drive to Projects</button>` : ''}
            </div>

            <div>
                <button type="button" class="portfolio-easter-egg-trigger js-easter-egg-btn">
                    ${this.discovery.easterEgg ? '✓ Hidden Signal decoded: Built from scratch data + curiosity (Anuradhapura, LK)' : '&gt; signal::0x534C — inspect hidden portfolio note'}
                </button>
            </div>
        `

        this.bindCommonActions(this.homeContainer)
        this.bindEasterEgg(this.homeContainer)
    }

    bindEasterEgg(root)
    {
        const eggBtn = root?.querySelector('.js-easter-egg-btn')
        if(eggBtn)
        {
            eggBtn.addEventListener('click', () =>
            {
                this.recordDiscovery('easterEgg')
                for(const el of document.querySelectorAll('.js-easter-egg-btn'))
                    el.textContent = '✓ Hidden Signal decoded: Built from scratch data + curiosity (Anuradhapura, LK)'
            })
        }
    }

    getFilteredProjects()
    {
        const q = this.projectSearchQuery.trim().toLowerCase()

        return projectsData.filter(project =>
        {
            const matchesCategory = this.activeProjectFilter === 'all'
                || (project.galleryCategories || []).includes(this.activeProjectFilter)
            if(!matchesCategory)
                return false

            const matchesStatus = this.activeStatusFilter === 'all'
                || project.status === this.activeStatusFilter
            if(!matchesStatus)
                return false

            if(this.featuredOnly && !project.featured)
                return false

            if(!q)
                return true

            const haystack = [
                project.title,
                project.category,
                project.status,
                project.role,
                project.overview,
                ...project.technologies,
                ...(project.galleryCategories || []),
                ...project.implementedFeatures
            ].join(' ').toLowerCase()

            return haystack.includes(q)
        })
    }

    renderProjectCardsMarkup(projectsList)
    {
        if(!projectsList.length)
        {
            return /* html */`
                <div class="portfolio-card">
                    <div class="portfolio-card-title">No matching projects</div>
                    <p class="portfolio-card-desc">Try clearing search keywords or resetting filters to view all ${projectsData.length} projects.</p>
                </div>
            `
        }

        return projectsList
            .map(project =>
            {
                const thumbSrc = project.images?.[0] ? `projects/images/${project.images[0]}` : null
                const techSummary = project.technologies.join(' · ')
                return /* html */`
                    <article class="portfolio-card">
                        <div class="portfolio-card-grid">
                            ${thumbSrc ? `
                                <div class="portfolio-card-thumb">
                                    <img src="${escapeHtml(thumbSrc)}" alt="${escapeHtml(project.title)} preview" loading="lazy" />
                                </div>
                            ` : ''}
                            <div class="portfolio-card-body">
                                <div class="portfolio-card-top">
                                    <div class="portfolio-card-title">${escapeHtml(project.title)}</div>
                                    <span class="portfolio-status-label ${getStatusClass(project.statusType)}">${escapeHtml(project.status)}</span>
                                </div>
                                <div class="portfolio-card-meta-line">
                                    <span>${escapeHtml(project.category)}</span>
                                    ${project.featured ? '<span>&middot; Featured</span>' : ''}
                                </div>
                                <div class="portfolio-card-desc">${escapeHtml(project.overview)}</div>
                                <div class="portfolio-tech-inline">${escapeHtml(techSummary)}</div>
                                <div class="portfolio-actions">
                                    <button type="button" class="portfolio-chip-btn js-open-project" data-id="${escapeHtml(project.id)}">View Details</button>
                                </div>
                            </div>
                        </div>
                    </article>
                `
            })
            .join('')
    }

    getProjectsSectionInnerMarkup(options = {})
    {
        const { isWebsite = false } = options
        const featuredCount = projectsData.filter(p => p.featured).length
        const filters = GALLERY_CATEGORIES.map(categoryId =>
        {
            const count = categoryId === 'all'
                ? projectsData.length
                : projectsData.filter(p => (p.galleryCategories || []).includes(categoryId)).length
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

        const statusOptionsHtml = PROJECT_STATUSES
            .map(statusObj => /* html */`
                <option value="${escapeHtml(statusObj.id)}" ${this.activeStatusFilter === statusObj.id ? 'selected' : ''}>
                    ${escapeHtml(statusObj.label)}
                </option>
            `)
            .join('')

        const filteredProjects = this.getFilteredProjects()

        return /* html */`
            ${isWebsite
                ? `<div class="reader-section-head">
                        <span class="reader-kicker">Selected &amp; Complete Body of Work</span>
                        <h2 id="reader-projects-heading">Projects (${projectsData.length})</h2>
                    </div>`
                : `<div class="title">Projects (${projectsData.length})</div>`
            }
            <p class="portfolio-section-note">
                All 11 actual projects across Web, Mobile, Coursework, Client Work, and Hardware. Previews show architectural and interface overviews.
            </p>
            <div class="portfolio-search-row">
                <input
                    type="search"
                    class="portfolio-search-input js-project-search"
                    placeholder="Search projects, technologies, roles..."
                    aria-label="Search projects"
                    value="${escapeHtml(this.projectSearchQuery)}"
                />
                <select class="portfolio-status-select js-project-status-select" aria-label="Filter projects by status">
                    ${statusOptionsHtml}
                </select>
                <button
                    type="button"
                    class="portfolio-chip-btn is-subtle js-project-featured-toggle ${this.featuredOnly ? 'is-active' : ''}"
                    aria-pressed="${String(this.featuredOnly)}"
                >Featured (${featuredCount})</button>
                <button type="button" class="portfolio-chip-btn is-subtle js-project-clear">Reset</button>
            </div>
            <div class="portfolio-filter-row" role="group" aria-label="Filter projects by category">${filterButtonsHtml}</div>
            <div class="portfolio-result-count js-project-count" aria-live="polite">Showing ${filteredProjects.length} of ${projectsData.length} projects</div>
            <div class="${isWebsite ? 'reader-cards-grid js-project-results' : 'portfolio-cards js-project-results'}">${this.renderProjectCardsMarkup(filteredProjects)}</div>
        `
    }

    bindProjectsInteractions(root, options = {})
    {
        if(!root)
            return

        const searchInput = root.querySelector('.js-project-search')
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
                this.syncProjectResultsAcrossContainers(root)
            })
        }

        const statusSelect = root.querySelector('.js-project-status-select')
        if(statusSelect)
        {
            statusSelect.addEventListener('change', () =>
            {
                this.activeStatusFilter = statusSelect.value || 'all'
                this.renderProjectsSections()
            })
        }

        const featuredBtn = root.querySelector('.js-project-featured-toggle')
        if(featuredBtn)
        {
            featuredBtn.addEventListener('click', () =>
            {
                this.featuredOnly = !this.featuredOnly
                this.renderProjectsSections()
            })
        }

        const clearBtn = root.querySelector('.js-project-clear')
        if(clearBtn)
        {
            clearBtn.addEventListener('click', () =>
            {
                this.activeProjectFilter = 'all'
                this.activeStatusFilter = 'all'
                this.featuredOnly = false
                this.projectSearchQuery = ''
                this.renderProjectsSections()
            })
        }

        for(const button of root.querySelectorAll('.js-project-filter'))
        {
            button.addEventListener('click', () =>
            {
                this.activeProjectFilter = button.dataset.filter || 'all'
                this.renderProjectsSections()
            })
        }

        this.bindProjectDetailButtons(root, options)
    }

    syncProjectResultsAcrossContainers(sourceRoot = null)
    {
        const filteredProjects = this.getFilteredProjects()
        const containers = [
            this.projectsContainer,
            this.readerContainer?.querySelector('#reader-projects')
        ].filter(Boolean)

        for(const container of containers)
        {
            const input = container.querySelector('.js-project-search')
            if(input && container !== sourceRoot && input.value !== this.projectSearchQuery)
                input.value = this.projectSearchQuery

            const countEl = container.querySelector('.js-project-count')
            const resultsEl = container.querySelector('.js-project-results')
            if(countEl)
                countEl.textContent = `Showing ${filteredProjects.length} of ${projectsData.length} projects`
            if(resultsEl)
            {
                resultsEl.innerHTML = this.renderProjectCardsMarkup(filteredProjects)
                this.bindProjectDetailButtons(resultsEl)
            }
        }
    }

    renderProjects()
    {
        if(!this.projectsContainer)
            return

        this.projectsContainer.innerHTML = this.getProjectsSectionInnerMarkup({ isWebsite: false })
        this.bindProjectsInteractions(this.projectsContainer)
    }

    renderProjectsSections()
    {
        this.renderProjects()
        const websiteProjects = this.readerContainer?.querySelector('#reader-projects')
        if(websiteProjects)
        {
            websiteProjects.innerHTML = this.getProjectsSectionInnerMarkup({ isWebsite: true })
            this.bindProjectsInteractions(websiteProjects)
        }
    }

    bindProjectDetailButtons(root)
    {
        for(const button of root.querySelectorAll('.js-open-project'))
        {
            button.addEventListener('click', () =>
            {
                const project = projectsData.find(item => item.id === button.dataset.id)
                if(project)
                    this.openProjectDetail(project)
            })
        }
    }

    findSkillMatches(skillName)
    {
        const normalized = skillName.toLowerCase()
        const matchedProjects = projectsData.filter(project =>
            project.technologies.some(tech =>
            {
                const t = tech.toLowerCase()
                return t === normalized || t.includes(normalized) || normalized.includes(t)
            })
        )
        const matchedServices = servicesData.filter(service =>
            service.technologies.some(tech =>
            {
                const t = tech.toLowerCase()
                return t === normalized || t.includes(normalized) || normalized.includes(t)
            })
        )
        return { matchedProjects, matchedServices }
    }

    getSkillsSectionInnerMarkup(options = {})
    {
        const { isWebsite = false } = options
        const totalSkills = skillsData.reduce((sum, group) => sum + group.skills.length, 0)

        const categoryFiltersHtml = [
            `<button type="button" class="portfolio-chip-btn js-skill-cat-btn ${this.activeSkillCategory === 'all' ? 'is-active' : ''}" data-category="all">All 5 Categories (${totalSkills})</button>`,
            ...skillsData.map(group => /* html */`
                <button
                    type="button"
                    class="portfolio-chip-btn js-skill-cat-btn ${this.activeSkillCategory === group.id ? 'is-active' : ''}"
                    data-category="${escapeHtml(group.id)}"
                >${escapeHtml(group.category)} (${group.skills.length})</button>
            `)
        ].join('')

        const visibleGroups = this.activeSkillCategory === 'all'
            ? skillsData
            : skillsData.filter(group => group.id === this.activeSkillCategory)

        const categoriesHtml = visibleGroups
            .map(group => /* html */`
                <div class="portfolio-card">
                    <div class="portfolio-card-top">
                        <div class="portfolio-card-title">${escapeHtml(group.category)}</div>
                        <span class="portfolio-status-label">${group.skills.length} skills</span>
                    </div>
                    <div class="portfolio-card-desc">${escapeHtml(group.summary)}</div>
                    <div class="skills-tech-grid">
                        ${group.skills.map(skill =>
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
                        ${matchedProjects.map(p => `<button type="button" class="portfolio-chip-btn js-open-project" data-id="${escapeHtml(p.id)}">${escapeHtml(p.title)}</button>`).join('')}
                        ${matchedServices.length ? `<button type="button" class="portfolio-chip-btn is-subtle js-open-menu" data-tab="services">View Services</button>` : ''}
                    </div>
                </div>
            `
        }

        return /* html */`
            ${isWebsite
                ? `<div class="reader-section-head">
                        <span class="reader-kicker">Technical Capabilities &amp; Creative Tooling</span>
                        <h2 id="reader-skills-heading">Skills Explorer (${totalSkills})</h2>
                    </div>`
                : `<div class="title">Skills Explorer (${totalSkills})</div>`
            }
            <p class="portfolio-section-note">
                Five verified technology categories. Select any category or technology card to inspect related projects and services — no fabricated ratings or percentages.
            </p>
            <div class="portfolio-filter-row" role="group" aria-label="Skill category filter">${categoryFiltersHtml}</div>
            ${inspectorHtml}
            <div class="${isWebsite ? 'reader-cards-grid' : 'portfolio-cards'}">${categoriesHtml}</div>
        `
    }

    bindSkillsInteractions(root)
    {
        if(!root)
            return

        for(const btn of root.querySelectorAll('.js-skill-cat-btn'))
        {
            btn.addEventListener('click', () =>
            {
                const category = btn.dataset.category || 'all'
                this.activeSkillCategory = category
                this.recordDiscovery('skillCategory', category)
                this.renderSkillsSections()
            })
        }

        for(const card of root.querySelectorAll('.js-skill-card'))
        {
            card.addEventListener('click', () =>
            {
                const skill = card.dataset.skill
                const cat = card.dataset.category
                this.selectedSkillName = this.selectedSkillName === skill ? null : skill
                if(cat)
                    this.recordDiscovery('skillCategory', cat)
                this.renderSkillsSections()
            })
        }

        this.bindProjectDetailButtons(root)
        this.bindCommonActions(root)
    }

    renderSkills()
    {
        if(!this.skillsContainer)
            return

        this.skillsContainer.innerHTML = this.getSkillsSectionInnerMarkup({ isWebsite: false })
        this.bindSkillsInteractions(this.skillsContainer)
    }

    renderSkillsSections()
    {
        this.renderSkills()
        const websiteSkills = this.readerContainer?.querySelector('#reader-skills')
        if(websiteSkills)
        {
            websiteSkills.innerHTML = this.getSkillsSectionInnerMarkup({ isWebsite: true })
            this.bindSkillsInteractions(websiteSkills)
        }
    }

    getJourneyMarkup(options = {})
    {
        const { isWebsite = false } = options
        const milestoneLinks = {
            'freelance-developer': { label: 'View Client Work', filter: 'Client Work' },
            'nibm-software-engineering': { label: 'View NIBM Coursework', filter: 'Coursework' },
            'continuing-craft': { label: 'Explore Hardware Prototypes', filter: 'Hardware' }
        }

        const milestonesHtml = journeyData
            .map((item, idx) =>
            {
                const action = milestoneLinks[item.id]
                return /* html */`
                    <div class="portfolio-milestone">
                        <div class="milestone-num" aria-hidden="true">0${idx + 1}</div>
                        <div class="milestone-body">
                            <div class="meta">${escapeHtml(item.areaTag)} &middot; ${escapeHtml(item.period)}</div>
                            <div class="name">${escapeHtml(item.title)}</div>
                            <div class="desc">${escapeHtml(item.subtitle)} — ${escapeHtml(item.description)}</div>
                            ${action ? `
                                <div class="portfolio-actions">
                                    <button type="button" class="portfolio-chip-btn is-subtle js-jump-projects" data-filter="${escapeHtml(action.filter)}">${escapeHtml(action.label)}</button>
                                </div>
                            ` : ''}
                        </div>
                    </div>
                `
            })
            .join('')

        return /* html */`
            ${isWebsite
                ? `<div class="reader-section-head">
                        <span class="reader-kicker">Education &amp; Practice</span>
                        <h2 id="reader-journey-heading">Journey Timeline</h2>
                    </div>`
                : `<div class="title">Journey Timeline</div>`
            }
            <p class="portfolio-section-note">
                Five verified educational and professional milestones for ${escapeHtml(profileData.shortName)}, synchronized with the 3D Milestones path.
            </p>

            <div class="portfolio-timeline">${milestonesHtml}</div>

            <div class="portfolio-actions">
                ${!this.game.isWebGLFallback ? `<button type="button" class="portfolio-chip-btn js-teleport" data-respawn="career">Drive to 3D Milestones</button>` : ''}
                <button type="button" class="portfolio-chip-btn js-open-menu" data-tab="services">View Services</button>
                <button type="button" class="portfolio-chip-btn js-open-menu" data-tab="contact">Direct Contact</button>
            </div>
        `
    }

    renderJourney()
    {
        if(!this.journeyContainer)
            return

        this.journeyContainer.innerHTML = this.getJourneyMarkup({ isWebsite: false })
        this.bindCommonActions(this.journeyContainer)
    }

    getServicesMarkup(options = {})
    {
        const { isWebsite = false } = options
        const established = servicesData.filter(service => service.tier === 'established')
        const exploratory = servicesData.filter(service => service.tier === 'exploratory')

        const renderServiceCard = (service) => /* html */`
            <div class="portfolio-card">
                <div class="portfolio-card-top">
                    <div class="portfolio-card-title">${escapeHtml(service.title)}</div>
                    <span class="portfolio-status-label ${service.tier === 'exploratory' ? 'is-exploratory' : 'is-client'}">${escapeHtml(service.tierLabel)}</span>
                </div>
                <div class="portfolio-card-desc">${escapeHtml(service.description)}</div>
                <div class="portfolio-tech-inline">${escapeHtml(service.technologies.join(' · '))}</div>
            </div>
        `

        return /* html */`
            ${isWebsite
                ? `<div class="reader-section-head">
                        <span class="reader-kicker">What I Build &amp; Explore</span>
                        <h2 id="reader-services-heading">Services (${servicesData.length})</h2>
                    </div>`
                : `<div class="title">Services (${servicesData.length})</div>`
            }
            <p class="portfolio-section-note">
                Core client capabilities paired transparently with ongoing exploratory hardware and automation prototyping.
            </p>

            <div class="portfolio-subheading" style="margin-top: 0;">Established Services</div>
            <div class="${isWebsite ? 'reader-cards-grid' : 'portfolio-cards'}">${established.map(renderServiceCard).join('')}</div>

            <div class="portfolio-subheading">Exploratory Technologies</div>
            <div class="${isWebsite ? 'reader-cards-grid' : 'portfolio-cards'}">${exploratory.map(renderServiceCard).join('')}</div>

            <div class="portfolio-actions">
                <button type="button" class="portfolio-chip-btn js-open-menu" data-tab="contact">Discuss a Project</button>
                <button type="button" class="portfolio-chip-btn js-open-menu" data-tab="projects">See Real Projects</button>
            </div>
        `
    }

    renderServices()
    {
        if(!this.servicesContainer)
            return

        this.servicesContainer.innerHTML = this.getServicesMarkup({ isWebsite: false })
        this.bindCommonActions(this.servicesContainer)
    }

    getContactMarkup(options = {})
    {
        const { isWebsite = false } = options

        return /* html */`
            ${isWebsite
                ? `<div class="reader-section-head">
                        <span class="reader-kicker">Direct Reach Out — No Automated Form</span>
                        <h2 id="reader-contact-heading">Contact ${escapeHtml(profileData.displayName)}</h2>
                    </div>`
                : `<div class="title">Contact ${escapeHtml(profileData.displayName)}</div>`
            }
            <p class="portfolio-section-note">
                ${escapeHtml(profileData.title)} &middot; ${escapeHtml(profileData.location)} &middot; Languages: ${escapeHtml(profileData.languages.join(' & '))}.
            </p>

            <div class="portfolio-facts-grid">
                <div class="portfolio-fact">
                    <span class="label">Email</span>
                    <span class="value"><a href="mailto:${escapeHtml(profileData.contact.email)}">${escapeHtml(profileData.contact.email)}</a></span>
                </div>
                <div class="portfolio-fact">
                    <span class="label">Telephone</span>
                    <span class="value"><a href="${escapeHtml(profileData.contact.phoneHref)}">${escapeHtml(profileData.contact.phone)}</a></span>
                </div>
                <div class="portfolio-fact">
                    <span class="label">GitHub</span>
                    <span class="value"><a href="${escapeHtml(profileData.contact.github)}" target="_blank" rel="noreferrer">github.com/sanjaya616</a></span>
                </div>
                <div class="portfolio-fact">
                    <span class="label">LinkedIn</span>
                    <span class="value"><a href="${escapeHtml(profileData.contact.linkedin)}" target="_blank" rel="noreferrer">linkedin.com/in/sanjaya-lakshan</a></span>
                </div>
            </div>

            <div class="portfolio-actions">
                <a class="portfolio-chip-btn" href="mailto:${escapeHtml(profileData.contact.email)}">Send Email</a>
                <a class="portfolio-chip-btn" href="${escapeHtml(profileData.contact.phoneHref)}">Call Telephone</a>
                <a class="portfolio-chip-btn" href="${escapeHtml(profileData.contact.github)}" target="_blank" rel="noreferrer">Open GitHub</a>
                <a class="portfolio-chip-btn" href="${escapeHtml(profileData.contact.linkedin)}" target="_blank" rel="noreferrer">Open LinkedIn</a>
                <button type="button" class="portfolio-chip-btn is-subtle js-copy-contact" data-copy="${escapeHtml(profileData.contact.email)}" data-label="Email">Copy Email</button>
                <button type="button" class="portfolio-chip-btn is-subtle js-copy-contact" data-copy="${escapeHtml(profileData.contact.phone)}" data-label="Phone">Copy Phone</button>
            </div>
            <div class="portfolio-copy-status js-copy-status" aria-live="polite"></div>

            ${!this.game.isWebGLFallback ? `
                <div class="portfolio-actions">
                    <button type="button" class="portfolio-chip-btn js-teleport" data-respawn="social">Drive to 3D Social Hub</button>
                </div>
            ` : ''}
        `
    }

    renderContact()
    {
        if(!this.contactContainer)
            return

        this.contactContainer.innerHTML = this.getContactMarkup({ isWebsite: false })
        this.bindCopyButtons(this.contactContainer)
        this.bindCommonActions(this.contactContainer)
    }

    getQuickGuideMarkup(options = {})
    {
        const { isWebsite = false } = options
        const q = this.guideSearchQuery.trim().toLowerCase()
        const filteredGuide = q
            ? quickGuideData.filter(item =>
                item.question.toLowerCase().includes(q) || item.answer.toLowerCase().includes(q)
            )
            : quickGuideData

        const allOpen = this.openGuideIds.size === quickGuideData.length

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

        return /* html */`
            ${isWebsite
                ? `<div class="reader-section-head">
                        <span class="reader-kicker">Instant Offline Reference</span>
                        <h2 id="reader-guide-heading">Portfolio Quick Guide (${quickGuideData.length} Fixed Q&amp;As)</h2>
                    </div>`
                : `<div class="title">Portfolio Quick Guide</div>`
            }
            <p class="portfolio-section-note">
                Offline, deterministic 10-question reference built exclusively from verified portfolio data — instant navigation to every section, zero external APIs.
            </p>
            <div class="portfolio-search-row">
                <input
                    type="search"
                    class="portfolio-search-input js-guide-search"
                    placeholder="Filter 10 Quick Guide questions..."
                    aria-label="Filter Quick Guide questions"
                    value="${escapeHtml(this.guideSearchQuery)}"
                />
                <button type="button" class="portfolio-chip-btn is-subtle js-guide-expand-all">${allOpen ? 'Collapse All' : 'Expand All'}</button>
            </div>
            <div class="js-guide-list">${itemsHtml || '<div class="portfolio-card">No Quick Guide topic matched your filter.</div>'}</div>
        `
    }

    bindQuickGuideInteractions(root)
    {
        if(!root)
            return

        const guideInput = root.querySelector('.js-guide-search')
        if(guideInput)
        {
            guideInput.addEventListener('keydown', (event) =>
            {
                if(event.key !== 'Escape')
                    event.stopPropagation()
            })
            guideInput.addEventListener('input', () =>
            {
                const inReader = Boolean(root.closest('.js-portfolio-reader'))
                this.guideSearchQuery = guideInput.value
                this.renderQuickGuideSections()
                const activeRoot = inReader ? this.readerContainer?.querySelector('#reader-guide') : this.guideContainer
                const nextInput = activeRoot?.querySelector('.js-guide-search')
                if(nextInput)
                {
                    nextInput.focus()
                    nextInput.setSelectionRange(nextInput.value.length, nextInput.value.length)
                }
            })
        }

        const expandAllBtn = root.querySelector('.js-guide-expand-all')
        if(expandAllBtn)
        {
            expandAllBtn.addEventListener('click', () =>
            {
                if(this.openGuideIds.size === quickGuideData.length)
                    this.openGuideIds.clear()
                else
                    quickGuideData.forEach(item => this.openGuideIds.add(item.id))
                this.renderQuickGuideSections()
            })
        }

        this.bindGuideHandlers(root)
    }

    renderQuickGuide()
    {
        if(!this.guideContainer)
            return

        this.guideContainer.innerHTML = this.getQuickGuideMarkup({ isWebsite: false })
        this.bindQuickGuideInteractions(this.guideContainer)
    }

    renderQuickGuideSections()
    {
        this.renderQuickGuide()
        const websiteGuide = this.readerContainer?.querySelector('#reader-guide')
        if(websiteGuide)
        {
            websiteGuide.innerHTML = this.getQuickGuideMarkup({ isWebsite: true })
            this.bindQuickGuideInteractions(websiteGuide)
        }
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
                else if(type === 'respawn' && target)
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
                const value = btn.dataset.copy
                const label = btn.dataset.label || 'Contact'
                if(!value)
                    return

                let copied = false
                try
                {
                    await navigator.clipboard?.writeText(value)
                    copied = true
                }
                catch
                {
                    copied = false
                }

                if(statusEl)
                {
                    statusEl.textContent = copied
                        ? `${label} copied to clipboard: ${value}`
                        : `Direct ${label}: ${value}`
                }
            })
        }
    }

    renderContactModal()
    {
        if(!this.contactModalContainer)
            return

        this.contactModalContainer.innerHTML = /* html */`
            <div class="title">Contact ${escapeHtml(profileData.displayName)}</div>
            <p class="portfolio-section-note">
                ${escapeHtml(profileData.fullName)} &middot; ${escapeHtml(profileData.title)} &middot; ${escapeHtml(profileData.location)}
            </p>
            <div class="portfolio-facts-grid">
                <div class="portfolio-fact">
                    <span class="label">Email</span>
                    <span class="value"><a href="mailto:${escapeHtml(profileData.contact.email)}">${escapeHtml(profileData.contact.email)}</a></span>
                </div>
                <div class="portfolio-fact">
                    <span class="label">Telephone</span>
                    <span class="value"><a href="${escapeHtml(profileData.contact.phoneHref)}">${escapeHtml(profileData.contact.phone)}</a></span>
                </div>
                <div class="portfolio-fact">
                    <span class="label">GitHub</span>
                    <span class="value"><a href="${escapeHtml(profileData.contact.github)}" target="_blank" rel="noreferrer">github.com/sanjaya616</a></span>
                </div>
                <div class="portfolio-fact">
                    <span class="label">LinkedIn</span>
                    <span class="value"><a href="${escapeHtml(profileData.contact.linkedin)}" target="_blank" rel="noreferrer">in/sanjaya-lakshan</a></span>
                </div>
            </div>
            <div class="portfolio-actions">
                <a class="portfolio-chip-btn" href="mailto:${escapeHtml(profileData.contact.email)}">Send Email</a>
                <a class="portfolio-chip-btn" href="${escapeHtml(profileData.contact.phoneHref)}">Call Telephone</a>
                <a class="portfolio-chip-btn" href="${escapeHtml(profileData.contact.github)}" target="_blank" rel="noreferrer">GitHub</a>
                <a class="portfolio-chip-btn" href="${escapeHtml(profileData.contact.linkedin)}" target="_blank" rel="noreferrer">LinkedIn</a>
                <button type="button" class="portfolio-chip-btn is-subtle js-copy-contact" data-copy="${escapeHtml(profileData.contact.email)}" data-label="Email">Copy Email</button>
            </div>
            <div class="portfolio-copy-status js-copy-status" aria-live="polite"></div>
        `

        this.bindCopyButtons(this.contactModalContainer)
    }

    openProjectDetail(projectOrId, options = {})
    {
        const { imageIndex = 0, recordHistory = true } = options
        const project = typeof projectOrId === 'string'
            ? projectsData.find(item => item.id === projectOrId || item.title === projectOrId)
            : projectOrId

        if(!project || !this.projectModalContainer)
            return

        this.activeModalProjectId = project.id
        const images = project.images || []
        const safeImageIndex = images.length ? ((imageIndex % images.length) + images.length) % images.length : 0
        this.activeModalImageIndex = safeImageIndex

        if(project.featured)
            this.recordDiscovery('featuredProject', project.id)

        // Determine Prev/Next sequence respecting active filter list if project is in it, otherwise full list
        const filteredPool = this.getFilteredProjects()
        const sequence = filteredPool.some(item => item.id === project.id) ? filteredPool : projectsData
        const currentIndex = sequence.findIndex(item => item.id === project.id)
        const prevProject = sequence[(currentIndex - 1 + sequence.length) % sequence.length]
        const nextProject = sequence[(currentIndex + 1) % sequence.length]

        const previewImage = images[safeImageIndex] ? `projects/images/${images[safeImageIndex]}` : null

        const imageTabsHtml = images.length > 1
            ? /* html */`
                <div class="project-detail-thumbs" role="group" aria-label="Project preview slides">
                    ${images.map((imgName, idx) => /* html */`
                        <button
                            type="button"
                            class="portfolio-chip-btn is-subtle js-modal-image-tab ${idx === safeImageIndex ? 'is-active' : ''}"
                            data-image-index="${idx}"
                        >View ${idx + 1}</button>
                    `).join('')}
                </div>
            `
            : ''

        this.projectModalContainer.innerHTML = /* html */`
            <div class="project-detail-pager" aria-label="Project navigation">
                <span class="project-detail-counter">Project ${currentIndex + 1} of ${sequence.length}</span>
                <div class="project-detail-pager-btns">
                    <button type="button" class="portfolio-chip-btn is-subtle js-modal-prev-project" data-id="${escapeHtml(prevProject.id)}" aria-label="Previous project: ${escapeHtml(prevProject.title)}">&larr; Previous Project</button>
                    <button type="button" class="portfolio-chip-btn is-subtle js-modal-next-project" data-id="${escapeHtml(nextProject.id)}" aria-label="Next project: ${escapeHtml(nextProject.title)}">Next Project &rarr;</button>
                </div>
            </div>

            <div class="portfolio-card-top" style="padding-right: 42px;">
                <div>
                    <div class="title" style="margin-bottom: 4px;">${escapeHtml(project.title)}</div>
                    <p class="portfolio-section-note" style="margin-bottom: 0;">${escapeHtml(project.category)} &middot; Role: ${escapeHtml(project.role)}</p>
                </div>
                <span class="portfolio-status-label ${getStatusClass(project.statusType)}">${escapeHtml(project.status)}</span>
            </div>

            ${previewImage ? `
                <div class="project-detail-preview">
                    <img src="${escapeHtml(previewImage)}" alt="${escapeHtml(project.title)} preview ${safeImageIndex + 1}" />
                </div>
            ` : ''}

            ${imageTabsHtml}

            <p class="text">${escapeHtml(project.overview)}</p>

            <div class="portfolio-tech-inline" style="margin-bottom: 12px;">${escapeHtml(project.technologies.join(' · '))}</div>

            <div class="project-detail-columns">
                <div>
                    <div class="portfolio-subheading" style="margin-top: 0;">Key / Implemented Features</div>
                    <ul>
                        ${project.implementedFeatures.map(f => `<li>${escapeHtml(f)}</li>`).join('')}
                    </ul>
                </div>
                <div>
                    <div class="portfolio-subheading" style="margin-top: 0;">Planned Features</div>
                    <ul>
                        ${project.plannedFeatures.map(f => `<li>${escapeHtml(f)}</li>`).join('')}
                    </ul>
                </div>
            </div>

            <div class="portfolio-subheading">Implementation Details</div>
            <p class="text text-small text-faded">${escapeHtml(project.implementationDetails)}</p>

            <div class="portfolio-actions">
                <button type="button" class="portfolio-chip-btn js-open-projects-menu">Browse All ${projectsData.length} Projects</button>
                <button type="button" class="portfolio-chip-btn js-open-contact-modal">Inquire About Similar Work</button>
            </div>
        `

        const prevBtn = this.projectModalContainer.querySelector('.js-modal-prev-project')
        if(prevBtn)
        {
            prevBtn.addEventListener('click', () =>
            {
                this.openProjectDetail(prevProject, { recordHistory: true })
            })
        }

        const nextBtn = this.projectModalContainer.querySelector('.js-modal-next-project')
        if(nextBtn)
        {
            nextBtn.addEventListener('click', () =>
            {
                this.openProjectDetail(nextProject, { recordHistory: true })
            })
        }

        for(const imgBtn of this.projectModalContainer.querySelectorAll('.js-modal-image-tab'))
        {
            imgBtn.addEventListener('click', () =>
            {
                const idx = parseInt(imgBtn.dataset.imageIndex || '0', 10)
                this.openProjectDetail(project, { imageIndex: idx, recordHistory: false })
            })
        }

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

        if(recordHistory)
            this.pushHistoryRoute(`project/${project.id}`, { projectId: project.id })

        this.game.modals?.open('project-detail')
    }

    renderAccessibleReader()
    {
        if(!this.readerContainer)
            return

        const bannerNote = this.game.isWebGLFallback
            ? '3D hardware acceleration is unavailable in this environment — viewing complete portfolio website.'
            : 'Complete Classic Portfolio Website — browse every work item, technical stack, timeline milestone, and offline Quick Guide directly.'

        this.readerContainer.innerHTML = /* html */`
            <div class="portfolio-reader-inner">
                <div class="reader-banner">
                    <div>
                        <strong>${escapeHtml(profileData.displayName)}</strong> &middot; ${escapeHtml(profileData.title)}
                        <div class="portfolio-section-note" style="margin-bottom: 0; margin-top: 2px;">${escapeHtml(bannerNote)}</div>
                    </div>
                    ${!this.game.isWebGLFallback ? `<button type="button" class="portfolio-chip-btn js-exit-reader">Explore 3D World</button>` : ''}
                </div>

                <!-- 1. Home Hero -->
                <section id="reader-home" data-website-section="home" class="reader-section reader-hero" aria-labelledby="reader-hero-heading">
                    <div class="reader-hero-grid">
                        <div class="reader-hero-copy">
                            <div class="reader-kicker">Software Engineering Portfolio &middot; Sri Lanka</div>
                            <h1 id="reader-hero-heading" class="reader-hero-name">${escapeHtml(profileData.displayName)}</h1>
                            <div class="reader-hero-role">${escapeHtml(profileData.title)}.</div>
                            <p class="reader-hero-lead">${escapeHtml(profileData.introduction[0])} ${escapeHtml(profileData.introduction[1])}</p>
                            <div class="portfolio-actions">
                                ${!this.game.isWebGLFallback ? `<button type="button" class="portfolio-chip-btn is-active js-exit-reader">Explore 3D World</button>` : ''}
                                <button type="button" class="portfolio-chip-btn js-website-jump" data-target="projects">View Projects</button>
                                <button type="button" class="portfolio-chip-btn js-website-jump" data-target="contact">Contact</button>
                            </div>
                        </div>
                        <div class="reader-hero-media">
                            ${this.renderProfileVisual('hero')}
                        </div>
                    </div>
                    <div class="reader-hero-metrics" aria-label="Portfolio highlights">
                        <div class="reader-metric-item">
                            <strong>${projectsData.length}</strong>
                            <span>Real Projects</span>
                        </div>
                        <div class="reader-metric-item">
                            <strong>${skillsData.length}</strong>
                            <span>Skill Categories</span>
                        </div>
                        <div class="reader-metric-item">
                            <strong>${journeyData.length}</strong>
                            <span>Career Milestones</span>
                        </div>
                        <div class="reader-metric-item">
                            <strong>${servicesData.length}</strong>
                            <span>Service Areas</span>
                        </div>
                    </div>
                </section>

                <!-- 2. About -->
                <section id="reader-about" data-website-section="about" class="reader-section" aria-labelledby="reader-about-heading">
                    <div class="reader-section-head">
                        <span class="reader-kicker">Background &amp; Identity</span>
                        <h2 id="reader-about-heading">About ${escapeHtml(profileData.shortName)}</h2>
                    </div>
                    <div class="portfolio-facts-grid">
                        <div class="portfolio-fact">
                            <span class="label">Full Name</span>
                            <span class="value">${escapeHtml(profileData.fullName)}</span>
                        </div>
                        <div class="portfolio-fact">
                            <span class="label">Education</span>
                            <span class="value">${escapeHtml(profileData.education.label)}</span>
                        </div>
                        <div class="portfolio-fact">
                            <span class="label">Location &amp; Languages</span>
                            <span class="value">${escapeHtml(profileData.location)} &middot; ${escapeHtml(profileData.languages.join(' & '))}</span>
                        </div>
                        <div class="portfolio-fact">
                            <span class="label">Practice</span>
                            <span class="value">${escapeHtml(profileData.experience.role)}</span>
                        </div>
                    </div>
                    ${profileData.introduction.map(p => `<p class="text">${escapeHtml(p)}</p>`).join('')}
                    <div class="js-discovery-slot">${this.getDiscoveryMarkup()}</div>
                    <div class="portfolio-actions">
                        <button type="button" class="portfolio-chip-btn js-website-jump" data-target="skills">Explore Technical Stack</button>
                        <button type="button" class="portfolio-chip-btn js-website-jump" data-target="journey">View Journey Timeline</button>
                    </div>
                    <div>
                        <button type="button" class="portfolio-easter-egg-trigger js-easter-egg-btn">
                            ${this.discovery.easterEgg ? '✓ Hidden Signal decoded: Built from scratch data + curiosity (Anuradhapura, LK)' : '&gt; signal::0x534C — inspect hidden portfolio note'}
                        </button>
                    </div>
                </section>

                <!-- 3. Projects -->
                <section id="reader-projects" data-website-section="projects" class="reader-section" aria-labelledby="reader-projects-heading">
                    ${this.getProjectsSectionInnerMarkup({ isWebsite: true })}
                </section>

                <!-- 4. Skills -->
                <section id="reader-skills" data-website-section="skills" class="reader-section" aria-labelledby="reader-skills-heading">
                    ${this.getSkillsSectionInnerMarkup({ isWebsite: true })}
                </section>

                <!-- 5. Journey -->
                <section id="reader-journey" data-website-section="journey" class="reader-section" aria-labelledby="reader-journey-heading">
                    ${this.getJourneyMarkup({ isWebsite: true })}
                </section>

                <!-- 6. Services -->
                <section id="reader-services" data-website-section="services" class="reader-section" aria-labelledby="reader-services-heading">
                    ${this.getServicesMarkup({ isWebsite: true })}
                </section>

                <!-- 7. Contact -->
                <section id="reader-contact" data-website-section="contact" class="reader-section" aria-labelledby="reader-contact-heading">
                    ${this.getContactMarkup({ isWebsite: true })}
                </section>

                <!-- 8. Portfolio Quick Guide -->
                <section id="reader-guide" data-website-section="guide" class="reader-section" aria-labelledby="reader-guide-heading">
                    ${this.getQuickGuideMarkup({ isWebsite: true })}
                </section>

                <!-- 9. Footer & Attribution -->
                <footer class="reader-section reader-footer">
                    <div class="reader-footer-top">
                        <div>
                            <strong>${escapeHtml(profileData.displayName)}</strong> &middot; ${escapeHtml(profileData.location)}
                        </div>
                        <div class="portfolio-actions" style="margin-top: 0;">
                            <button type="button" class="portfolio-chip-btn is-subtle js-website-jump" data-target="home">Back to Top</button>
                            ${!this.game.isWebGLFallback ? `<button type="button" class="portfolio-chip-btn is-subtle js-exit-reader">Switch to 3D World</button>` : ''}
                        </div>
                    </div>
                    <p class="portfolio-section-note" style="margin-bottom: 0; margin-top: 8px;">
                        Interactive 3D driving engine &amp; world architecture adapted under the <a href="https://choosealicense.com/licenses/mit/" target="_blank" rel="noreferrer">MIT License</a> from <a href="${escapeHtml(profileData.attribution.worldEngineRepo)}" target="_blank" rel="noreferrer">Bruno Simon's Folio 2025</a> (${escapeHtml(profileData.attribution.worldEngineLicense)}). Original music by <a href="${escapeHtml(profileData.attribution.musicArtistUrl)}" target="_blank" rel="noreferrer">${escapeHtml(profileData.attribution.musicArtist)}</a> (${escapeHtml(profileData.attribution.musicLicense)}).
                    </p>
                </footer>
            </div>
        `

        for(const exitBtn of this.readerContainer.querySelectorAll('.js-exit-reader'))
        {
            exitBtn.addEventListener('click', () =>
            {
                this.toggleReaderMode(false)
            })
        }

        for(const jumpBtn of this.readerContainer.querySelectorAll('.js-website-jump'))
        {
            jumpBtn.addEventListener('click', () =>
            {
                const target = jumpBtn.dataset.target
                if(target)
                    this.scrollToWebsiteSection(target)
            })
        }

        this.bindEasterEgg(this.readerContainer)
        this.bindProjectsInteractions(this.readerContainer.querySelector('#reader-projects'))
        this.bindSkillsInteractions(this.readerContainer.querySelector('#reader-skills'))
        this.bindCommonActions(this.readerContainer.querySelector('#reader-journey'))
        this.bindCommonActions(this.readerContainer.querySelector('#reader-services'))
        this.bindCopyButtons(this.readerContainer.querySelector('#reader-contact'))
        this.bindCommonActions(this.readerContainer.querySelector('#reader-contact'))
        this.bindQuickGuideInteractions(this.readerContainer.querySelector('#reader-guide'))
    }

    bindCommonActions(root)
    {
        if(!root)
            return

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

        for(const button of root.querySelectorAll('.js-switch-website'))
        {
            button.addEventListener('click', () =>
            {
                this.toggleReaderMode(true)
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
