import { Game } from './Game.js'
import profileData from '../data/profile.js'
import projectsData from '../data/projects.js'
import skillsData from '../data/skills.js'
import journeyData from '../data/journey.js'
import servicesData from '../data/services.js'
import quickGuideData from '../data/quickGuide.js'

const DISCOVERY_STORAGE_KEY = 'sanjaya_portfolio_discovery_v1'
const PORTFOLIO_SECTIONS = [ 'home', 'projects', 'skills', 'journey', 'services', 'contact', 'guide' ]
const GALLERY_CATEGORIES = [ 'all', 'Web', 'Mobile', 'Coursework', 'Client Work', 'Hardware' ]
const STATUS_FILTERS = [
    { id: 'all', label: 'All Statuses' },
    { id: 'client', label: 'Client Work' },
    { id: 'personal', label: 'Personal' },
    { id: 'in-development', label: 'In Development' },
    { id: 'coursework', label: 'Coursework' },
    { id: 'prototype', label: 'Prototype / Hardware' }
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
    if(statusType === 'in-development')
        return 'is-development'
    if(statusType === 'coursework')
        return 'is-coursework'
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
        this.projectSearchQuery = ''
        this.activeSkillCategory = 'all'
        this.selectedSkillName = null
        this.guideSearchQuery = ''
        this.openGuideIds = new Set([ quickGuideData[0]?.id ])
        this.isReaderMode = false
        this.isMobileNavOpen = false
        this.sectionObserver = null

        this.discovery = this.loadDiscovery()

        this.classicNav = document.querySelector('.js-classic-nav')
        this.classicNavLinks = document.querySelector('.js-classic-nav-links')
        this.mobileNavToggle = document.querySelector('.js-classic-mobile-toggle')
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
        this.bindHashNavigation()
        this.renderAll()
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

    enableFallbackMode()
    {
        this.isReaderMode = true
        this.renderAccessibleReader()
        this.updateClassicNavActive('home')
    }

    setMobileNavOpen(isOpen)
    {
        this.isMobileNavOpen = Boolean(isOpen)
        this.classicNavLinks?.classList.toggle('is-mobile-open', this.isMobileNavOpen)
        this.mobileNavToggle?.classList.toggle('is-active', this.isMobileNavOpen)
        this.mobileNavToggle?.setAttribute('aria-expanded', String(this.isMobileNavOpen))
    }

    toggleReaderMode(forceState = null)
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
            this.renderAccessibleReader()
            this.updateClassicNavActive('home')
        }
        else
        {
            this.disconnectScrollObserver()
            this.updateClassicNavActive(null)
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
            this.activeStatusFilter = options.status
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
            this.recordDiscovery('section', tabName)
            this.updateClassicNavActive(tabName)
            if(window.history?.replaceState)
                window.history.replaceState(null, '', `#${tabName}`)

            const targetEl = this.readerContainer?.querySelector(`#reader-${tabName}`)
            if(targetEl)
                targetEl.scrollIntoView({ behavior: this.game.quality?.reducedMotion ? 'auto' : 'smooth', block: 'start' })
            return
        }

        this.game.menu?.open(tabName)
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

    renderDiscoveryBoxes()
    {
        for(const slot of document.querySelectorAll('.js-discovery-slot'))
            slot.innerHTML = this.getDiscoveryMarkup()
    }

    getAvatarMarkup()
    {
        return /* html */`
            <div class="portfolio-avatar">
                <img
                    src="${escapeHtml(profileData.profileImage.path)}"
                    alt="${escapeHtml(profileData.profileImage.alt)}"
                    onload="this.style.display='block'; if(this.nextElementSibling) this.nextElementSibling.style.display='none';"
                    onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='flex';"
                />
                <span class="portfolio-avatar-fallback" aria-label="SL Monogram">SL</span>
            </div>
        `
    }

    getFactsGridMarkup()
    {
        return /* html */`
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
                    <span class="label">Practice</span>
                    <span class="value">${escapeHtml(profileData.experience.role)}</span>
                </div>
                <div class="portfolio-fact">
                    <span class="label">Languages</span>
                    <span class="value">${escapeHtml(profileData.languages.join(' & '))}</span>
                </div>
            </div>
        `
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
                ${this.getAvatarMarkup()}
                <div class="portfolio-profile-meta">
                    <div class="portfolio-fullname">${escapeHtml(profileData.fullName)}</div>
                    <h1 class="portfolio-displayname">${escapeHtml(profileData.displayName)}</h1>
                    <div class="portfolio-role">${escapeHtml(profileData.title)}</div>
                </div>
            </div>

            ${this.getFactsGridMarkup()}

            ${introHtml}

            <div class="js-discovery-slot">${this.getDiscoveryMarkup()}</div>

            <div class="portfolio-actions">
                <button type="button" class="portfolio-chip-btn is-primary js-open-menu" data-tab="projects">Browse 11 Projects</button>
                <button type="button" class="portfolio-chip-btn js-open-menu" data-tab="skills">Skills Explorer</button>
                <button type="button" class="portfolio-chip-btn js-open-menu" data-tab="guide">10-Q Quick Guide</button>
                <button type="button" class="portfolio-chip-btn js-open-menu" data-tab="contact">Contact</button>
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
        const q = this.projectSearchQuery.trim().toLowerCase()

        return projectsData.filter(project =>
        {
            const matchesCategory = this.activeProjectFilter === 'all'
                || (project.galleryCategories || []).includes(this.activeProjectFilter)

            if(!matchesCategory)
                return false

            const matchesStatus = this.activeStatusFilter === 'all'
                || project.statusType === this.activeStatusFilter

            if(!matchesStatus)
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
                    <p class="portfolio-card-desc">Try clearing the search query or switching back to All (${projectsData.length}) projects.</p>
                </div>
            `
        }

        return projectsList
            .map(project =>
            {
                const thumbSrc = project.images?.[0] ? `projects/images/${project.images[0]}` : null
                return /* html */`
                    <article class="portfolio-card ${project.featured ? 'is-featured' : ''}">
                        <div class="portfolio-card-grid">
                            ${thumbSrc ? `
                                <div class="portfolio-card-thumb">
                                    <img src="${escapeHtml(thumbSrc)}" alt="${escapeHtml(project.title)} preview" loading="lazy" />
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
                                <div class="portfolio-card-desc">${escapeHtml(project.category)} &middot; ${escapeHtml(project.overview)}</div>
                                <div class="portfolio-tech-list">
                                    ${project.technologies.map(tech => `<span class="portfolio-tech-item">${escapeHtml(tech)}</span>`).join('')}
                                </div>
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

    renderProjectsInto(container, { isReader = false } = {})
    {
        if(!container)
            return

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

        const statusButtonsHtml = STATUS_FILTERS
            .map(status => /* html */`
                <button
                    type="button"
                    class="portfolio-chip-btn is-subtle js-status-filter ${this.activeStatusFilter === status.id ? 'is-active' : ''}"
                    data-status="${escapeHtml(status.id)}"
                >${escapeHtml(status.label)}</button>
            `)
            .join('')

        const filteredProjects = this.getFilteredProjects()
        const headingTag = isReader
            ? `<h2 id="reader-projects-heading">Projects (${projectsData.length})</h2>`
            : `<div class="title">Projects (${projectsData.length})</div>`

        container.innerHTML = /* html */`
            ${headingTag}
            <p class="portfolio-section-note">
                All 11 actual projects across Web, Mobile, Coursework, Client Work, and Hardware. Previews represent architectural overviews unless live captures are provided.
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
            <div class="portfolio-result-count js-project-count" aria-live="polite">Showing ${filteredProjects.length} of ${projectsData.length} projects</div>
            <div class="${isReader ? 'reader-cards-grid' : 'portfolio-cards'} js-project-results">${this.renderProjectCardsMarkup(filteredProjects)}</div>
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
                this.activeStatusFilter = button.dataset.status || 'all'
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
        const filteredProjects = this.getFilteredProjects()
        const roots = [ this.projectsContainer, this.readerContainer?.querySelector('.js-reader-projects-mount') ].filter(Boolean)

        for(const root of roots)
        {
            const input = root.querySelector('.js-project-search')
            if(input && root !== sourceRoot && input.value !== this.projectSearchQuery)
                input.value = this.projectSearchQuery

            const countEl = root.querySelector('.js-project-count')
            const resultsEl = root.querySelector('.js-project-results')
            if(countEl)
                countEl.textContent = `Showing ${filteredProjects.length} of ${projectsData.length} projects`
            if(resultsEl)
            {
                resultsEl.innerHTML = this.renderProjectCardsMarkup(filteredProjects)
                this.bindProjectDetailButtons(resultsEl)
            }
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

    renderSkillsInto(container, { isReader = false } = {})
    {
        if(!container)
            return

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
                        <span class="portfolio-status-tag">${group.skills.length} skills</span>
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

        const headingTag = isReader
            ? `<h2 id="reader-skills-heading">Skills Explorer (${totalSkills} Capabilities across 5 Categories)</h2>`
            : `<div class="title">Skills Explorer (${totalSkills})</div>`

        container.innerHTML = /* html */`
            ${headingTag}
            <p class="portfolio-section-note">
                Five verified technology categories. Select any category or technology card to inspect related projects and services — no fabricated ratings or percentages.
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
        const milestoneLinks = {
            'freelance-developer': { label: 'View Client Work', filter: 'Client Work' },
            'nibm-software-engineering': { label: 'View NIBM Coursework', filter: 'Coursework' },
            'continuing-craft': { label: 'Explore Hardware Prototypes', filter: 'Hardware' }
        }

        return journeyData
            .map((item, idx) =>
            {
                const action = milestoneLinks[item.id]
                return /* html */`
                    <div class="portfolio-milestone">
                        <div class="meta">0${idx + 1} &middot; ${escapeHtml(item.areaTag)} &middot; ${escapeHtml(item.period)}</div>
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

        this.journeyContainer.innerHTML = /* html */`
            <div class="title">Journey Timeline</div>
            <p class="portfolio-section-note">
                Five verified educational and professional milestones for ${escapeHtml(profileData.shortName)}, aligned with the interactive 3D Milestones path.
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
                    ${service.technologies.map(tech => `<span class="portfolio-tech-item">${escapeHtml(tech)}</span>`).join('')}
                </div>
            </div>
        `
    }

    renderServices()
    {
        if(!this.servicesContainer)
            return

        const established = servicesData.filter(service => service.tier === 'established')
        const exploratory = servicesData.filter(service => service.tier === 'exploratory')

        this.servicesContainer.innerHTML = /* html */`
            <div class="title">Services (${servicesData.length})</div>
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
        return /* html */`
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
                <a class="portfolio-chip-btn is-primary" href="mailto:${escapeHtml(profileData.contact.email)}">Send Email</a>
                <a class="portfolio-chip-btn" href="${escapeHtml(profileData.contact.phoneHref)}">Call Telephone</a>
                <a class="portfolio-chip-btn" href="${escapeHtml(profileData.contact.github)}" target="_blank" rel="noreferrer">Open GitHub</a>
                <a class="portfolio-chip-btn" href="${escapeHtml(profileData.contact.linkedin)}" target="_blank" rel="noreferrer">Open LinkedIn</a>
                <button type="button" class="portfolio-chip-btn is-subtle js-copy-contact" data-copy="${escapeHtml(profileData.contact.email)}" data-label="Email">Copy Email</button>
                <button type="button" class="portfolio-chip-btn is-subtle js-copy-contact" data-copy="${escapeHtml(profileData.contact.phone)}" data-label="Phone">Copy Phone</button>
            </div>
            <div class="portfolio-copy-status js-copy-status" aria-live="polite"></div>
        `
    }

    renderContact()
    {
        if(!this.contactContainer)
            return

        this.contactContainer.innerHTML = /* html */`
            <div class="title">Contact ${escapeHtml(profileData.displayName)}</div>
            <p class="portfolio-section-note">
                ${escapeHtml(profileData.title)} &middot; ${escapeHtml(profileData.location)} &middot; Languages: ${escapeHtml(profileData.languages.join(' & '))}.
            </p>
            ${this.getContactBlockMarkup()}
            ${!this.game.isWebGLFallback ? `
                <div class="portfolio-actions">
                    <button type="button" class="portfolio-chip-btn js-teleport" data-respawn="social">Drive to 3D Social Hub</button>
                </div>
            ` : ''}
        `

        this.bindCopyButtons(this.contactContainer)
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
                try
                {
                    if(navigator.clipboard?.writeText)
                        await navigator.clipboard.writeText(text)
                    else
                    {
                        const ta = document.createElement('textarea')
                        ta.value = text
                        ta.style.position = 'fixed'
                        ta.style.opacity = '0'
                        document.body.appendChild(ta)
                        ta.select()
                        document.execCommand('copy')
                        ta.remove()
                    }
                    if(statusEl)
                        statusEl.textContent = `${label} copied to clipboard: ${text}`
                }
                catch
                {
                    if(statusEl)
                        statusEl.textContent = `${label}: ${text}`
                }
            })
        }
    }

    renderContactModal()
    {
        if(!this.contactModalContainer)
            return

        this.contactModalContainer.innerHTML = /* html */`
            <div class="title" style="padding-right: 48px;">Contact ${escapeHtml(profileData.displayName)}</div>
            <p class="portfolio-section-note">${escapeHtml(profileData.education.label)} &middot; ${escapeHtml(profileData.location)}</p>
            ${this.getContactBlockMarkup()}
        `

        this.bindCopyButtons(this.contactModalContainer)
    }

    openProjectDetail(projectOrId)
    {
        const project = typeof projectOrId === 'string'
            ? projectsData.find(item => item.id === projectOrId || item.title === projectOrId)
            : projectOrId

        if(!project || !this.projectModalContainer)
            return

        if(project.featured)
            this.recordDiscovery('featuredProject', project.id)

        const currentIndex = projectsData.findIndex(item => item.id === project.id)
        const prevProject = projectsData[(currentIndex - 1 + projectsData.length) % projectsData.length]
        const nextProject = projectsData[(currentIndex + 1) % projectsData.length]
        const previewImage = project.images?.[0] ? `projects/images/${project.images[0]}` : null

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
                    <img src="${escapeHtml(previewImage)}" alt="${escapeHtml(project.title)} concept overview" />
                </div>
            ` : ''}

            <p class="text">${escapeHtml(project.overview)}</p>

            <div class="portfolio-tech-list">
                ${project.technologies.map(tech => `<span class="portfolio-tech-item">${escapeHtml(tech)}</span>`).join('')}
            </div>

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

            <div class="portfolio-actions project-modal-nav">
                <button type="button" class="portfolio-chip-btn is-subtle js-prev-project" data-id="${escapeHtml(prevProject.id)}">&larr; Prev: ${escapeHtml(prevProject.title)}</button>
                <button type="button" class="portfolio-chip-btn is-subtle js-next-project" data-id="${escapeHtml(nextProject.id)}">Next: ${escapeHtml(nextProject.title)} &rarr;</button>
            </div>

            <div class="portfolio-actions">
                <button type="button" class="portfolio-chip-btn js-open-projects-menu">Browse All 11 Projects</button>
                <button type="button" class="portfolio-chip-btn is-primary js-open-contact-modal">Inquire About Similar Work</button>
            </div>
        `

        const prevBtn = this.projectModalContainer.querySelector('.js-prev-project')
        const nextBtn = this.projectModalContainer.querySelector('.js-next-project')
        if(prevBtn)
            prevBtn.addEventListener('click', () => this.openProjectDetail(prevProject))
        if(nextBtn)
            nextBtn.addEventListener('click', () => this.openProjectDetail(nextProject))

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

    renderAccessibleReader()
    {
        if(!this.readerContainer)
            return

        const bannerNote = this.game.isWebGLFallback
            ? '3D hardware acceleration is unavailable in this environment — viewing full classic portfolio website.'
            : 'Classic Portfolio Website — synced with the interactive 3D driving world.'

        const established = servicesData.filter(service => service.tier === 'established')
        const exploratory = servicesData.filter(service => service.tier === 'exploratory')

        this.readerContainer.innerHTML = /* html */`
            <div class="portfolio-reader-inner">
                <div class="reader-banner">
                    <div>
                        <strong>${escapeHtml(profileData.displayName)}</strong> &middot; ${escapeHtml(profileData.title)}
                        <div class="portfolio-section-note" style="margin-bottom: 0; margin-top: 2px;">${escapeHtml(bannerNote)}</div>
                    </div>
                    ${!this.game.isWebGLFallback ? `<button type="button" class="portfolio-chip-btn is-primary js-exit-reader">Explore 3D World</button>` : ''}
                </div>

                <section id="reader-home" class="reader-section reader-hero" aria-labelledby="reader-about-heading">
                    <div class="portfolio-profile-header">
                        ${this.getAvatarMarkup()}
                        <div class="portfolio-profile-meta">
                            <div class="portfolio-fullname">${escapeHtml(profileData.fullName)}</div>
                            <h1 id="reader-about-heading" class="portfolio-displayname">${escapeHtml(profileData.displayName)}</h1>
                            <div class="portfolio-role">${escapeHtml(profileData.title)}</div>
                        </div>
                    </div>
                    ${this.getFactsGridMarkup()}
                    ${profileData.introduction.map(p => `<p class="text">${escapeHtml(p)}</p>`).join('')}
                    <div class="portfolio-actions" style="margin-bottom: 12px;">
                        ${!this.game.isWebGLFallback ? `<button type="button" class="portfolio-chip-btn is-primary js-exit-reader">Explore 3D World</button>` : ''}
                        <button type="button" class="portfolio-chip-btn js-scroll-section" data-tab="projects">View Projects</button>
                        <button type="button" class="portfolio-chip-btn js-scroll-section" data-tab="contact">Contact</button>
                    </div>
                    <div class="js-discovery-slot">${this.getDiscoveryMarkup()}</div>
                </section>

                <section id="reader-projects" class="reader-section js-reader-projects-mount" aria-labelledby="reader-projects-heading"></section>

                <section id="reader-skills" class="reader-section js-reader-skills-mount" aria-labelledby="reader-skills-heading"></section>

                <section id="reader-journey" class="reader-section" aria-labelledby="reader-journey-heading">
                    <h2 id="reader-journey-heading">Journey Timeline</h2>
                    <p class="portfolio-section-note">Five verified educational and professional milestones for ${escapeHtml(profileData.shortName)}.</p>
                    <div class="portfolio-timeline">${this.getTimelineMarkup()}</div>
                </section>

                <section id="reader-services" class="reader-section" aria-labelledby="reader-services-heading">
                    <h2 id="reader-services-heading">Services (${servicesData.length})</h2>
                    <div class="portfolio-subheading" style="margin-top: 0;">Established Services</div>
                    <div class="reader-cards-grid" style="margin-bottom: 12px;">${established.map(s => this.getServiceCardMarkup(s)).join('')}</div>
                    <div class="portfolio-subheading">Exploratory Technologies</div>
                    <div class="reader-cards-grid">${exploratory.map(s => this.getServiceCardMarkup(s)).join('')}</div>
                </section>

                <section id="reader-guide" class="reader-section js-reader-guide-mount" aria-labelledby="reader-guide-heading"></section>

                <section id="reader-contact" class="reader-section" aria-labelledby="reader-contact-heading">
                    <h2 id="reader-contact-heading">Contact &amp; Open-Source Attribution</h2>
                    <p class="portfolio-section-note">${escapeHtml(profileData.title)} &middot; ${escapeHtml(profileData.location)} &middot; Languages: ${escapeHtml(profileData.languages.join(' & '))}.</p>
                    ${this.getContactBlockMarkup()}
                    <p class="portfolio-section-note" style="margin-top: 14px; margin-bottom: 0;">
                        3D interactive world architecture adapted under the <a href="https://choosealicense.com/licenses/mit/" target="_blank" rel="noreferrer">MIT License</a> from <a href="${escapeHtml(profileData.attribution.worldEngineRepo)}" target="_blank" rel="noreferrer">Bruno Simon's Folio 2025</a> (${escapeHtml(profileData.attribution.worldEngineLicense)}). Music by <a href="${escapeHtml(profileData.attribution.musicArtistUrl)}" target="_blank" rel="noreferrer">${escapeHtml(profileData.attribution.musicArtist)}</a> (${escapeHtml(profileData.attribution.musicLicense)}).
                    </p>
                </section>
            </div>
        `

        const projectsMount = this.readerContainer.querySelector('.js-reader-projects-mount')
        const skillsMount = this.readerContainer.querySelector('.js-reader-skills-mount')
        const guideMount = this.readerContainer.querySelector('.js-reader-guide-mount')

        this.renderProjectsInto(projectsMount, { isReader: true })
        this.renderSkillsInto(skillsMount, { isReader: true })
        this.renderQuickGuideInto(guideMount, { isReader: true })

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

        this.bindCopyButtons(this.readerContainer)
        this.bindCommonActions(this.readerContainer)
        this.setupReaderScrollObserver()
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
