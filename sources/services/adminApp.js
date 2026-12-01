import {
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
        this.pendingConfirm = null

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
        this.editingExpIndex = -1
        this.editingHighlightIndex = -1
        this.editingCertIndex = -1

        this.messageFilter = 'all'
        this.projectSearch = ''
        this.projectVisibilityFilter = 'all' // all | published | draft
        this.unsubAuth = null
        this.keyHandler = null
        this.mounted = false
    }

    resetCachedData()
    {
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
        this.editingExpIndex = -1
        this.editingHighlightIndex = -1
        this.editingCertIndex = -1
        this.pendingConfirm = null
    }

    requestConfirm({ title, body, confirmLabel = 'Delete', onConfirm })
    {
        this.pendingConfirm = {
            title,
            body,
            confirmLabel,
            onConfirm
        }
        this.render()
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
        this.keyHandler = (e) =>
        {
            if (e.key === 'Escape' && this.pendingConfirm)
            {
                e.stopPropagation()
                this.pendingConfirm = null
                this.render()
            }
        }
        document.addEventListener('keydown', this.keyHandler)

        this.unsubAuth = onAuthChange(async (firebaseUser) =>
        {
            if (!firebaseUser)
            {
                this.user = null
                this.authState = 'signed_out'
                this.resetCachedData()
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
                    this.resetCachedData()
                    this.render()
                    return
                }

                this.user = meData.user
                if (meData.user.role !== 'admin')
                {
                    this.authState = 'forbidden'
                    this.authError = `Signed in as ${meData.user.email}, which does not have administrator permissions.`
                    this.resetCachedData()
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
                this.resetCachedData()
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
        if (this.keyHandler)
        {
            document.removeEventListener('keydown', this.keyHandler)
            this.keyHandler = null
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
                const [res, med] = await Promise.all([
                    this.apiFetch('/api/admin/journey'),
                    this.apiFetch('/api/admin/media')
                ])
                this.journeyList = res.journey || []
                this.mediaList = med.assets || []
            }
            else if (mod === 'services')
            {
                const [res, proj] = await Promise.all([
                    this.apiFetch('/api/admin/services'),
                    this.apiFetch('/api/admin/projects')
                ])
                this.servicesList = res.services || []
                this.projectsList = proj.projects || []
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

    async replaceAssetFile(assetId, file, altText = '')
    {
        const token = await getIdToken()
        if (!token) throw new Error('Authentication required')
        const res = await fetch(`/api/admin/media/${assetId}/replace`, {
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
            throw new Error(data.error || 'Replace failed')
        return data.asset
    }

    newEmptyProject()
    {
        return {
            slug: '',
            title: '',
            category: 'Web Application',
            status: 'Personal project',
            statusType: 'personal',
            featured: false,
            published: true,
            sortOrder: this.projectsList.length + 1,
            projectDate: '',
            year: '',
            role: 'Full-Stack Developer',
            teamType: 'Solo Project',
            shortSummary: '',
            overview: '',
            problemSolved: '',
            whyCreated: '',
            objectives: [],
            implementedFeatures: [],
            plannedFeatures: [],
            futureImprovements: [],
            technologies: [],
            contribution: '',
            architecture: '',
            implementationDetails: '',
            challenges: '',
            solutions: '',
            results: '',
            lessonsLearned: '',
            liveUrl: '',
            repoUrl: '',
            docsUrl: '',
            videoUrl: '',
            coverImageUrl: '',
            coverImageAlt: '',
            media: []
        }
    }

    async saveProfilePatch(patch, toastMessage)
    {
        const current = this.profileData || portfolioStore.profile
        const nextPayload = {
            ...current,
            ...patch
        }
        const saved = await this.apiFetch('/api/admin/profile', {
            method: 'PUT',
            body: nextPayload
        })
        this.profileData = saved.profile
        await portfolioStore.refresh()
        if (toastMessage)
            this.showToast(toastMessage)
        else
            this.render()
    }

    bindEvents()
    {
        this.container.addEventListener('click', async (e) =>
        {
            const target = e.target.closest('button, a[data-route]')
            if (!target) return

            if (target.classList.contains('js-confirm-cancel'))
            {
                this.pendingConfirm = null
                this.render()
                return
            }

            if (target.classList.contains('js-confirm-proceed'))
            {
                const action = this.pendingConfirm?.onConfirm
                this.pendingConfirm = null
                this.render()
                if (typeof action === 'function')
                    await action()
                return
            }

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
                this.editingExpIndex = -1
                this.editingHighlightIndex = -1
                this.editingCertIndex = -1
                await this.loadModuleData(this.activeModule)
                this.render()
                return
            }

            if (target.dataset.quickModule)
            {
                this.activeModule = target.dataset.quickModule
                if (target.dataset.visFilter)
                    this.projectVisibilityFilter = target.dataset.visFilter
                await this.loadModuleData(this.activeModule)
                if (target.dataset.newProject === '1')
                    this.editingProject = this.newEmptyProject()
                this.render()
                return
            }

            if (target.dataset.projVisFilter)
            {
                this.projectVisibilityFilter = target.dataset.projVisFilter
                this.render()
                return
            }

            // Project actions
            if (target.classList.contains('js-new-project'))
            {
                this.editingProject = this.newEmptyProject()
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

            if (target.classList.contains('js-toggle-publish-project'))
            {
                const id = Number(target.dataset.id)
                const nextPub = target.dataset.published !== 'true'
                try
                {
                    await this.apiFetch(`/api/admin/projects/${id}`, {
                        method: 'PATCH',
                        body: { published: nextPub }
                    })
                    await this.loadModuleData('projects')
                    await portfolioStore.refresh()
                    this.showToast(nextPub ? 'Project published.' : 'Project moved to drafts.')
                }
                catch (err)
                {
                    this.showToast(err.message, true)
                }
                return
            }

            if (target.classList.contains('js-delete-project'))
            {
                const id = Number(target.dataset.id)
                const title = target.dataset.title || 'this project'
                this.requestConfirm({
                    title: 'Delete Project',
                    body: `Permanently delete "${title}" and its gallery attachments? This cannot be undone.`,
                    confirmLabel: 'Delete Project',
                    onConfirm: async () =>
                    {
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
                    }
                })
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

            if (target.classList.contains('js-move-project-media'))
            {
                const projectId = Number(target.dataset.projectId)
                const mediaId = Number(target.dataset.mediaId)
                const dir = Number(target.dataset.dir)
                const gallery = Array.isArray(this.editingProject?.media) ? [...this.editingProject.media] : []
                const idx = gallery.findIndex((m) => m.id === mediaId)
                const swapIdx = idx + dir
                if (idx >= 0 && swapIdx >= 0 && swapIdx < gallery.length)
                {
                    const [item] = gallery.splice(idx, 1)
                    gallery.splice(swapIdx, 0, item)
                    try
                    {
                        await this.apiFetch(`/api/admin/projects/${projectId}/media/reorder`, {
                            method: 'PUT',
                            body: { ids: gallery.map((m) => m.id) }
                        })
                        await this.loadModuleData('projects')
                        this.editingProject = this.projectsList.find((p) => p.id === projectId) || null
                        await portfolioStore.refresh()
                        this.showToast('Gallery order updated.')
                    }
                    catch (err)
                    {
                        this.showToast(err.message, true)
                    }
                }
                return
            }

            if (target.classList.contains('js-save-project-media'))
            {
                const projectId = Number(target.dataset.projectId)
                const mediaId = Number(target.dataset.mediaId)
                const card = target.closest('.admin-media-card')
                const altText = card?.querySelector('.js-pm-alt')?.value?.trim() || ''
                const caption = card?.querySelector('.js-pm-caption')?.value?.trim() || ''
                try
                {
                    await this.apiFetch(`/api/admin/projects/${projectId}/media/${mediaId}`, {
                        method: 'PUT',
                        body: { altText, caption }
                    })
                    await this.loadModuleData('projects')
                    this.editingProject = this.projectsList.find((p) => p.id === projectId) || null
                    await portfolioStore.refresh()
                    this.showToast('Gallery item metadata saved.')
                }
                catch (err)
                {
                    this.showToast(err.message, true)
                }
                return
            }

            if (target.classList.contains('js-delete-project-media'))
            {
                const projectId = Number(target.dataset.projectId)
                const mediaId = Number(target.dataset.mediaId)
                this.requestConfirm({
                    title: 'Remove Gallery Image',
                    body: 'Remove this image from the project gallery?',
                    confirmLabel: 'Remove',
                    onConfirm: async () =>
                    {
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
                    }
                })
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

            // Media Manager save alt / delete / copy
            if (target.classList.contains('js-save-asset-alt'))
            {
                const id = Number(target.dataset.id)
                const card = target.closest('.admin-media-card')
                const altText = card?.querySelector('.js-asset-alt-input')?.value?.trim() || ''
                try
                {
                    await this.apiFetch(`/api/admin/media/${id}`, {
                        method: 'PATCH',
                        body: { altText }
                    })
                    await this.loadModuleData('media')
                    this.showToast('Asset alt text updated.')
                }
                catch (err)
                {
                    this.showToast(err.message, true)
                }
                return
            }

            if (target.classList.contains('js-delete-asset'))
            {
                const id = Number(target.dataset.id)
                const asset = this.mediaList.find((a) => a.id === id)
                const inUseCount = Number(asset?.usageCount || 0)
                const usageNote = inUseCount > 0
                    ? `WARNING: This file is currently referenced in ${inUseCount} place(s): ${(asset.usageLocations || []).join(', ')}. Deleting it may break those visuals unless replaced.`
                    : `Permanently delete "${asset?.originalName || 'this asset'}" from Media Library?`
                this.requestConfirm({
                    title: inUseCount > 0 ? 'Asset Is Currently In Use' : 'Delete Media Asset',
                    body: usageNote,
                    confirmLabel: inUseCount > 0 ? 'Delete Anyway' : 'Delete Asset',
                    onConfirm: async () =>
                    {
                        try
                        {
                            const suffix = inUseCount > 0 ? '?force=1' : ''
                            await this.apiFetch(`/api/admin/media/${id}${suffix}`, { method: 'DELETE' })
                            await this.loadModuleData('media')
                            this.showToast('Media file deleted.')
                        }
                        catch (err)
                        {
                            this.showToast(err.message, true)
                        }
                    }
                })
                return
            }

            if (target.classList.contains('js-copy-url'))
            {
                const url = target.dataset.url || ''
                navigator.clipboard?.writeText(url).catch(() => {})
                this.showToast(`Copied URL: ${url}`)
                return
            }

            // Profile Experience / Highlights / Certifications inline list CRUD
            if (target.classList.contains('js-add-exp'))
            {
                const current = this.profileData || portfolioStore.profile
                const list = Array.isArray(current.experienceEntries) ? [...current.experienceEntries] : []
                list.push({
                    id: `exp-${Date.now()}`,
                    role: 'Software Engineering Role',
                    organization: 'Organization',
                    period: 'Present',
                    location: 'Sri Lanka',
                    description: 'Summary of engineering practice and deliverables.',
                    responsibilities: [],
                    deliverables: [],
                    technologies: []
                })
                this.editingExpIndex = list.length - 1
                await this.saveProfilePatch({ experienceEntries: list }, 'New experience entry added.')
                return
            }
            if (target.classList.contains('js-edit-exp'))
            {
                const idx = Number(target.dataset.index)
                this.editingExpIndex = this.editingExpIndex === idx ? -1 : idx
                this.render()
                return
            }
            if (target.classList.contains('js-delete-exp'))
            {
                const idx = Number(target.dataset.index)
                const current = this.profileData || portfolioStore.profile
                const list = [...(current.experienceEntries || [])]
                const item = list[idx]
                this.requestConfirm({
                    title: 'Delete Experience Entry',
                    body: `Remove "${item?.role || 'this entry'}" from your Experience section?`,
                    confirmLabel: 'Remove Entry',
                    onConfirm: async () =>
                    {
                        list.splice(idx, 1)
                        this.editingExpIndex = -1
                        await this.saveProfilePatch({ experienceEntries: list }, 'Experience entry removed.')
                    }
                })
                return
            }

            if (target.classList.contains('js-add-highlight'))
            {
                const current = this.profileData || portfolioStore.profile
                const list = Array.isArray(current.highlights) ? [...current.highlights] : []
                list.push({
                    id: `hl-${Date.now()}`,
                    kicker: 'Engineering Highlight',
                    title: 'New Highlight Title',
                    description: 'Factual summary of shipped deliverable or achievement.'
                })
                this.editingHighlightIndex = list.length - 1
                await this.saveProfilePatch({ highlights: list }, 'New highlight added.')
                return
            }
            if (target.classList.contains('js-edit-highlight'))
            {
                const idx = Number(target.dataset.index)
                this.editingHighlightIndex = this.editingHighlightIndex === idx ? -1 : idx
                this.render()
                return
            }
            if (target.classList.contains('js-delete-highlight'))
            {
                const idx = Number(target.dataset.index)
                const current = this.profileData || portfolioStore.profile
                const list = [...(current.highlights || [])]
                const item = list[idx]
                this.requestConfirm({
                    title: 'Delete Highlight',
                    body: `Remove highlight "${item?.title || 'this item'}"?`,
                    confirmLabel: 'Remove Highlight',
                    onConfirm: async () =>
                    {
                        list.splice(idx, 1)
                        this.editingHighlightIndex = -1
                        await this.saveProfilePatch({ highlights: list }, 'Highlight removed.')
                    }
                })
                return
            }

            if (target.classList.contains('js-add-cert'))
            {
                const current = this.profileData || portfolioStore.profile
                const list = Array.isArray(current.certifications) ? [...current.certifications] : []
                list.push({
                    id: `cert-${Date.now()}`,
                    name: 'New Credential',
                    issuer: 'Issuing Institution',
                    date: '2026',
                    credentialId: '',
                    verificationUrl: '',
                    assetUrl: ''
                })
                this.editingCertIndex = list.length - 1
                await this.saveProfilePatch({ certifications: list }, 'New certification record added.')
                return
            }
            if (target.classList.contains('js-edit-cert'))
            {
                const idx = Number(target.dataset.index)
                this.editingCertIndex = this.editingCertIndex === idx ? -1 : idx
                this.render()
                return
            }
            if (target.classList.contains('js-delete-cert'))
            {
                const idx = Number(target.dataset.index)
                const current = this.profileData || portfolioStore.profile
                const list = [...(current.certifications || [])]
                const item = list[idx]
                this.requestConfirm({
                    title: 'Delete Certification Record',
                    body: `Remove "${item?.name || 'this certification'}"?`,
                    confirmLabel: 'Remove Record',
                    onConfirm: async () =>
                    {
                        list.splice(idx, 1)
                        this.editingCertIndex = -1
                        await this.saveProfilePatch({ certifications: list }, 'Certification removed.')
                    }
                })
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
                const title = target.dataset.title || 'this skill category'
                this.requestConfirm({
                    title: 'Delete Skill Category',
                    body: `Delete "${title}" from Skills Explorer?`,
                    confirmLabel: 'Delete Category',
                    onConfirm: async () =>
                    {
                        try
                        {
                            await this.apiFetch(`/api/admin/skills/${id}`, { method: 'DELETE' })
                            await this.loadModuleData('skills')
                            await portfolioStore.refresh()
                            this.showToast('Skill category deleted.')
                        }
                        catch (err)
                        {
                            this.showToast(err.message, true)
                        }
                    }
                })
                return
            }

            // Journey actions
            if (target.classList.contains('js-new-journey'))
            {
                this.editingJourney = { slug: '', title: '', subtitle: '', period: '', areaTag: 'Education', description: '', imageUrl: '', externalLink: '', sortOrder: this.journeyList.length + 1, published: true }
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
            if (target.classList.contains('js-pick-journey-media'))
            {
                const url = target.dataset.url || ''
                const field = this.container.querySelector('form.js-journey-form input[name="imageUrl"]')
                if (field && url)
                    field.value = url
                return
            }
            if (target.classList.contains('js-delete-journey'))
            {
                const id = Number(target.dataset.id)
                const title = target.dataset.title || 'this milestone'
                this.requestConfirm({
                    title: 'Delete Journey Milestone',
                    body: `Delete milestone "${title}"?`,
                    confirmLabel: 'Delete Milestone',
                    onConfirm: async () =>
                    {
                        try
                        {
                            await this.apiFetch(`/api/admin/journey/${id}`, { method: 'DELETE' })
                            await this.loadModuleData('journey')
                            await portfolioStore.refresh()
                            this.showToast('Milestone deleted.')
                        }
                        catch (err)
                        {
                            this.showToast(err.message, true)
                        }
                    }
                })
                return
            }

            // Services actions
            if (target.classList.contains('js-new-service'))
            {
                this.editingService = { slug: '', title: '', tier: 'established', tierLabel: 'Established Service', description: '', technologies: [], exampleSlugs: [], sortOrder: this.servicesList.length + 1, published: true }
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
                const title = target.dataset.title || 'this service'
                this.requestConfirm({
                    title: 'Delete Service',
                    body: `Delete "${title}" from Services?`,
                    confirmLabel: 'Delete Service',
                    onConfirm: async () =>
                    {
                        try
                        {
                            await this.apiFetch(`/api/admin/services/${id}`, { method: 'DELETE' })
                            await this.loadModuleData('services')
                            await portfolioStore.refresh()
                            this.showToast('Service deleted.')
                        }
                        catch (err)
                        {
                            this.showToast(err.message, true)
                        }
                    }
                })
                return
            }

            // Messages actions
            if (target.classList.contains('js-msg-status'))
            {
                const id = Number(target.dataset.id)
                const status = target.dataset.status
                try
                {
                    await this.apiFetch(`/api/admin/messages/${id}`, {
                        method: 'PATCH',
                        body: { status }
                    })
                    await this.loadModuleData('settings')
                    this.showToast(`Message marked ${status}.`)
                }
                catch (err)
                {
                    this.showToast(err.message, true)
                }
                return
            }
            if (target.classList.contains('js-delete-msg'))
            {
                const id = Number(target.dataset.id)
                this.requestConfirm({
                    title: 'Delete Contact Message',
                    body: 'Permanently delete this contact message?',
                    confirmLabel: 'Delete Message',
                    onConfirm: async () =>
                    {
                        try
                        {
                            await this.apiFetch(`/api/admin/messages/${id}`, { method: 'DELETE' })
                            await this.loadModuleData('settings')
                            this.showToast('Message deleted.')
                        }
                        catch (err)
                        {
                            this.showToast(err.message, true)
                        }
                    }
                })
                return
            }
            if (target.dataset.msgFilter)
            {
                this.messageFilter = target.dataset.msgFilter
                this.render()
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
                        await this.uploadFile(file)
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

            if (input.classList.contains('js-replace-asset-input') && input.files?.[0])
            {
                const id = Number(input.dataset.id)
                const altText = input.dataset.alt || ''
                try
                {
                    await this.replaceAssetFile(id, input.files[0], altText)
                    await this.loadModuleData('media')
                    await portfolioStore.refresh()
                    this.showToast('Asset replaced and all matching references updated.')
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
                    const asset = await this.uploadFile(input.files[0], 'Sanjaya Lakshan Resume PDF')
                    const targetField = this.container.querySelector('input[name="resumeUrl"]')
                    if (targetField) targetField.value = asset.url
                    this.showToast('Resume PDF uploaded. Click Save Profile to publish.')
                }
                catch (err)
                {
                    this.showToast(err.message, true)
                }
                input.value = ''
                return
            }

            if (input.classList.contains('js-upload-fullcv-pdf') && input.files?.[0])
            {
                try
                {
                    const asset = await this.uploadFile(input.files[0], 'Sanjaya Lakshan Full CV PDF')
                    const targetField = this.container.querySelector('input[name="fullCvUrl"]')
                    if (targetField) targetField.value = asset.url
                    this.showToast('Full CV PDF uploaded. Click Save Profile to publish.')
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
                    const current = this.profileData || portfolioStore.profile
                    await this.saveProfilePatch({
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
                        availabilityStatus: String(fd.get('availabilityStatus') || '').trim() || null,
                        availabilityNote: String(fd.get('availabilityNote') || '').trim() || null,
                        aboutDetails: {
                            background: String(fd.get('aboutBackground') || '').trim(),
                            problemSolvingApproach: String(fd.get('aboutProblemSolving') || '').trim(),
                            futureGoals: String(fd.get('aboutFutureGoals') || '').trim(),
                            interests: splitLines('aboutInterests')
                        },
                        email: String(fd.get('email') || ''),
                        phone: String(fd.get('phone') || ''),
                        githubUrl: String(fd.get('githubUrl') || ''),
                        linkedinUrl: String(fd.get('linkedinUrl') || ''),
                        profileImageUrl: String(fd.get('profileImageUrl') || '').trim() || null,
                        profileImageAlt: String(fd.get('profileImageAlt') || '').trim() || null,
                        resumeUrl: String(fd.get('resumeUrl') || '').trim() || null,
                        fullCvUrl: String(fd.get('fullCvUrl') || '').trim() || null,
                        sectionVisibility: current.sectionVisibility || {}
                    }, 'Profile, availability & CV updated.')
                    return
                }

                if (form.classList.contains('js-exp-item-form'))
                {
                    const idx = Number(form.dataset.index)
                    const current = this.profileData || portfolioStore.profile
                    const list = [...(current.experienceEntries || [])]
                    list[idx] = {
                        ...list[idx],
                        id: list[idx]?.id || `exp-${idx + 1}`,
                        role: String(fd.get('role') || ''),
                        organization: String(fd.get('organization') || ''),
                        period: String(fd.get('period') || ''),
                        location: String(fd.get('location') || ''),
                        description: String(fd.get('description') || ''),
                        responsibilities: splitLines('responsibilities'),
                        deliverables: splitLines('deliverables'),
                        technologies: splitComma('technologies')
                    }
                    this.editingExpIndex = -1
                    await this.saveProfilePatch({ experienceEntries: list }, 'Experience entry updated.')
                    return
                }

                if (form.classList.contains('js-highlight-item-form'))
                {
                    const idx = Number(form.dataset.index)
                    const current = this.profileData || portfolioStore.profile
                    const list = [...(current.highlights || [])]
                    list[idx] = {
                        ...list[idx],
                        id: list[idx]?.id || `hl-${idx + 1}`,
                        kicker: String(fd.get('kicker') || ''),
                        title: String(fd.get('title') || ''),
                        description: String(fd.get('description') || '')
                    }
                    this.editingHighlightIndex = -1
                    await this.saveProfilePatch({ highlights: list }, 'Highlight updated.')
                    return
                }

                if (form.classList.contains('js-cert-item-form'))
                {
                    const idx = Number(form.dataset.index)
                    const current = this.profileData || portfolioStore.profile
                    const list = [...(current.certifications || [])]
                    list[idx] = {
                        ...list[idx],
                        id: list[idx]?.id || `cert-${idx + 1}`,
                        name: String(fd.get('name') || ''),
                        issuer: String(fd.get('issuer') || ''),
                        date: String(fd.get('date') || ''),
                        credentialId: String(fd.get('credentialId') || ''),
                        verificationUrl: String(fd.get('verificationUrl') || ''),
                        assetUrl: String(fd.get('assetUrl') || '')
                    }
                    this.editingCertIndex = -1
                    await this.saveProfilePatch({ certifications: list }, 'Certification updated.')
                    return
                }

                if (form.classList.contains('js-settings-form'))
                {
                    await this.saveProfilePatch({
                        seoTitle: String(fd.get('seoTitle') || '').trim() || null,
                        seoDescription: String(fd.get('seoDescription') || '').trim() || null,
                        socialShareImageUrl: String(fd.get('socialShareImageUrl') || '').trim() || null,
                        sectionVisibility: {
                            about: form.querySelector('input[name="vis_about"]')?.checked !== false,
                            projects: form.querySelector('input[name="vis_projects"]')?.checked !== false,
                            skills: form.querySelector('input[name="vis_skills"]')?.checked !== false,
                            journey: form.querySelector('input[name="vis_journey"]')?.checked !== false,
                            experience: form.querySelector('input[name="vis_experience"]')?.checked !== false,
                            highlights: form.querySelector('input[name="vis_highlights"]')?.checked !== false,
                            certifications: form.querySelector('input[name="vis_certifications"]')?.checked !== false,
                            services: form.querySelector('input[name="vis_services"]')?.checked !== false,
                            contact: form.querySelector('input[name="vis_contact"]')?.checked !== false,
                            world3d: form.querySelector('input[name="vis_world3d"]')?.checked !== false
                        }
                    }, 'Website SEO & visibility settings saved.')
                    await this.loadModuleData('settings')
                    return
                }

                if (form.classList.contains('js-project-form'))
                {
                    const projectId = Number(form.dataset.id || 0)
                    const submitterMode = e.submitter?.dataset?.saveMode
                    const publishedVal = submitterMode === 'draft'
                        ? false
                        : submitterMode === 'publish'
                            ? true
                            : Boolean(form.querySelector('input[name="published"]')?.checked)

                    const plannedList = splitLines('plannedFeatures')
                    const futureList = splitLines('futureImprovements')

                    const payload = {
                        slug: String(fd.get('slug') || ''),
                        title: String(fd.get('title') || ''),
                        category: String(fd.get('category') || ''),
                        galleryCategories: splitComma('galleryCategories'),
                        status: String(fd.get('status') || ''),
                        statusType: String(fd.get('statusType') || 'personal'),
                        featured: Boolean(form.querySelector('input[name="featured"]')?.checked),
                        published: publishedVal,
                        sortOrder: Number(fd.get('sortOrder') || 0),
                        projectDate: String(fd.get('projectDate') || '').trim() || null,
                        year: String(fd.get('year') || '').trim() || null,
                        role: String(fd.get('role') || ''),
                        teamType: String(fd.get('teamType') || '').trim() || null,
                        shortSummary: String(fd.get('shortSummary') || ''),
                        overview: String(fd.get('overview') || ''),
                        problemSolved: String(fd.get('problemSolved') || '').trim() || null,
                        whyCreated: String(fd.get('whyCreated') || '').trim() || null,
                        objectives: splitLines('objectives'),
                        implementedFeatures: splitLines('implementedFeatures'),
                        plannedFeatures: plannedList,
                        futureImprovements: futureList.length ? futureList : plannedList,
                        technologies: splitComma('technologies'),
                        contribution: String(fd.get('contribution') || '').trim() || null,
                        architecture: String(fd.get('architecture') || '').trim() || null,
                        implementationDetails: String(fd.get('implementationDetails') || ''),
                        challenges: String(fd.get('challenges') || '').trim() || null,
                        solutions: String(fd.get('solutions') || '').trim() || null,
                        results: String(fd.get('results') || '').trim() || null,
                        lessonsLearned: String(fd.get('lessonsLearned') || '').trim() || null,
                        liveUrl: String(fd.get('liveUrl') || '').trim() || null,
                        repoUrl: String(fd.get('repoUrl') || '').trim() || null,
                        docsUrl: String(fd.get('docsUrl') || '').trim() || null,
                        videoUrl: String(fd.get('videoUrl') || '').trim() || null,
                        coverImageUrl: String(fd.get('coverImageUrl') || '').trim() || null,
                        coverImageAlt: String(fd.get('coverImageAlt') || '').trim() || null
                    }
                    let savedId = projectId
                    if (projectId > 0)
                    {
                        await this.apiFetch(`/api/admin/projects/${projectId}`, { method: 'PUT', body: payload })
                    }
                    else
                    {
                        const created = await this.apiFetch('/api/admin/projects', { method: 'POST', body: payload })
                        savedId = created.project?.id || 0
                    }
                    await this.loadModuleData('projects')
                    this.editingProject = this.projectsList.find((p) => p.id === savedId) || null
                    await portfolioStore.refresh()
                    this.showToast(publishedVal ? 'Project saved & published.' : 'Project saved as draft.')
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
                        imageUrl: String(fd.get('imageUrl') || '').trim() || null,
                        externalLink: String(fd.get('externalLink') || '').trim() || null,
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
                    const checkedSlugs = Array.from(form.querySelectorAll('input[name="exampleSlugCheck"]:checked')).map((el) => el.value)
                    const extraSlugs = splitComma('exampleSlugsExtra')
                    const exampleSlugs = Array.from(new Set([...checkedSlugs, ...extraSlugs]))
                    const payload = {
                        slug: String(fd.get('slug') || fd.get('title') || ''),
                        title: String(fd.get('title') || ''),
                        tier: String(fd.get('tier') || 'established'),
                        tierLabel: String(fd.get('tierLabel') || ''),
                        description: String(fd.get('description') || ''),
                        technologies: splitComma('technologies'),
                        exampleSlugs,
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

    renderConfirmModal()
    {
        if (!this.pendingConfirm) return ''
        return `
            <div class="admin-confirm-backdrop" role="dialog" aria-modal="true" aria-labelledby="admin-confirm-title">
                <div class="admin-confirm-modal">
                    <p class="admin-kicker">CONFIRM ACTION</p>
                    <h2 id="admin-confirm-title">${escapeHtml(this.pendingConfirm.title)}</h2>
                    <p class="admin-confirm-body">${escapeHtml(this.pendingConfirm.body)}</p>
                    <div class="admin-form-actions">
                        <button type="button" class="classic-btn danger js-confirm-proceed">${escapeHtml(this.pendingConfirm.confirmLabel)}</button>
                        <button type="button" class="classic-btn ghost js-confirm-cancel">Cancel</button>
                    </div>
                </div>
            </div>
        `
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
            ${this.renderConfirmModal()}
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
        const draftCount = c.draftProjects ?? Math.max(0, (c.projects ?? 0) - (c.publishedProjects ?? 0))
        const recentMessages = this.overviewData?.recentMessages || []
        const recentLogs = this.overviewData?.recentLogs || []
        return `
            <header class="admin-page-head">
                <div>
                    <p class="admin-kicker">MODULE 01 / OVERVIEW</p>
                    <h1>Dashboard Overview</h1>
                </div>
                <div class="admin-head-actions">
                    <button type="button" class="classic-btn primary" data-quick-module="projects" data-new-project="1">+ New Project</button>
                    <button type="button" class="classic-btn ghost" data-quick-module="projects" data-vis-filter="draft">Review Drafts (${draftCount})</button>
                    <button type="button" class="classic-btn ghost" data-quick-module="media">Upload Media</button>
                    <button type="button" class="classic-btn ghost" data-quick-module="profile">Edit Profile & CV</button>
                </div>
            </header>
            <div class="admin-stats-grid">
                <div class="admin-stat-card"><span>Published Projects</span><strong>${c.publishedProjects ?? 0}</strong></div>
                <div class="admin-stat-card"><span>Draft Projects</span><strong>${draftCount}</strong></div>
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
        const about = p.aboutDetails || {}
        const expList = Array.isArray(p.experienceEntries) ? p.experienceEntries : []
        const highlights = Array.isArray(p.highlights) ? p.highlights : []
        const certs = Array.isArray(p.certifications) ? p.certifications : []

        return `
            <header class="admin-page-head">
                <div>
                    <p class="admin-kicker">MODULE 02 / PROFILE & CV</p>
                    <h1>Profile, Bio, Availability & Credentials</h1>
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
                    <label>Availability Status<input name="availabilityStatus" value="${escapeHtml(p.availabilityStatus || '')}" placeholder="Available for internships & freelance software work" /></label>
                    <label>Availability Note<input name="availabilityNote" value="${escapeHtml(p.availabilityNote || '')}" placeholder="Remote or hybrid collaboration across Sri Lanka..." /></label>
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
                    <label>Resume PDF URL (shown on site when filled)
                        <input name="resumeUrl" value="${escapeHtml(p.resumeUrl || '')}" placeholder="/uploads/resume.pdf or https://..." />
                        <span class="admin-upload-inline">Upload Resume PDF: <input type="file" accept="application/pdf" class="js-upload-resume-pdf" /></span>
                    </label>
                    <label>Full CV PDF URL (shown alongside Resume when filled)
                        <input name="fullCvUrl" value="${escapeHtml(p.fullCvUrl || '')}" placeholder="/uploads/full-cv.pdf or https://..." />
                        <span class="admin-upload-inline">Upload Full CV PDF: <input type="file" accept="application/pdf" class="js-upload-fullcv-pdf" /></span>
                    </label>
                </div>
                <label>Introduction Paragraphs (one per line)
                    <textarea name="introduction" rows="4">${escapeHtml((p.introduction || []).join('\n'))}</textarea>
                </label>
                <div class="admin-form-grid">
                    <label>About — Background & Focus
                        <textarea name="aboutBackground" rows="3">${escapeHtml(about.background || '')}</textarea>
                    </label>
                    <label>About — Problem-Solving Approach
                        <textarea name="aboutProblemSolving" rows="3">${escapeHtml(about.problemSolvingApproach || '')}</textarea>
                    </label>
                    <label>About — Future Goals
                        <textarea name="aboutFutureGoals" rows="3">${escapeHtml(about.futureGoals || '')}</textarea>
                    </label>
                    <label>About — Development Interests (one per line)
                        <textarea name="aboutInterests" rows="3">${escapeHtml((about.interests || []).join('\n'))}</textarea>
                    </label>
                </div>
                <div class="admin-form-actions">
                    <button type="submit" class="classic-btn primary">Save Profile, Availability & CV</button>
                </div>
            </form>

            <section class="admin-panel" style="margin-top:20px;">
                <div class="admin-panel-head">
                    <h2>Experience Entries (${expList.length})</h2>
                    <button type="button" class="classic-btn primary js-add-exp">+ Add Experience</button>
                </div>
                <div class="admin-cards-list">
                    ${expList.map((item, idx) => `
                        <article class="admin-msg-card">
                            <div class="admin-panel-head">
                                <div>
                                    <strong>${escapeHtml(item.role)}</strong>
                                    <div class="admin-muted">${escapeHtml(item.organization)} · ${escapeHtml(item.period)}</div>
                                </div>
                                <div class="admin-row-actions">
                                    <button type="button" class="classic-btn ghost js-edit-exp" data-index="${idx}">${this.editingExpIndex === idx ? 'Close' : 'Edit'}</button>
                                    <button type="button" class="classic-btn ghost js-delete-exp" data-index="${idx}">Delete</button>
                                </div>
                            </div>
                            ${this.editingExpIndex === idx ? `
                                <form class="admin-form js-exp-item-form" data-index="${idx}">
                                    <div class="admin-form-grid">
                                        <label>Role<input name="role" required value="${escapeHtml(item.role || '')}" /></label>
                                        <label>Organization<input name="organization" required value="${escapeHtml(item.organization || '')}" /></label>
                                        <label>Period<input name="period" required value="${escapeHtml(item.period || '')}" /></label>
                                        <label>Location<input name="location" value="${escapeHtml(item.location || '')}" /></label>
                                    </div>
                                    <label>Description<textarea name="description" rows="2">${escapeHtml(item.description || '')}</textarea></label>
                                    <label>Responsibilities (one per line)<textarea name="responsibilities" rows="2">${escapeHtml((item.responsibilities || []).join('\n'))}</textarea></label>
                                    <label>Deliverables (one per line)<textarea name="deliverables" rows="2">${escapeHtml((item.deliverables || []).join('\n'))}</textarea></label>
                                    <label>Technologies (comma-separated)<input name="technologies" value="${escapeHtml((item.technologies || []).join(', '))}" /></label>
                                    <div class="admin-form-actions"><button type="submit" class="classic-btn primary">Save Experience Entry</button></div>
                                </form>
                            ` : `<p>${escapeHtml(item.description || '')}</p>`}
                        </article>
                    `).join('')}
                </div>
            </section>

            <section class="admin-panel" style="margin-top:16px;">
                <div class="admin-panel-head">
                    <h2>Highlights (${highlights.length})</h2>
                    <button type="button" class="classic-btn primary js-add-highlight">+ Add Highlight</button>
                </div>
                <div class="admin-cards-list">
                    ${highlights.map((item, idx) => `
                        <article class="admin-msg-card">
                            <div class="admin-panel-head">
                                <div>
                                    <strong>${escapeHtml(item.title)}</strong>
                                    <div class="admin-muted">${escapeHtml(item.kicker || 'Highlight')}</div>
                                </div>
                                <div class="admin-row-actions">
                                    <button type="button" class="classic-btn ghost js-edit-highlight" data-index="${idx}">${this.editingHighlightIndex === idx ? 'Close' : 'Edit'}</button>
                                    <button type="button" class="classic-btn ghost js-delete-highlight" data-index="${idx}">Delete</button>
                                </div>
                            </div>
                            ${this.editingHighlightIndex === idx ? `
                                <form class="admin-form js-highlight-item-form" data-index="${idx}">
                                    <div class="admin-form-grid">
                                        <label>Kicker<input name="kicker" required value="${escapeHtml(item.kicker || '')}" /></label>
                                        <label>Title<input name="title" required value="${escapeHtml(item.title || '')}" /></label>
                                    </div>
                                    <label>Description<textarea name="description" rows="2" required>${escapeHtml(item.description || '')}</textarea></label>
                                    <div class="admin-form-actions"><button type="submit" class="classic-btn primary">Save Highlight</button></div>
                                </form>
                            ` : `<p>${escapeHtml(item.description || '')}</p>`}
                        </article>
                    `).join('')}
                </div>
            </section>

            <section class="admin-panel" style="margin-top:16px;">
                <div class="admin-panel-head">
                    <h2>Achievements & Certifications (${certs.length})</h2>
                    <button type="button" class="classic-btn primary js-add-cert">+ Add Certification</button>
                </div>
                ${certs.length === 0 ? '<p class="admin-muted">No certificates listed yet — empty state on public site preserves strict honesty.</p>' : ''}
                <div class="admin-cards-list">
                    ${certs.map((item, idx) => `
                        <article class="admin-msg-card">
                            <div class="admin-panel-head">
                                <div>
                                    <strong>${escapeHtml(item.name)}</strong>
                                    <div class="admin-muted">${escapeHtml(item.issuer || '')} · ${escapeHtml(item.date || '')}</div>
                                </div>
                                <div class="admin-row-actions">
                                    <button type="button" class="classic-btn ghost js-edit-cert" data-index="${idx}">${this.editingCertIndex === idx ? 'Close' : 'Edit'}</button>
                                    <button type="button" class="classic-btn ghost js-delete-cert" data-index="${idx}">Delete</button>
                                </div>
                            </div>
                            ${this.editingCertIndex === idx ? `
                                <form class="admin-form js-cert-item-form" data-index="${idx}">
                                    <div class="admin-form-grid">
                                        <label>Credential Name<input name="name" required value="${escapeHtml(item.name || '')}" /></label>
                                        <label>Issuer<input name="issuer" required value="${escapeHtml(item.issuer || '')}" /></label>
                                        <label>Date / Year<input name="date" value="${escapeHtml(item.date || '')}" /></label>
                                        <label>Credential ID<input name="credentialId" value="${escapeHtml(item.credentialId || '')}" /></label>
                                        <label>Verification URL<input name="verificationUrl" value="${escapeHtml(item.verificationUrl || '')}" /></label>
                                        <label>Certificate Asset URL<input name="assetUrl" value="${escapeHtml(item.assetUrl || '')}" /></label>
                                    </div>
                                    <div class="admin-form-actions"><button type="submit" class="classic-btn primary">Save Certification</button></div>
                                </form>
                            ` : ''}
                        </article>
                    `).join('')}
                </div>
            </section>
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
                    <div class="admin-head-actions">
                        ${p.id && p.slug ? `<a href="/projects/${escapeHtml(p.slug)}?preview=1" data-route="/projects/${escapeHtml(p.slug)}?preview=1" class="classic-btn ghost">Preview Case Study</a>` : ''}
                        <button type="button" class="classic-btn ghost js-cancel-edit">Back to List</button>
                    </div>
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
                        <label>Contribution Scope (Solo / Team)<input name="teamType" value="${escapeHtml(p.teamType || '')}" placeholder="Solo Project" /></label>
                        <label>Date / Period<input name="projectDate" value="${escapeHtml(p.projectDate || '')}" /></label>
                        <label>Year<input name="year" value="${escapeHtml(p.year || '')}" /></label>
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
                        <label class="admin-check"><input type="checkbox" name="published" ${p.published !== false ? 'checked' : ''} /> Published on Website (uncheck for Draft)</label>
                    </div>
                    <label>Short Summary (Card Description)<textarea name="shortSummary" rows="2" required>${escapeHtml(p.shortSummary)}</textarea></label>
                    <label>Overview<textarea name="overview" rows="3" required>${escapeHtml(p.overview)}</textarea></label>
                    <label>Why It Was Created<textarea name="whyCreated" rows="2">${escapeHtml(p.whyCreated || '')}</textarea></label>
                    <label>Problem Being Solved<textarea name="problemSolved" rows="3">${escapeHtml(p.problemSolved || '')}</textarea></label>
                    <label>Main Objectives (one per line)<textarea name="objectives" rows="3">${escapeHtml((p.objectives || []).join('\n'))}</textarea></label>
                    <label>Implemented Features (one per line)<textarea name="implementedFeatures" rows="4">${escapeHtml((p.implementedFeatures || []).join('\n'))}</textarea></label>
                    <label>Planned / Next Features (one per line)<textarea name="plannedFeatures" rows="3">${escapeHtml((p.plannedFeatures || []).join('\n'))}</textarea></label>
                    <label>Future Improvements (one per line)<textarea name="futureImprovements" rows="3">${escapeHtml((Array.isArray(p.futureImprovements) ? p.futureImprovements : []).join('\n'))}</textarea></label>
                    <label>Technologies (comma-separated)<input name="technologies" value="${escapeHtml((p.technologies || []).join(', '))}" /></label>
                    <label>Role & Contribution<textarea name="contribution" rows="2">${escapeHtml(p.contribution || '')}</textarea></label>
                    <label>Architecture & Technical Approach<textarea name="architecture" rows="3">${escapeHtml(p.architecture || '')}</textarea></label>
                    <label>Implementation Details<textarea name="implementationDetails" rows="3" required>${escapeHtml(p.implementationDetails)}</textarea></label>
                    <div class="admin-form-grid">
                        <label>Challenges<textarea name="challenges" rows="3">${escapeHtml(p.challenges || '')}</textarea></label>
                        <label>Solutions<textarea name="solutions" rows="3">${escapeHtml(p.solutions || '')}</textarea></label>
                    </div>
                    <label>Results / Outcomes<textarea name="results" rows="2">${escapeHtml(p.results || '')}</textarea></label>
                    <label>Lessons Learned<textarea name="lessonsLearned" rows="2">${escapeHtml(p.lessonsLearned || '')}</textarea></label>
                    <div class="admin-form-actions">
                        <button type="submit" class="classic-btn primary" data-save-mode="publish">Save &amp; Publish</button>
                        <button type="submit" class="classic-btn ghost" data-save-mode="draft">Save as Draft</button>
                        <button type="submit" class="classic-btn ghost">Save (Use Checkbox)</button>
                        <button type="button" class="classic-btn ghost js-cancel-edit">Cancel</button>
                    </div>
                </form>
                ${
                    p.id
                        ? `<section class="admin-panel" style="margin-top:24px;">
                            <div class="admin-panel-head">
                                <h2>Project Gallery Screenshots (${gallery.length})</h2>
                                <label class="classic-btn primary">Upload Screenshot(s)
                                    <input type="file" multiple accept="image/png,image/jpeg,image/webp" class="js-upload-project-gallery" data-project-id="${p.id}" hidden />
                                </label>
                            </div>
                            <div class="admin-media-grid">
                                ${gallery
                                    .map(
                                        (m, idx) => `<div class="admin-media-card">
                                            <img src="${escapeHtml(m.imageUrl)}" alt="${escapeHtml(m.altText || '')}" />
                                            <div class="admin-media-meta">
                                                <div class="admin-panel-head" style="margin-bottom:4px;">
                                                    <strong>${m.isCover ? 'Cover Image' : `#${idx + 1} Screenshot`}</strong>
                                                    <div>
                                                        <button type="button" class="admin-icon-btn js-move-project-media" data-project-id="${p.id}" data-media-id="${m.id}" data-dir="-1" title="Move earlier">←</button>
                                                        <button type="button" class="admin-icon-btn js-move-project-media" data-project-id="${p.id}" data-media-id="${m.id}" data-dir="1" title="Move later">→</button>
                                                    </div>
                                                </div>
                                                <input type="text" class="admin-inline-input js-pm-alt" value="${escapeHtml(m.altText || '')}" placeholder="Alt text" />
                                                <input type="text" class="admin-inline-input js-pm-caption" value="${escapeHtml(m.caption || '')}" placeholder="Caption" />
                                                <div class="admin-row-actions">
                                                    <button type="button" class="classic-btn ghost js-save-project-media" data-project-id="${p.id}" data-media-id="${m.id}">Save Meta</button>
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
        const publishedCount = this.projectsList.filter((p) => p.published).length
        const draftCount = this.projectsList.length - publishedCount
        const filtered = this.projectsList.filter((p) =>
        {
            if (this.projectVisibilityFilter === 'published' && !p.published) return false
            if (this.projectVisibilityFilter === 'draft' && p.published) return false
            return !q || p.title.toLowerCase().includes(q) || p.category.toLowerCase().includes(q)
        })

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
            <div class="admin-chip-row" style="margin-bottom:12px;">
                <button type="button" class="admin-chip-btn ${this.projectVisibilityFilter === 'all' ? 'is-active' : ''}" data-proj-vis-filter="all">All (${this.projectsList.length})</button>
                <button type="button" class="admin-chip-btn ${this.projectVisibilityFilter === 'published' ? 'is-active' : ''}" data-proj-vis-filter="published">Published (${publishedCount})</button>
                <button type="button" class="admin-chip-btn ${this.projectVisibilityFilter === 'draft' ? 'is-active' : ''}" data-proj-vis-filter="draft">Drafts (${draftCount})</button>
            </div>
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
                                        <button type="button" class="classic-btn ghost js-toggle-publish-project" data-id="${p.id}" data-published="${String(Boolean(p.published))}">${p.published ? 'Unpublish' : 'Publish'}</button>
                                        <a href="/projects/${escapeHtml(p.slug)}?preview=1" data-route="/projects/${escapeHtml(p.slug)}?preview=1" class="classic-btn ghost">Preview</a>
                                        <button type="button" class="classic-btn ghost js-delete-project" data-id="${p.id}" data-title="${escapeHtml(p.title)}">Delete</button>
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
                    <h1>Uploaded Images & Files (${this.mediaList.length})</h1>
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
                              .map((a) =>
                              {
                                  const usageCount = Number(a.usageCount || 0)
                                  const usageText = Array.isArray(a.usageLocations) && a.usageLocations.length
                                      ? a.usageLocations.join(' • ')
                                      : 'Not referenced'
                                  return `<div class="admin-media-card">
                                      ${
                                          a.mimeType === 'application/pdf'
                                              ? '<div class="admin-pdf-badge">PDF</div>'
                                              : `<img src="${escapeHtml(a.url)}" alt="${escapeHtml(a.altText || a.originalName)}" />`
                                      }
                                      <div class="admin-media-meta">
                                          <div class="admin-panel-head" style="margin-bottom:2px;">
                                              <strong>${escapeHtml(a.originalName)}</strong>
                                              <span class="admin-pill ${usageCount === 0 ? 'is-draft' : ''}" title="${escapeHtml(usageText)}">${usageCount > 0 ? `In use (${usageCount})` : 'Unused'}</span>
                                          </div>
                                          <span class="admin-muted">${Math.round(a.sizeBytes / 1024)} KB · ${escapeHtml(a.mimeType)}</span>
                                          ${usageCount > 0 ? `<span class="admin-muted" title="${escapeHtml(usageText)}">Used in: ${escapeHtml(usageText)}</span>` : ''}
                                          <input type="text" class="admin-inline-input js-asset-alt-input" value="${escapeHtml(a.altText || '')}" placeholder="Alt text" />
                                          <div class="admin-row-actions">
                                              <button type="button" class="classic-btn ghost js-save-asset-alt" data-id="${a.id}">Save Alt</button>
                                              <label class="classic-btn ghost">Replace
                                                  <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" class="js-replace-asset-input" data-id="${a.id}" data-alt="${escapeHtml(a.altText || '')}" hidden />
                                              </label>
                                              <button type="button" class="classic-btn ghost js-copy-url" data-url="${escapeHtml(a.url)}">Copy URL</button>
                                              <button type="button" class="classic-btn ghost js-delete-asset" data-id="${a.id}">Delete</button>
                                          </div>
                                      </div>
                                  </div>`
                              })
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
                                    <button type="button" class="classic-btn ghost js-delete-skill" data-id="${s.id}" data-title="${escapeHtml(s.category)}">Delete</button>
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
            const imageAssets = this.mediaList.filter((a) => a.mimeType?.startsWith('image/'))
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
                        <label>Milestone Visual URL (optional)<input name="imageUrl" value="${escapeHtml(j.imageUrl || '')}" placeholder="/uploads/..." /></label>
                        <label>External Story / Certificate Link (optional)<input name="externalLink" value="${escapeHtml(j.externalLink || '')}" placeholder="https://..." /></label>
                    </div>
                    ${imageAssets.length > 0 ? `
                        <div>
                            <p class="admin-muted" style="margin-bottom:6px;">Pick milestone visual from Media Library:</p>
                            <div class="admin-chip-row">
                                ${imageAssets.map((a) => `<button type="button" class="admin-chip-btn js-pick-journey-media" data-url="${escapeHtml(a.url)}">${escapeHtml(a.originalName)}</button>`).join('')}
                            </div>
                        </div>
                    ` : ''}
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
                                    <button type="button" class="classic-btn ghost js-delete-journey" data-id="${j.id}" data-title="${escapeHtml(j.title)}">Delete</button>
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
            const selectedSet = new Set(Array.isArray(s.exampleSlugs) ? s.exampleSlugs : [])
            const knownSlugs = new Set(this.projectsList.map((p) => p.slug))
            const extraSlugs = (s.exampleSlugs || []).filter((slug) => !knownSlugs.has(slug))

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
                    ${this.projectsList.length > 0 ? `
                        <div>
                            <p class="admin-muted" style="margin-bottom:6px;">Linked Example Case Studies:</p>
                            <div class="admin-checks-row">
                                ${this.projectsList.map((p) => `
                                    <label class="admin-check">
                                        <input type="checkbox" name="exampleSlugCheck" value="${escapeHtml(p.slug)}" ${selectedSet.has(p.slug) ? 'checked' : ''} />
                                        ${escapeHtml(p.title)}
                                    </label>
                                `).join('')}
                            </div>
                        </div>
                    ` : ''}
                    <label>Additional Example Slugs (comma-separated)<input name="exampleSlugsExtra" value="${escapeHtml(extraSlugs.join(', '))}" /></label>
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
                                <div><h3>${escapeHtml(s.title)}</h3><p class="admin-muted">${escapeHtml(s.tierLabel)}${(s.exampleSlugs || []).length ? ` · ${s.exampleSlugs.length} example(s)` : ''}</p></div>
                                <div class="admin-row-actions">
                                    <button type="button" class="classic-btn ghost js-edit-service" data-id="${s.id}">Edit</button>
                                    <button type="button" class="classic-btn ghost js-delete-service" data-id="${s.id}" data-title="${escapeHtml(s.title)}">Delete</button>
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
                        <label class="admin-check"><input type="checkbox" name="vis_experience" ${vis.experience !== false ? 'checked' : ''} /> Experience</label>
                        <label class="admin-check"><input type="checkbox" name="vis_highlights" ${vis.highlights !== false ? 'checked' : ''} /> Highlights</label>
                        <label class="admin-check"><input type="checkbox" name="vis_certifications" ${vis.certifications !== false ? 'checked' : ''} /> Certifications</label>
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
