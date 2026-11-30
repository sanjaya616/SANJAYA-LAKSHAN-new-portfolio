import {
    auth,
    onAuthChange,
    signInWithGoogle,
    signOutUser,
    getIdToken
} from './firebaseClient.js'
import { portfolioStore, escapeHtml } from './portfolioStore.js'

const MODULES = [
    { id: 'overview', label: 'Overview' },
    { id: 'profile', label: 'Profile & CV' },
    { id: 'projects', label: 'Projects' },
    { id: 'media', label: 'Media Manager' },
    { id: 'skills', label: 'Skills' },
    { id: 'journey', label: 'Journey' },
    { id: 'services', label: 'Services' },
    { id: 'settings', label: 'Settings & Inbox' }
]

export class AdminApp
{
    constructor(container, options = {})
    {
        this.container = container
        this.onNavigate = options.onNavigate || (() => {})
        this.activeModule = 'overview'
        this.user = null
        this.authState = 'loading' // loading | signed_out | forbidden | ready
        this.authError = ''
        this.toast = null
        this.toastTimer = null

        this.overviewData = null
        this.profileData = null
        this.projectsList = []
        this.mediaList = []
        this.skillsList = []
        this.journeyList = []
        this.servicesList = []
        this.messagesList = []
        this.auditLogs = []

        this.editingProject = null
        this.editingSkill = null
        this.editingJourney = null
        this.editingService = null
        this.messageFilter = 'all'
        this.projectSearch = ''
        this.unsubAuth = null
        this.mounted = false
    }

    async apiFetch(url, options = {})
    {
        const token = await getIdToken()
        if (!token)
            throw new Error('Authentication required')

        const headers = {
            ...(options.headers || {}),
            Authorization: `Bearer ${token}`
        }

        if (!(options.body instanceof File) && !(options.body instanceof Blob) && options.body && typeof options.body === 'object')
        {
            headers['Content-Type'] = 'application/json'
            options.body = JSON.stringify(options.body)
        }

        const res = await fetch(url, { ...options, headers })
        const data = await res.json().catch(() => ({}))
        if (!res.ok)
            throw new Error(data.error || `Request failed (${res.status})`)
        return data
    }

    showToast(message, isError = false)
    {
        this.toast = { message, isError }
        if (this.toastTimer) clearTimeout(this.toastTimer)
        this.toastTimer = setTimeout(() =>
        {
            this.toast = null
            const el = this.container.querySelector('.js-admin-toast')
            if (el) el.remove()
        }, 4200)
        this.render()
    }

    mount()
    {
        if (this.mounted)
        {
            this.render()
            return
        }
        this.mounted = true
        this.bindEvents()
        this.unsubAuth = onAuthChange(async (firebaseUser) =>
        {
            if (!firebaseUser)
            {
                this.user = null
                this.authState = 'signed_out'
                this.render()
                return
            }

            try
            {
                this.authState = 'loading'
                this.render()
                const token = await firebaseUser.getIdToken()
                const meRes = await fetch('/api/auth/me', {
                    headers: { Authorization: `Bearer ${token}` }
                })
                const meData = await meRes.json().catch(() => ({}))
                if (!meRes.ok || !meData.user)
                {
                    this.authState = 'signed_out'
                    this.authError = meData.error || 'Could not verify session.'
                    this.render()
                    return
                }

                this.user = meData.user
                if (meData.user.role !== 'admin')
                {
                    this.authState = 'forbidden'
                    this.authError = `Signed in as ${meData.user.email}, which does not have administrator permissions.`
                    this.render()
                    return
                }

                this.authState = 'ready'
                this.authError = ''
                await this.loadModuleData(this.activeModule)
                this.render()
            }
            catch (err)
            {
                this.authState = 'signed_out'
                this.authError = err.message || 'Authentication verification failed.'
                this.render()
            }
        })
    }

    unmount()
    {
        if (this.unsubAuth)
        {
            this.unsubAuth()
            this.unsubAuth = null
        }
        this.mounted = false
    }

    async loadModuleData(mod)
    {
        if (this.authState !== 'ready') return
        try
        {
            if (mod === 'overview')
            {
                this.overviewData = await this.apiFetch('/api/admin/overview')
            }
            else if (mod === 'profile')
            {
                const [prof, med] = await Promise.all([
                    this.apiFetch('/api/admin/profile'),
                    this.apiFetch('/api/admin/media')
                ])
                this.profileData = prof.profile
                this.mediaList = med.assets || []
            }
            else if (mod === 'projects')
            {
                const [proj, med] = await Promise.all([
                    this.apiFetch('/api/admin/projects'),
                    this.apiFetch('/api/admin/media')
                ])
                this.projectsList = proj.projects || []
                this.mediaList = med.assets || []
            }
            else if (mod === 'media')
            {
                const med = await this.apiFetch('/api/admin/media')
                this.mediaList = med.assets || []
            }
            else if (mod === 'skills')
            {
                const res = await this.apiFetch('/api/admin/skills')
                this.skillsList = res.skills || []
            }
            else if (mod === 'journey')
            {
                const res = await this.apiFetch('/api/admin/journey')
                this.journeyList = res.journey || []
            }
            else if (mod === 'services')
            {
                const res = await this.apiFetch('/api/admin/services')
                this.servicesList = res.services || []
            }
            else if (mod === 'settings')
            {
                const [prof, msgs] = await Promise.all([
                    this.apiFetch('/api/admin/profile'),
                    this.apiFetch('/api/admin/messages')
                ])
                this.profileData = prof.profile
                this.messagesList = msgs.messages || []
            }
        }
        catch (err)
        {
            this.showToast(err.message || 'Failed to load admin data', true)
        }
    }

    async uploadFile(file, altText = '')
    {
        const token = await getIdToken()
        if (!token) throw new Error('Authentication required')
        const res = await fetch('/api/admin/media', {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': file.type,
                'X-File-Name': encodeURIComponent(file.name),
                'X-Alt-Text': encodeURIComponent(altText || '')
            },
            body: file
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok)
            throw new Error(data.error || 'Upload failed')
        return data.asset
    }

    bindEvents()
    {
        this.container.addEventListener('click', async (e) =>
        {
            const target = e.target.closest('button, a[data-route]')
            if (!target) return

            if (target.dataset.route)
            {
                e.preventDefault()
                this.onNavigate(target.dataset.route)
                return
            }

            if (target.classList.contains('js-admin-signin'))
            {
                try
                {
                    await signInWithGoogle()
                }
                catch (err)
                {
                    this.authError = err.message || 'Sign-in cancelled or blocked.'
                    this.render()
                }
                return
            }

            if (target.classList.contains('js-admin-signout'))
            {
                await signOutUser()
                return
            }

            if (target.dataset.module)
            {
                this.activeModule = target.dataset.module
                this.editingProject = null
                this.editingSkill = null
                this.editingJourney = null
                this.editingService = null
                await this.loadModuleData(this.activeModule)
                this.render()
                return
            }

            if (target.dataset.quickModule)
            {
                this.activeModule = target.dataset.quickModule
                await this.loadModuleData(this.activeModule)
                this.render()
                return
            }

            // Project actions
            if (target.classList.contains('js-new-project'))
            {
                this.editingProject = {
                    slug: '',
                    title: '',
                    category: 'Web Application',
                    status: 'Personal project',
                    statusType: 'personal',
                    featured: false,
                    published: true,
                    sortOrder: this.projectsList.length + 1,
                    projectDate: '',
                    role: 'Full-Stack Developer',
                    shortSummary: '',
                    overview: '',
                    problemSolved: '',
                    objectives: [],
                    implementedFeatures: [],
                    plannedFeatures: [],
                    technologies: [],
                    contribution: '',
                    implementationDetails: '',
                    challenges: '',
                    solutions: '',
                    results: '',
                    liveUrl: '',
                    repoUrl: '',
                    docsUrl: '',
                    videoUrl: '',
                    coverImageUrl: '',
                    coverImageAlt: '',
                    media: []
                }
                this.render()
                return
            }

            if (target.classList.contains('js-edit-project'))
            {
                const id = Number(target.dataset.id)
                this.editingProject = this.projectsList.find((p) => p.id === id) || null
                this.render()
                return
            }

            if (target.classList.contains('js-cancel-edit'))
            {
                this.editingProject = null
                this.editingSkill = null
                this.editingJourney = null
                this.editingService = null
                this.render()
                return
            }

            if (target.classList.contains('js-delete-project'))
            {
                const id = Number(target.dataset.id)
                try
                {
                    await this.apiFetch(`/api/admin/projects/${id}`, { method: 'DELETE' })
                    await this.loadModuleData('projects')
                    await portfolioStore.refresh()
                    this.showToast('Project deleted.')
                }
                catch (err)
                {
                    this.showToast(err.message, true)
                }
                return
            }

            if (target.classList.contains('js-move-project'))
            {
                const id = Number(target.dataset.id)
                const dir = Number(target.dataset.dir)
                const idx = this.projectsList.findIndex((p) => p.id === id)
                const swapIdx = idx + dir
                if (idx >= 0 && swapIdx >= 0 && swapIdx < this.projectsList.length)
                {
                    const ordered = [...this.projectsList]
                    const [item] = ordered.splice(idx, 1)
                    ordered.splice(swapIdx, 0, item)
                    try
                    {
                        await this.apiFetch('/api/admin/projects/reorder', {
                            method: 'POST',
                            body: { ids: ordered.map((p) => p.id) }
                        })
                        await this.loadModuleData('projects')
                        await portfolioStore.refresh()
                        this.render()
                    }
                    catch (err)
                    {
                        this.showToast(err.message, true)
                    }
                }
                return
            }

            if (target.classList.contains('js-delete-project-media'))
            {
                const projectId = Number(target.dataset.projectId)
                const mediaId = Number(target.dataset.mediaId)
                try
                {
                    await this.apiFetch(`/api/admin/projects/${projectId}/media/${mediaId}`, { method: 'DELETE' })
                    await this.loadModuleData('projects')
                    this.editingProject = this.projectsList.find((p) => p.id === projectId) || null
                    await portfolioStore.refresh()
                    this.showToast('Gallery image removed.')
                }
                catch (err)
                {
                    this.showToast(err.message, true)
                }
                return
            }

            if (target.classList.contains('js-set-project-cover'))
            {
                const projectId = Number(target.dataset.projectId)
                const mediaId = Number(target.dataset.mediaId)
                try
                {
                    await this.apiFetch(`/api/admin/projects/${projectId}/media/${mediaId}`, {
                        method: 'PUT',
                        body: { isCover: true }
                    })
                    await this.loadModuleData('projects')
                    this.editingProject = this.projectsList.find((p) => p.id === projectId) || null
                    await portfolioStore.refresh()
                    this.showToast('Cover image updated.')
                }
                catch (err)
                {
                    this.showToast(err.message, true)
                }
                return
            }

            if (target.classList.contains('js-attach-media-to-project'))
            {
                const projectId = Number(target.dataset.projectId)
                const url = target.dataset.url
                const altText = target.dataset.alt || ''
                if (!projectId || !url) return
                try
                {
                    await this.apiFetch(`/api/admin/projects/${projectId}/media`, {
                        method: 'POST',
                        body: { imageUrl: url, altText, isCover: false }
                    })
                    await this.loadModuleData('projects')
                    this.editingProject = this.projectsList.find((p) => p.id === projectId) || null
                    await portfolioStore.refresh()
                    this.showToast('Media added to project gallery.')
                }
                catch (err)
                {
                    this.showToast(err.message, true)
                }
                return
            }

            // Media Manager delete / copy
            if (target.classList.contains('js-delete-asset'))
            {
                const id = Number(target.dataset.id)
                try
                {
                    await this.apiFetch(`/api/admin/media/${id}`, { method: 'DELETE' })
                    await this.loadModuleData('media')
                    this.showToast('Media file deleted.')
                }
                catch (err)
                {
                    this.showToast(err.message, true)
                }
                return
            }

            if (target.classList.contains('js-copy-url'))
            {
                const url = target.dataset.url || ''
                navigator.clipboard?.writeText(url).catch(() => {})
                this.showToast(`Copied URL: ${url}`)
                return
            }

            // Skills actions
            if (target.classList.contains('js-new-skill'))
            {
                this.editingSkill = { slug: '', category: '', summary: '', items: [], sortOrder: this.skillsList.length + 1, published: true }
                this.render()
                return
            }
            if (target.classList.contains('js-edit-skill'))
            {
                const id = Number(target.dataset.id)
                this.editingSkill = this.skillsList.find((s) => s.id === id) || null
                this.render()
                return
            }
            if (target.classList.contains('js-delete-skill'))
            {
                const id = Number(target.dataset.id)
                await this.apiFetch(`/api/admin/skills/${id}`, { method: 'DELETE' })
                await this.loadModuleData('skills')
                await portfolioStore.refresh()
                this.showToast('Skill category deleted.')
                return
            }

            // Journey actions
            if (target.classList.contains('js-new-journey'))
            {
                this.editingJourney = { slug: '', title: '', subtitle: '', period: '', areaTag: 'Education', description: '', sortOrder: this.journeyList.length + 1, published: true }
                this.render()
                return
            }
            if (target.classList.contains('js-edit-journey'))
            {
                const id = Number(target.dataset.id)
                this.editingJourney = this.journeyList.find((j) => j.id === id) || null
                this.render()
                return
            }
            if (target.classList.contains('js-delete-journey'))
            {
                const id = Number(target.dataset.id)
                await this.apiFetch(`/api/admin/journey/${id}`, { method: 'DELETE' })
                await this.loadModuleData('journey')
                await portfolioStore.refresh()
                this.showToast('Milestone deleted.')
                return
            }

            // Services actions
            if (target.classList.contains('js-new-service'))
            {
                this.editingService = { slug: '', title: '', tier: 'established', tierLabel: 'Established Service', description: '', technologies: [], sortOrder: this.servicesList.length + 1, published: true }
                this.render()
                return
            }
            if (target.classList.contains('js-edit-service'))
            {
                const id = Number(target.dataset.id)
                this.editingService = this.servicesList.find((s) => s.id === id) || null
                this.render()
                return
            }
            if (target.classList.contains('js-delete-service'))
            {
                const id = Number(target.dataset.id)
                await this.apiFetch(`/api/admin/services/${id}`, { method: 'DELETE' })
                await this.loadModuleData('services')
                await portfolioStore.refresh()
                this.showToast('Service deleted.')
                return
            }

            // Messages actions
            if (target.classList.contains('js-msg-status'))
            {
                const id = Number(target.dataset.id)
                const status = target.dataset.status
                await this.apiFetch(`/api/admin/messages/${id}`, {
                    method: 'PATCH',
                    body: { status }
                })
                await this.loadModuleData('settings')
                this.showToast(`Message marked ${status}.`)
                return
            }
            if (target.classList.contains('js-delete-msg'))
            {
                const id = Number(target.dataset.id)
                await this.apiFetch(`/api/admin/messages/${id}`, { method: 'DELETE' })
                await this.loadModuleData('settings')
                this.showToast('Message deleted.')
                return
            }
            if (target.dataset.msgFilter)
            {
                this.messageFilter = target.dataset.msgFilter
                this.render()
                return
            }
        })

        this.container.addEventListener('change', async (e) =>
        {
            const input = e.target
            if (!(input instanceof HTMLInputElement)) return

            if (input.classList.contains('js-project-search-input'))
            {
                this.projectSearch = input.value
                this.render()
                return
            }

            if (input.classList.contains('js-media-upload-input') && input.files?.length)
            {
                try
                {
                    for (const file of Array.from(input.files))
                    {
                        await this.uploadFile(file)
                    }
                    await this.loadModuleData(this.activeModule)
                    this.showToast(`Uploaded ${input.files.length} file(s).`)
                }
                catch (err)
                {
                    this.showToast(err.message, true)
                }
                input.value = ''
                return
            }

            if (input.classList.contains('js-upload-profile-portrait') && input.files?.[0])
            {
                try
                {
                    const asset = await this.uploadFile(input.files[0], 'Sanjaya Lakshan portrait')
                    const targetField = this.container.querySelector('input[name="profileImageUrl"]')
                    if (targetField) targetField.value = asset.url
                    this.showToast('Portrait uploaded. Click Save Profile to apply.')
                }
                catch (err)
                {
                    this.showToast(err.message, true)
                }
                input.value = ''
                return
            }

            if (input.classList.contains('js-upload-resume-pdf') && input.files?.[0])
            {
                try
                {
                    const asset = await this.uploadFile(input.files[0], 'Sanjaya Lakshan CV')
                    const targetField = this.container.querySelector('input[name="resumeUrl"]')
                    if (targetField) targetField.value = asset.url
                    this.showToast('CV PDF uploaded. Click Save Profile to publish.')
                }
                catch (err)
                {
                    this.showToast(err.message, true)
                }
                input.value = ''
                return
            }

            if (input.classList.contains('js-upload-project-gallery') && input.files?.length)
            {
                const projectId = Number(input.dataset.projectId)
                if (!projectId) return
                try
                {
                    for (const file of Array.from(input.files))
                    {
                        const asset = await this.uploadFile(file, this.editingProject?.title || '')
                        await this.apiFetch(`/api/admin/projects/${projectId}/media`, {
                            method: 'POST',
                            body: { imageUrl: asset.url, altText: asset.altText || file.name }
                        })
                    }
                    await this.loadModuleData('projects')
                    this.editingProject = this.projectsList.find((p) => p.id === projectId) || null
                    await portfolioStore.refresh()
                    this.showToast('Screenshot(s) uploaded and attached.')
                }
                catch (err)
                {
                    this.showToast(err.message, true)
                }
                input.value = ''
            }
        })

        this.container.addEventListener('submit', async (e) =>
        {
            const form = e.target
            if (!(form instanceof HTMLFormElement)) return
            e.preventDefault()

            const fd = new FormData(form)
            const splitLines = (name) =>
                String(fd.get(name) || '')
                    .split(/\r?\n/)
                    .map((s) => s.trim())
                    .filter(Boolean)
            const splitComma = (name) =>
                String(fd.get(name) || '')
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean)

            try
            {
                if (form.classList.contains('js-profile-form'))
                {
                    const currentVis = this.profileData?.sectionVisibility || {}
                    await this.apiFetch('/api/admin/profile', {
                        method: 'PUT',
                        body: {
                            ...this.profileData,
                            fullName: String(fd.get('fullName') || ''),
                            displayName: String(fd.get('displayName') || ''),
                            shortName: String(fd.get('shortName') || ''),
                            title: String(fd.get('title') || ''),
                            educationLabel: String(fd.get('educationLabel') || ''),
                            educationInstitution: String(fd.get('educationInstitution') || ''),
                            educationPeriod: String(fd.get('educationPeriod') || ''),
                            location: String(fd.get('location') || ''),
                            experienceRole: String(fd.get('experienceRole') || ''),
                            experienceNote: String(fd.get('experienceNote') || ''),
                            languages: splitComma('languages'),
                            introduction: splitLines('introduction'),
                            email: String(fd.get('email') || ''),
                            phone: String(fd.get('phone') || ''),
                            githubUrl: String(fd.get('githubUrl') || ''),
                            linkedinUrl: String(fd.get('linkedinUrl') || ''),
                            profileImageUrl: String(fd.get('profileImageUrl') || '').trim() || null,
                            profileImageAlt: String(fd.get('profileImageAlt') || '').trim() || null,
                            resumeUrl: String(fd.get('resumeUrl') || '').trim() || null,
                            sectionVisibility: currentVis
                        }
                    })
                    await this.loadModuleData('profile')
                    await portfolioStore.refresh()
                    this.showToast('Profile & CV updated.')
                    return
                }

                if (form.classList.contains('js-settings-form'))
                {
                    await this.apiFetch('/api/admin/profile', {
                        method: 'PUT',
                        body: {
                            ...this.profileData,
                            seoTitle: String(fd.get('seoTitle') || '').trim() || null,
                            seoDescription: String(fd.get('seoDescription') || '').trim() || null,
                            socialShareImageUrl: String(fd.get('socialShareImageUrl') || '').trim() || null,
                            sectionVisibility: {
                                about: form.querySelector('input[name="vis_about"]')?.checked !== false,
                                projects: form.querySelector('input[name="vis_projects"]')?.checked !== false,
                                skills: form.querySelector('input[name="vis_skills"]')?.checked !== false,
                                journey: form.querySelector('input[name="vis_journey"]')?.checked !== false,
                                services: form.querySelector('input[name="vis_services"]')?.checked !== false,
                                contact: form.querySelector('input[name="vis_contact"]')?.checked !== false,
                                world3d: form.querySelector('input[name="vis_world3d"]')?.checked !== false
                            }
                        }
                    })
                    await this.loadModuleData('settings')
                    await portfolioStore.refresh()
                    this.showToast('Website SEO & visibility settings saved.')
                    return
                }

                if (form.classList.contains('js-project-form'))
                {
                    const projectId = Number(form.dataset.id || 0)
                    const payload = {
                        slug: String(fd.get('slug') || ''),
                        title: String(fd.get('title') || ''),
                        category: String(fd.get('category') || ''),
                        galleryCategories: splitComma('galleryCategories'),
                        status: String(fd.get('status') || ''),
                        statusType: String(fd.get('statusType') || 'personal'),
                        featured: Boolean(form.querySelector('input[name="featured"]')?.checked),
                        published: Boolean(form.querySelector('input[name="published"]')?.checked),
                        sortOrder: Number(fd.get('sortOrder') || 0),
                        projectDate: String(fd.get('projectDate') || '').trim() || null,
                        role: String(fd.get('role') || ''),
                        shortSummary: String(fd.get('shortSummary') || ''),
                        overview: String(fd.get('overview') || ''),
                        problemSolved: String(fd.get('problemSolved') || '').trim() || null,
                        objectives: splitLines('objectives'),
                        implementedFeatures: splitLines('implementedFeatures'),
                        plannedFeatures: splitLines('plannedFeatures'),
                        technologies: splitComma('technologies'),
                        contribution: String(fd.get('contribution') || '').trim() || null,
                        implementationDetails: String(fd.get('implementationDetails') || ''),
                        challenges: String(fd.get('challenges') || '').trim() || null,
                        solutions: String(fd.get('solutions') || '').trim() || null,
                        results: String(fd.get('results') || '').trim() || null,
                        liveUrl: String(fd.get('liveUrl') || '').trim() || null,
                        repoUrl: String(fd.get('repoUrl') || '').trim() || null,
                        docsUrl: String(fd.get('docsUrl') || '').trim() || null,
                        videoUrl: String(fd.get('videoUrl') || '').trim() || null,
                        coverImageUrl: String(fd.get('coverImageUrl') || '').trim() || null,
                        coverImageAlt: String(fd.get('coverImageAlt') || '').trim() || null
                    }
                    if (projectId > 0)
                    {
                        await this.apiFetch(`/api/admin/projects/${projectId}`, { method: 'PUT', body: payload })
                    }
                    else
                    {
                        const created = await this.apiFetch('/api/admin/projects', { method: 'POST', body: payload })
                        this.editingProject = created.project
                    }
                    await this.loadModuleData('projects')
                    if (projectId > 0)
                        this.editingProject = this.projectsList.find((p) => p.id === projectId) || null
                    await portfolioStore.refresh()
                    this.showToast('Project saved.')
                    return
                }

                if (form.classList.contains('js-skill-form'))
                {
                    const id = Number(form.dataset.id || 0)
                    const payload = {
                        slug: String(fd.get('slug') || fd.get('category') || ''),
                        category: String(fd.get('category') || ''),
                        summary: String(fd.get('summary') || ''),
                        items: splitComma('items'),
                        sortOrder: Number(fd.get('sortOrder') || 0),
                        published: Boolean(form.querySelector('input[name="published"]')?.checked)
                    }
                    await this.apiFetch(id > 0 ? `/api/admin/skills/${id}` : '/api/admin/skills', {
                        method: id > 0 ? 'PUT' : 'POST',
                        body: payload
                    })
                    this.editingSkill = null
                    await this.loadModuleData('skills')
                    await portfolioStore.refresh()
                    this.showToast('Skill category saved.')
                    return
                }

                if (form.classList.contains('js-journey-form'))
                {
                    const id = Number(form.dataset.id || 0)
                    const payload = {
                        slug: String(fd.get('slug') || fd.get('title') || ''),
                        title: String(fd.get('title') || ''),
                        subtitle: String(fd.get('subtitle') || ''),
                        period: String(fd.get('period') || ''),
                        areaTag: String(fd.get('areaTag') || ''),
                        description: String(fd.get('description') || ''),
                        sortOrder: Number(fd.get('sortOrder') || 0),
                        published: Boolean(form.querySelector('input[name="published"]')?.checked)
                    }
                    await this.apiFetch(id > 0 ? `/api/admin/journey/${id}` : '/api/admin/journey', {
                        method: id > 0 ? 'PUT' : 'POST',
                        body: payload
                    })
                    this.editingJourney = null
                    await this.loadModuleData('journey')
                    await portfolioStore.refresh()
                    this.showToast('Journey milestone saved.')
                    return
                }

                if (form.classList.contains('js-service-form'))
                {
                    const id = Number(form.dataset.id || 0)
                    const payload = {
                        slug: String(fd.get('slug') || fd.get('title') || ''),
                        title: String(fd.get('title') || ''),
                        tier: String(fd.get('tier') || 'established'),
                        tierLabel: String(fd.get('tierLabel') || ''),
                        description: String(fd.get('description') || ''),
                        technologies: splitComma('technologies'),
                        sortOrder: Number(fd.get('sortOrder') || 0),
                        published: Boolean(form.querySelector('input[name="published"]')?.checked)
                    }
                    await this.apiFetch(id > 0 ? `/api/admin/services/${id}` : '/api/admin/services', {
                        method: id > 0 ? 'PUT' : 'POST',
                        body: payload
                    })
                    this.editingService = null
                    await this.loadModuleData('services')
                    await portfolioStore.refresh()
                    this.showToast('Service saved.')
                }
            }
            catch (err)
            {
                this.showToast(err.message || 'Save failed', true)
            }
        })
    }

    render()
    {
        if (this.authState === 'loading')
        {
            this.container.innerHTML = `
                <div class="admin-auth-shell">
                    <div class="admin-auth-card">
                        <p class="admin-kicker">SANJAYA LAKSHAN CMS</p>
                        <h1>Verifying Session</h1>
                        <p class="admin-muted">Checking administrator authorization…</p>
                    </div>
                </div>
            `
            return
        }

        if (this.authState === 'signed_out' || this.authState === 'forbidden')
        {
            this.container.innerHTML = `
                <div class="admin-auth-shell">
                    <div class="admin-auth-card">
                        <p class="admin-kicker">PORTFOLIO ADMIN CMS</p>
                        <h1>${this.authState === 'forbidden' ? 'Access Restricted' : 'Administrator Sign In'}</h1>
                        <p class="admin-muted">
                            Sign in with an authorized Google account to manage projects, media assets, skills, journey milestones, services, SEO settings, and contact inquiries.
                        </p>
                        ${this.authError ? `<p class="admin-error-box">${escapeHtml(this.authError)}</p>` : ''}
                        <div class="admin-auth-actions">
                            <button type="button" class="classic-btn primary js-admin-signin">Sign in with Google</button>
                            ${this.authState === 'forbidden' ? '<button type="button" class="classic-btn ghost js-admin-signout">Sign Out</button>' : ''}
                            <a href="/" data-route="/" class="classic-btn ghost">Back to Portfolio</a>
                        </div>
                    </div>
                </div>
            `
            return
        }

        const toastHtml = this.toast
            ? `<div class="admin-toast ${this.toast.isError ? 'is-error' : ''} js-admin-toast" role="status">${escapeHtml(this.toast.message)}</div>`
            : ''

        this.container.innerHTML = `
            <div class="admin-layout">
                <aside class="admin-sidebar">
                    <div class="admin-brand">
                        <span class="admin-brand-mark">SL</span>
                        <div>
                            <div class="admin-brand-title">Portfolio CMS</div>
                            <div class="admin-brand-sub">${escapeHtml(this.user?.email || '')}</div>
                        </div>
                    </div>
                    <nav class="admin-nav" aria-label="Admin sections">
                        ${MODULES.map(
                            (m) => `<button type="button" class="admin-nav-btn ${this.activeModule === m.id ? 'is-active' : ''}" data-module="${m.id}">${escapeHtml(m.label)}</button>`
                        ).join('')}
                    </nav>
                    <div class="admin-sidebar-footer">
                        <a href="/" data-route="/" class="admin-nav-btn">View Live Portfolio</a>
                        <button type="button" class="admin-nav-btn js-admin-signout">Sign Out</button>
                    </div>
                </aside>
                <main class="admin-main">
                    ${toastHtml}
                    ${this.renderActiveModule()}
                </main>
            </div>
        `
    }

    renderActiveModule()
    {
        if (this.activeModule === 'overview') return this.renderOverview()
        if (this.activeModule === 'profile') return this.renderProfile()
        if (this.activeModule === 'projects') return this.renderProjects()
        if (this.activeModule === 'media') return this.renderMedia()
        if (this.activeModule === 'skills') return this.renderSkills()
        if (this.activeModule === 'journey') return this.renderJourney()
        if (this.activeModule === 'services') return this.renderServices()
        if (this.activeModule === 'settings') return this.renderSettings()
        return ''
    }

    renderOverview()
    {
        const c = this.overviewData?.counts || {}
        const recentMessages = this.overviewData?.recentMessages || []
        const recentLogs = this.overviewData?.recentLogs || []
        return `
            <header class="admin-page-head">
                <div>
                    <p class="admin-kicker">MODULE 01 / OVERVIEW</p>
                    <h1>Dashboard Overview</h1>
                </div>
                <div class="admin-head-actions">
                    <button type="button" class="classic-btn primary" data-quick-module="projects">Manage Projects</button>
                    <button type="button" class="classic-btn ghost" data-quick-module="media">Upload Media</button>
                </div>
            </header>
            <div class="admin-stats-grid">
                <div class="admin-stat-card"><span>Published Projects</span><strong>${c.publishedProjects ?? 0} / ${c.projects ?? 0}</strong></div>
                <div class="admin-stat-card"><span>Skill Categories</span><strong>${c.skills ?? 0}</strong></div>
                <div class="admin-stat-card"><span>Journey Milestones</span><strong>${c.journey ?? 0}</strong></div>
                <div class="admin-stat-card"><span>Services</span><strong>${c.services ?? 0}</strong></div>
                <div class="admin-stat-card"><span>Media Assets</span><strong>${c.mediaAssets ?? 0}</strong></div>
                <div class="admin-stat-card"><span>Unread Messages</span><strong>${c.unreadMessages ?? 0} / ${c.messages ?? 0}</strong></div>
            </div>
            <div class="admin-split-grid">
                <section class="admin-panel">
                    <h2>Recent Contact Messages</h2>
                    ${
                        recentMessages.length === 0
                            ? '<p class="admin-muted">No messages yet.</p>'
                            : `<ul class="admin-list">${recentMessages
                                  .map(
                                      (m) => `<li>
                                          <div><strong>${escapeHtml(m.senderName)}</strong> · <span>${escapeHtml(m.subject)}</span></div>
                                          <span class="admin-pill">${escapeHtml(m.status)}</span>
                                      </li>`
                                  )
                                  .join('')}</ul>`
                    }
                </section>
                <section class="admin-panel">
                    <h2>Recent Changes</h2>
                    ${
                        recentLogs.length === 0
                            ? '<p class="admin-muted">No edits logged yet.</p>'
                            : `<ul class="admin-list">${recentLogs
                                  .map(
                                      (l) => `<li>
                                          <div><strong>${escapeHtml(l.action)}</strong> ${escapeHtml(l.entityType)} ${l.details ? `· ${escapeHtml(l.details)}` : ''}</div>
                                          <span class="admin-muted">${new Date(l.createdAt).toLocaleDateString()}</span>
                                      </li>`
                                  )
                                  .join('')}</ul>`
                    }
                </section>
            </div>
        `
    }

    renderProfile()
    {
        const p = this.profileData || portfolioStore.profile
        return `
            <header class="admin-page-head">
                <div>
                    <p class="admin-kicker">MODULE 02 / PROFILE & CV</p>
                    <h1>Profile, Bio & Resume</h1>
                </div>
            </header>
            <form class="admin-form js-profile-form">
                <div class="admin-form-grid">
                    <label>Full Name<input name="fullName" required value="${escapeHtml(p.fullName)}" /></label>
                    <label>Display Name<input name="displayName" required value="${escapeHtml(p.displayName)}" /></label>
                    <label>Short Name<input name="shortName" required value="${escapeHtml(p.shortName)}" /></label>
                    <label>Headline Title<input name="title" required value="${escapeHtml(p.title)}" /></label>
                    <label>Education Label<input name="educationLabel" required value="${escapeHtml(p.educationLabel)}" /></label>
                    <label>Institution<input name="educationInstitution" required value="${escapeHtml(p.educationInstitution)}" /></label>
                    <label>Education Period<input name="educationPeriod" required value="${escapeHtml(p.educationPeriod)}" /></label>
                    <label>Location<input name="location" required value="${escapeHtml(p.location)}" /></label>
                    <label>Experience Role<input name="experienceRole" required value="${escapeHtml(p.experienceRole)}" /></label>
                    <label>Experience Note<input name="experienceNote" required value="${escapeHtml(p.experienceNote)}" /></label>
                    <label>Email<input name="email" type="email" required value="${escapeHtml(p.email)}" /></label>
                    <label>Phone<input name="phone" required value="${escapeHtml(p.phone)}" /></label>
                    <label>GitHub URL<input name="githubUrl" type="url" required value="${escapeHtml(p.githubUrl)}" /></label>
                    <label>LinkedIn URL<input name="linkedinUrl" type="url" required value="${escapeHtml(p.linkedinUrl)}" /></label>
                    <label>Languages (comma-separated)<input name="languages" value="${escapeHtml((p.languages || []).join(', '))}" /></label>
                    <label>Profile Portrait URL
                        <input name="profileImageUrl" value="${escapeHtml(p.profileImageUrl || '')}" placeholder="Leave empty for monogram" />
                        <span class="admin-upload-inline">Upload portrait: <input type="file" accept="image/png,image/jpeg,image/webp" class="js-upload-profile-portrait" /></span>
                    </label>
                    <label>Portrait Alt Text<input name="profileImageAlt" value="${escapeHtml(p.profileImageAlt || '')}" /></label>
                    <label>CV / Resume PDF URL (only shown on site when filled)
                        <input name="resumeUrl" value="${escapeHtml(p.resumeUrl || '')}" placeholder="/uploads/cv.pdf or https://..." />
                        <span class="admin-upload-inline">Upload PDF: <input type="file" accept="application/pdf" class="js-upload-resume-pdf" /></span>
                    </label>
                </div>
                <label>Introduction Paragraphs (one per line)
                    <textarea name="introduction" rows="5">${escapeHtml((p.introduction || []).join('\n'))}</textarea>
                </label>
                <div class="admin-form-actions">
                    <button type="submit" class="classic-btn primary">Save Profile & CV</button>
                </div>
            </form>
        `
    }

    renderProjects()
    {
        if (this.editingProject)
        {
            const p = this.editingProject
            const gallery = Array.isArray(p.media) ? p.media : []
            return `
                <header class="admin-page-head">
                    <div>
                        <p class="admin-kicker">MODULE 03 / PROJECT EDITOR</p>
                        <h1>${p.id ? `Edit: ${escapeHtml(p.title)}` : 'Create New Project'}</h1>
                    </div>
                    <button type="button" class="classic-btn ghost js-cancel-edit">Back to List</button>
                </header>
                <form class="admin-form js-project-form" data-id="${p.id || 0}">
                    <div class="admin-form-grid">
                        <label>Title<input name="title" required value="${escapeHtml(p.title)}" /></label>
                        <label>URL Slug (/projects/slug)<input name="slug" required value="${escapeHtml(p.slug)}" /></label>
                        <label>Category<input name="category" required value="${escapeHtml(p.category)}" /></label>
                        <label>Gallery Tags (comma-separated)<input name="galleryCategories" value="${escapeHtml((p.galleryCategories || []).join(', '))}" /></label>
                        <label>Status Label<input name="status" required value="${escapeHtml(p.status)}" /></label>
                        <label>Status Type
                            <select name="statusType">
                                ${['personal', 'client', 'in-development', 'coursework', 'prototype']
                                    .map((st) => `<option value="${st}" ${p.statusType === st ? 'selected' : ''}>${st}</option>`)
                                    .join('')}
                            </select>
                        </label>
                        <label>Your Role<input name="role" required value="${escapeHtml(p.role)}" /></label>
                        <label>Date / Period<input name="projectDate" value="${escapeHtml(p.projectDate || '')}" /></label>
                        <label>Live Demo URL (optional)<input name="liveUrl" value="${escapeHtml(p.liveUrl || '')}" placeholder="https://..." /></label>
                        <label>GitHub Repository URL (optional)<input name="repoUrl" value="${escapeHtml(p.repoUrl || '')}" placeholder="https://github.com/..." /></label>
                        <label>Docs URL (optional)<input name="docsUrl" value="${escapeHtml(p.docsUrl || '')}" /></label>
                        <label>Video URL (optional)<input name="videoUrl" value="${escapeHtml(p.videoUrl || '')}" /></label>
                        <label>Cover Image URL<input name="coverImageUrl" value="${escapeHtml(p.coverImageUrl || '')}" /></label>
                        <label>Cover Alt Text<input name="coverImageAlt" value="${escapeHtml(p.coverImageAlt || '')}" /></label>
                        <label>Sort Order<input name="sortOrder" type="number" value="${Number(p.sortOrder || 0)}" /></label>
                    </div>
                    <div class="admin-checks-row">
                        <label class="admin-check"><input type="checkbox" name="featured" ${p.featured ? 'checked' : ''} /> Featured Project</label>
                        <label class="admin-check"><input type="checkbox" name="published" ${p.published !== false ? 'checked' : ''} /> Published on Website</label>
                    </div>
                    <label>Short Summary (Card Description)<textarea name="shortSummary" rows="2" required>${escapeHtml(p.shortSummary)}</textarea></label>
                    <label>Overview<textarea name="overview" rows="3" required>${escapeHtml(p.overview)}</textarea></label>
                    <label>Problem Being Solved<textarea name="problemSolved" rows="3">${escapeHtml(p.problemSolved || '')}</textarea></label>
                    <label>Main Objectives (one per line)<textarea name="objectives" rows="3">${escapeHtml((p.objectives || []).join('\n'))}</textarea></label>
                    <label>Implemented Features (one per line)<textarea name="implementedFeatures" rows="4">${escapeHtml((p.implementedFeatures || []).join('\n'))}</textarea></label>
                    <label>Planned / Next Features (one per line)<textarea name="plannedFeatures" rows="3">${escapeHtml((p.plannedFeatures || []).join('\n'))}</textarea></label>
                    <label>Technologies (comma-separated)<input name="technologies" value="${escapeHtml((p.technologies || []).join(', '))}" /></label>
                    <label>Role & Contribution<textarea name="contribution" rows="2">${escapeHtml(p.contribution || '')}</textarea></label>
                    <label>Implementation & Architecture Details<textarea name="implementationDetails" rows="3" required>${escapeHtml(p.implementationDetails)}</textarea></label>
                    <div class="admin-form-grid">
                        <label>Challenges<textarea name="challenges" rows="3">${escapeHtml(p.challenges || '')}</textarea></label>
                        <label>Solutions<textarea name="solutions" rows="3">${escapeHtml(p.solutions || '')}</textarea></label>
                    </div>
                    <label>Results / Outcomes<textarea name="results" rows="2">${escapeHtml(p.results || '')}</textarea></label>
                    <div class="admin-form-actions">
                        <button type="submit" class="classic-btn primary">Save Project</button>
                        <button type="button" class="classic-btn ghost js-cancel-edit">Cancel</button>
                    </div>
                </form>
                ${
                    p.id
                        ? `<section class="admin-panel" style="margin-top:24px;">
                            <div class="admin-panel-head">
                                <h2>Project Gallery Screenshots</h2>
                                <label class="classic-btn primary">Upload Screenshot(s)
                                    <input type="file" multiple accept="image/png,image/jpeg,image/webp" class="js-upload-project-gallery" data-project-id="${p.id}" hidden />
                                </label>
                            </div>
                            <div class="admin-media-grid">
                                ${gallery
                                    .map(
                                        (m) => `<div class="admin-media-card">
                                            <img src="${escapeHtml(m.imageUrl)}" alt="${escapeHtml(m.altText || '')}" />
                                            <div class="admin-media-meta">
                                                <strong>${m.isCover ? 'Cover Image' : 'Screenshot'}</strong>
                                                <span>${escapeHtml(m.altText || m.imageUrl)}</span>
                                                <div class="admin-row-actions">
                                                    <button type="button" class="classic-btn ghost js-set-project-cover" data-project-id="${p.id}" data-media-id="${m.id}">Set Cover</button>
                                                    <button type="button" class="classic-btn ghost js-delete-project-media" data-project-id="${p.id}" data-media-id="${m.id}">Remove</button>
                                                </div>
                                            </div>
                                        </div>`
                                    )
                                    .join('')}
                            </div>
                            ${
                                this.mediaList.length > 0
                                    ? `<div style="margin-top:16px;">
                                        <p class="admin-muted">Attach from Media Library:</p>
                                        <div class="admin-chip-row">
                                            ${this.mediaList
                                                .filter((a) => a.mimeType.startsWith('image/'))
                                                .map(
                                                    (a) => `<button type="button" class="admin-chip-btn js-attach-media-to-project" data-project-id="${p.id}" data-url="${escapeHtml(a.url)}" data-alt="${escapeHtml(a.altText || a.originalName)}">+ ${escapeHtml(a.originalName)}</button>`
                                                )
                                                .join('')}
                                        </div>
                                    </div>`
                                    : ''
                            }
                        </section>`
                        : ''
                }
            `
        }

        const q = this.projectSearch.trim().toLowerCase()
        const filtered = this.projectsList.filter(
            (p) => !q || p.title.toLowerCase().includes(q) || p.category.toLowerCase().includes(q)
        )

        return `
            <header class="admin-page-head">
                <div>
                    <p class="admin-kicker">MODULE 03 / PROJECTS</p>
                    <h1>Projects (${this.projectsList.length})</h1>
                </div>
                <div class="admin-head-actions">
                    <input type="search" class="admin-search js-project-search-input" placeholder="Search projects…" value="${escapeHtml(this.projectSearch)}" />
                    <button type="button" class="classic-btn primary js-new-project">+ New Project</button>
                </div>
            </header>
            <div class="admin-table-wrap">
                <table class="admin-table">
                    <thead>
                        <tr><th>Order</th><th>Project</th><th>Category</th><th>Status</th><th>Visibility</th><th>Actions</th></tr>
                    </thead>
                    <tbody>
                        ${filtered
                            .map(
                                (p) => `<tr>
                                    <td>
                                        <button type="button" class="admin-icon-btn js-move-project" data-id="${p.id}" data-dir="-1" title="Move up">↑</button>
                                        <button type="button" class="admin-icon-btn js-move-project" data-id="${p.id}" data-dir="1" title="Move down">↓</button>
                                    </td>
                                    <td><strong>${escapeHtml(p.title)}</strong><div class="admin-muted">/projects/${escapeHtml(p.slug)}</div></td>
                                    <td>${escapeHtml(p.category)}</td>
                                    <td>${escapeHtml(p.status)} ${p.featured ? '<span class="admin-pill">Featured</span>' : ''}</td>
                                    <td>${p.published ? '<span class="admin-pill">Published</span>' : '<span class="admin-pill is-draft">Draft</span>'}</td>
                                    <td class="admin-row-actions">
                                        <button type="button" class="classic-btn ghost js-edit-project" data-id="${p.id}">Edit</button>
                                        <button type="button" class="classic-btn ghost js-delete-project" data-id="${p.id}">Delete</button>
                                    </td>
                                </tr>`
                            )
                            .join('')}
                    </tbody>
                </table>
            </div>
        `
    }

    renderMedia()
    {
        return `
            <header class="admin-page-head">
                <div>
                    <p class="admin-kicker">MODULE 04 / MEDIA MANAGER</p>
                    <h1>Uploaded Images & Files</h1>
                </div>
                <label class="classic-btn primary">Upload File(s)
                    <input type="file" multiple accept="image/png,image/jpeg,image/webp,application/pdf" class="js-media-upload-input" hidden />
                </label>
            </header>
            <div class="admin-media-grid">
                ${
                    this.mediaList.length === 0
                        ? '<p class="admin-muted">No files uploaded yet. Upload PNG, JPG, WebP, or PDF files up to 10 MB.</p>'
                        : this.mediaList
                              .map(
                                  (a) => `<div class="admin-media-card">
                                      ${
                                          a.mimeType === 'application/pdf'
                                              ? '<div class="admin-pdf-badge">PDF</div>'
                                              : `<img src="${escapeHtml(a.url)}" alt="${escapeHtml(a.altText || a.originalName)}" />`
                                      }
                                      <div class="admin-media-meta">
                                          <strong>${escapeHtml(a.originalName)}</strong>
                                          <span>${Math.round(a.sizeBytes / 1024)} KB · ${escapeHtml(a.mimeType)}</span>
                                          <div class="admin-row-actions">
                                              <button type="button" class="classic-btn ghost js-copy-url" data-url="${escapeHtml(a.url)}">Copy URL</button>
                                              <button type="button" class="classic-btn ghost js-delete-asset" data-id="${a.id}">Delete</button>
                                          </div>
                                      </div>
                                  </div>`
                              )
                              .join('')
                }
            </div>
        `
    }

    renderSkills()
    {
        if (this.editingSkill)
        {
            const s = this.editingSkill
            return `
                <header class="admin-page-head">
                    <div><p class="admin-kicker">MODULE 05 / SKILLS</p><h1>${s.id ? 'Edit Skill Group' : 'New Skill Group'}</h1></div>
                    <button type="button" class="classic-btn ghost js-cancel-edit">Back</button>
                </header>
                <form class="admin-form js-skill-form" data-id="${s.id || 0}">
                    <div class="admin-form-grid">
                        <label>Category Title<input name="category" required value="${escapeHtml(s.category)}" /></label>
                        <label>Slug<input name="slug" required value="${escapeHtml(s.slug)}" /></label>
                        <label>Sort Order<input name="sortOrder" type="number" value="${Number(s.sortOrder || 0)}" /></label>
                    </div>
                    <label>Summary<textarea name="summary" rows="2" required>${escapeHtml(s.summary)}</textarea></label>
                    <label>Skills / Tools (comma-separated)<input name="items" required value="${escapeHtml((s.items || []).join(', '))}" /></label>
                    <label class="admin-check"><input type="checkbox" name="published" ${s.published !== false ? 'checked' : ''} /> Published</label>
                    <div class="admin-form-actions"><button type="submit" class="classic-btn primary">Save Skill Category</button></div>
                </form>
            `
        }

        return `
            <header class="admin-page-head">
                <div><p class="admin-kicker">MODULE 05 / SKILLS</p><h1>Skills & Technologies</h1></div>
                <button type="button" class="classic-btn primary js-new-skill">+ New Category</button>
            </header>
            <div class="admin-cards-list">
                ${this.skillsList
                    .map(
                        (s) => `<article class="admin-panel">
                            <div class="admin-panel-head">
                                <div><h3>${escapeHtml(s.category)}</h3><p class="admin-muted">${escapeHtml(s.summary)}</p></div>
                                <div class="admin-row-actions">
                                    <button type="button" class="classic-btn ghost js-edit-skill" data-id="${s.id}">Edit</button>
                                    <button type="button" class="classic-btn ghost js-delete-skill" data-id="${s.id}">Delete</button>
                                </div>
                            </div>
                            <p>${escapeHtml((s.items || []).join(' · '))}</p>
                        </article>`
                    )
                    .join('')}
            </div>
        `
    }

    renderJourney()
    {
        if (this.editingJourney)
        {
            const j = this.editingJourney
            return `
                <header class="admin-page-head">
                    <div><p class="admin-kicker">MODULE 06 / JOURNEY</p><h1>${j.id ? 'Edit Milestone' : 'New Milestone'}</h1></div>
                    <button type="button" class="classic-btn ghost js-cancel-edit">Back</button>
                </header>
                <form class="admin-form js-journey-form" data-id="${j.id || 0}">
                    <div class="admin-form-grid">
                        <label>Title<input name="title" required value="${escapeHtml(j.title)}" /></label>
                        <label>Slug<input name="slug" required value="${escapeHtml(j.slug)}" /></label>
                        <label>Subtitle / Institution<input name="subtitle" required value="${escapeHtml(j.subtitle)}" /></label>
                        <label>Period<input name="period" required value="${escapeHtml(j.period)}" /></label>
                        <label>Area Tag<input name="areaTag" required value="${escapeHtml(j.areaTag)}" /></label>
                        <label>Sort Order<input name="sortOrder" type="number" value="${Number(j.sortOrder || 0)}" /></label>
                    </div>
                    <label>Description<textarea name="description" rows="4" required>${escapeHtml(j.description)}</textarea></label>
                    <label class="admin-check"><input type="checkbox" name="published" ${j.published !== false ? 'checked' : ''} /> Published</label>
                    <div class="admin-form-actions"><button type="submit" class="classic-btn primary">Save Milestone</button></div>
                </form>
            `
        }

        return `
            <header class="admin-page-head">
                <div><p class="admin-kicker">MODULE 06 / JOURNEY</p><h1>Education & Career Journey</h1></div>
                <button type="button" class="classic-btn primary js-new-journey">+ New Milestone</button>
            </header>
            <div class="admin-cards-list">
                ${this.journeyList
                    .map(
                        (j) => `<article class="admin-panel">
                            <div class="admin-panel-head">
                                <div><h3>${escapeHtml(j.title)}</h3><p class="admin-muted">${escapeHtml(j.subtitle)} · ${escapeHtml(j.period)} · ${escapeHtml(j.areaTag)}</p></div>
                                <div class="admin-row-actions">
                                    <button type="button" class="classic-btn ghost js-edit-journey" data-id="${j.id}">Edit</button>
                                    <button type="button" class="classic-btn ghost js-delete-journey" data-id="${j.id}">Delete</button>
                                </div>
                            </div>
                            <p>${escapeHtml(j.description)}</p>
                        </article>`
                    )
                    .join('')}
            </div>
        `
    }

    renderServices()
    {
        if (this.editingService)
        {
            const s = this.editingService
            return `
                <header class="admin-page-head">
                    <div><p class="admin-kicker">MODULE 07 / SERVICES</p><h1>${s.id ? 'Edit Service' : 'New Service'}</h1></div>
                    <button type="button" class="classic-btn ghost js-cancel-edit">Back</button>
                </header>
                <form class="admin-form js-service-form" data-id="${s.id || 0}">
                    <div class="admin-form-grid">
                        <label>Title<input name="title" required value="${escapeHtml(s.title)}" /></label>
                        <label>Slug<input name="slug" required value="${escapeHtml(s.slug)}" /></label>
                        <label>Tier
                            <select name="tier">
                                <option value="established" ${s.tier === 'established' ? 'selected' : ''}>established</option>
                                <option value="exploratory" ${s.tier === 'exploratory' ? 'selected' : ''}>exploratory</option>
                            </select>
                        </label>
                        <label>Tier Label<input name="tierLabel" required value="${escapeHtml(s.tierLabel)}" /></label>
                        <label>Sort Order<input name="sortOrder" type="number" value="${Number(s.sortOrder || 0)}" /></label>
                    </div>
                    <label>Description<textarea name="description" rows="3" required>${escapeHtml(s.description)}</textarea></label>
                    <label>Technologies (comma-separated)<input name="technologies" value="${escapeHtml((s.technologies || []).join(', '))}" /></label>
                    <label class="admin-check"><input type="checkbox" name="published" ${s.published !== false ? 'checked' : ''} /> Published</label>
                    <div class="admin-form-actions"><button type="submit" class="classic-btn primary">Save Service</button></div>
                </form>
            `
        }

        return `
            <header class="admin-page-head">
                <div><p class="admin-kicker">MODULE 07 / SERVICES</p><h1>Services & Capabilities</h1></div>
                <button type="button" class="classic-btn primary js-new-service">+ New Service</button>
            </header>
            <div class="admin-cards-list">
                ${this.servicesList
                    .map(
                        (s) => `<article class="admin-panel">
                            <div class="admin-panel-head">
                                <div><h3>${escapeHtml(s.title)}</h3><p class="admin-muted">${escapeHtml(s.tierLabel)}</p></div>
                                <div class="admin-row-actions">
                                    <button type="button" class="classic-btn ghost js-edit-service" data-id="${s.id}">Edit</button>
                                    <button type="button" class="classic-btn ghost js-delete-service" data-id="${s.id}">Delete</button>
                                </div>
                            </div>
                            <p>${escapeHtml(s.description)}</p>
                        </article>`
                    )
                    .join('')}
            </div>
        `
    }

    renderSettings()
    {
        const p = this.profileData || portfolioStore.profile
        const vis = p.sectionVisibility || {}
        const messages = this.messagesList.filter(
            (m) => this.messageFilter === 'all' || m.status === this.messageFilter
        )

        return `
            <header class="admin-page-head">
                <div><p class="admin-kicker">MODULE 08 / SETTINGS & INBOX</p><h1>Website Settings & Contact Messages</h1></div>
            </header>
            <section class="admin-panel">
                <h2>SEO & Section Visibility</h2>
                <form class="admin-form js-settings-form">
                    <div class="admin-form-grid">
                        <label>SEO Page Title<input name="seoTitle" value="${escapeHtml(p.seoTitle || '')}" /></label>
                        <label>Social Share Image URL<input name="socialShareImageUrl" value="${escapeHtml(p.socialShareImageUrl || '/social/share-image.png')}" /></label>
                    </div>
                    <label>SEO Meta Description<textarea name="seoDescription" rows="2">${escapeHtml(p.seoDescription || '')}</textarea></label>
                    <div class="admin-checks-row">
                        <label class="admin-check"><input type="checkbox" name="vis_about" ${vis.about !== false ? 'checked' : ''} /> About</label>
                        <label class="admin-check"><input type="checkbox" name="vis_projects" ${vis.projects !== false ? 'checked' : ''} /> Projects</label>
                        <label class="admin-check"><input type="checkbox" name="vis_skills" ${vis.skills !== false ? 'checked' : ''} /> Skills</label>
                        <label class="admin-check"><input type="checkbox" name="vis_journey" ${vis.journey !== false ? 'checked' : ''} /> Journey</label>
                        <label class="admin-check"><input type="checkbox" name="vis_services" ${vis.services !== false ? 'checked' : ''} /> Services</label>
                        <label class="admin-check"><input type="checkbox" name="vis_contact" ${vis.contact !== false ? 'checked' : ''} /> Contact</label>
                        <label class="admin-check"><input type="checkbox" name="vis_world3d" ${vis.world3d !== false ? 'checked' : ''} /> 3D World Button</label>
                    </div>
                    <div class="admin-form-actions"><button type="submit" class="classic-btn primary">Save Settings</button></div>
                </form>
            </section>
            <section class="admin-panel" style="margin-top:20px;">
                <div class="admin-panel-head">
                    <h2>Contact Inbox (${messages.length})</h2>
                    <div class="admin-row-actions">
                        ${['all', 'unread', 'read', 'archived']
                            .map((f) => `<button type="button" class="admin-chip-btn ${this.messageFilter === f ? 'is-active' : ''}" data-msg-filter="${f}">${f}</button>`)
                            .join('')}
                    </div>
                </div>
                <div class="admin-cards-list">
                    ${
                        messages.length === 0
                            ? '<p class="admin-muted">No contact messages in this view.</p>'
                            : messages
                                  .map(
                                      (m) => `<article class="admin-msg-card">
                                          <div class="admin-panel-head">
                                              <div>
                                                  <strong>${escapeHtml(m.senderName)}</strong> &lt;${escapeHtml(m.senderEmail)}&gt;
                                                  <div class="admin-muted">${escapeHtml(m.subject)} · ${new Date(m.createdAt).toLocaleString()}</div>
                                              </div>
                                              <span class="admin-pill">${escapeHtml(m.status)}</span>
                                          </div>
                                          <p>${escapeHtml(m.message)}</p>
                                          <div class="admin-row-actions">
                                              <button type="button" class="classic-btn ghost js-msg-status" data-id="${m.id}" data-status="read">Mark Read</button>
                                              <button type="button" class="classic-btn ghost js-msg-status" data-id="${m.id}" data-status="unread">Mark Unread</button>
                                              <button type="button" class="classic-btn ghost js-msg-status" data-id="${m.id}" data-status="archived">Archive</button>
                                              <button type="button" class="classic-btn ghost js-delete-msg" data-id="${m.id}">Delete</button>
                                          </div>
                                      </article>`
                                  )
                                  .join('')
                    }
                </div>
            </section>
        `
    }
}
