import {
    onAuthChange,
    signInWithGoogle,
    signOutUser,
    getIdToken
} from './firebaseClient.js'
import { portfolioStore, escapeHtml, sanitizeHref } from './portfolioStore.js'

const MODULES = [
    { id: 'overview', label: 'Overview' },
    { id: 'projects', label: 'Projects' },
    { id: 'media', label: 'Media Manager' },
    { id: 'profile', label: 'Profile & CV' },
    { id: 'experience', label: 'Experience & Highlights' },
    { id: 'credentials', label: 'Achievements & Certs' },
    { id: 'skills', label: 'Skills' },
    { id: 'journey', label: 'Journey' },
    { id: 'services', label: 'Services' },
    { id: 'messages', label: 'Messages' },
    { id: 'audit', label: 'Audit Log' },
    { id: 'settings', label: 'Settings' }
]

const PROJECT_TABS = [
    { id: 'basics', label: '1. Basics' },
    { id: 'links', label: '2. Links & PDF' },
    { id: 'casestudy', label: '3. Case Study' },
    { id: 'stack', label: '4. Tech Stack' },
    { id: 'media', label: '5. Media & 3D Billboard' }
]

const TECH_SUGGESTIONS = [
    'React', 'TypeScript', 'JavaScript', 'Node.js', 'Express',
    'PostgreSQL', 'Drizzle ORM', 'Firebase', 'Java', 'Spring Boot',
    'C#', '.NET', 'Android SDK', 'Kotlin', 'Three.js',
    'Tailwind CSS', 'Arduino', 'ESP32', 'Docker', 'Git'
]

const STACK_GROUPS = [
    { key: 'frontend', label: 'Frontend' },
    { key: 'backend', label: 'Backend & API' },
    { key: 'database', label: 'Database & Storage' },
    { key: 'mobile', label: 'Mobile' },
    { key: 'hardware', label: 'Hardware / IoT' },
    { key: 'tools', label: 'Cloud & Tools' }
]

const INACTIVITY_LIMIT_MS = 30 * 60 * 1000
const DRAFT_KEY_PREFIX = 'sl_admin_proj_draft_'

function toSlug(value)
{
    return String(value || '')
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 120)
}

function formatBytes(bytes)
{
    const n = Number(bytes || 0)
    if (n <= 0) return '0 B'
    if (n < 1024) return `${n} B`
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
    return `${(n / (1024 * 1024)).toFixed(2)} MB`
}

function renderSimpleMarkdown(md)
{
    const safe = escapeHtml(String(md || ''))
    if (!safe.trim())
        return '<p class="admin-muted">Nothing written yet.</p>'

    const lines = safe.split(/\r?\n/)
    const out = []
    let inList = false
    for (const rawLine of lines)
    {
        const line = rawLine.trim()
        if (!line)
        {
            if (inList)
            {
                out.push('</ul>')
                inList = false
            }
            continue
        }
        const inline = line
            .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
            .replace(/`([^`]+)`/g, '<code>$1</code>')
        if (inline.startsWith('### '))
        {
            if (inList) { out.push('</ul>'); inList = false }
            out.push(`<h4>${inline.slice(4)}</h4>`)
        }
        else if (inline.startsWith('## '))
        {
            if (inList) { out.push('</ul>'); inList = false }
            out.push(`<h3>${inline.slice(3)}</h3>`)
        }
        else if (inline.startsWith('- ') || inline.startsWith('* '))
        {
            if (!inList) { out.push('<ul>'); inList = true }
            out.push(`<li>${inline.slice(2)}</li>`)
        }
        else
        {
            if (inList) { out.push('</ul>'); inList = false }
            out.push(`<p>${inline}</p>`)
        }
    }
    if (inList) out.push('</ul>')
    return out.join('\n')
}

function isValidUrlField(value)
{
    const v = String(value || '').trim()
    if (!v) return true
    if (v.startsWith('/uploads/') || v.startsWith('/')) return true
    try
    {
        const parsed = new URL(v)
        return parsed.protocol === 'https:' || parsed.protocol === 'http:'
    }
    catch
    {
        return false
    }
}

export class AdminApp
{
    constructor(container, options = {})
    {
        this.container = container
        this.onNavigate = options.onNavigate || (() => {})
        this.activeModule = 'overview'
        this.projectTab = 'basics'
        this.user = null
        this.authState = 'loading'
        this.authError = ''
        this.sessionExpiredNotice = ''
        this.toast = null
        this.toastTimer = null
        this.pendingConfirm = null
        this.mobileMenuOpen = false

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
        this.projectSlugTouched = false
        this.markdownPreview = false
        this.draftAvailable = null
        this.editingSkill = null
        this.editingJourney = null
        this.editingService = null
        this.editingExpIndex = -1
        this.editingHighlightIndex = -1
        this.editingAchievementIndex = -1
        this.editingCertIndex = -1

        this.messageFilter = 'all'
        this.projectSearch = ''
        this.projectVisibilityFilter = 'all'
        this.projectStatusFilter = 'all'
        this.projectFeaturedFilter = 'all'
        this.mediaFilter = 'all'
        this.auditEntityFilter = ''
        this.auditActionFilter = ''
        this.githubImportUrl = ''
        this.githubLoading = false

        this.uploadProgress = null
        this.isDirty = false
        this.dragProjectId = null
        this.dragMediaId = null

        this.unsubAuth = null
        this.keyHandler = null
        this.beforeUnloadHandler = null
        this.activityHandler = null
        this.inactivityTimer = null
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
        this.editingAchievementIndex = -1
        this.editingCertIndex = -1
        this.pendingConfirm = null
        this.isDirty = false
        this.uploadProgress = null
    }

    markDirty(flag = true)
    {
        this.isDirty = Boolean(flag)
    }

    resetInactivityTimer()
    {
        if (this.inactivityTimer)
            clearTimeout(this.inactivityTimer)
        if (this.authState !== 'ready')
            return
        this.inactivityTimer = setTimeout(async () =>
        {
            this.sessionExpiredNotice = 'Signed out automatically after 30 minutes of inactivity.'
            await signOutUser().catch(() => {})
        }, INACTIVITY_LIMIT_MS)
    }

    requestConfirm({ title, body, confirmLabel = 'Confirm', onConfirm })
    {
        this.pendingConfirm = { title, body, confirmLabel, onConfirm }
        this.render()
    }

    guardDiscard(action)
    {
        if (!this.isDirty)
        {
            action()
            return
        }
        this.requestConfirm({
            title: 'Unsaved Changes',
            body: 'You have unsaved edits in the current form. Discard those changes and continue?',
            confirmLabel: 'Discard Changes',
            onConfirm: () =>
            {
                this.markDirty(false)
                action()
            }
        })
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
        if (res.status === 401)
        {
            this.sessionExpiredNotice = 'Your session expired. Please sign in again.'
            this.authState = 'signed_out'
            this.render()
            throw new Error('Session expired (401)')
        }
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
        }, 4400)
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

        this.beforeUnloadHandler = (e) =>
        {
            if (this.isDirty)
            {
                e.preventDefault()
                e.returnValue = ''
            }
        }
        window.addEventListener('beforeunload', this.beforeUnloadHandler)

        this.activityHandler = () => this.resetInactivityTimer()
        document.addEventListener('pointerdown', this.activityHandler, { passive: true })
        document.addEventListener('keydown', this.activityHandler, { passive: true })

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
                this.sessionExpiredNotice = ''
                this.resetInactivityTimer()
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
        if (this.beforeUnloadHandler)
        {
            window.removeEventListener('beforeunload', this.beforeUnloadHandler)
            this.beforeUnloadHandler = null
        }
        if (this.activityHandler)
        {
            document.removeEventListener('pointerdown', this.activityHandler)
            document.removeEventListener('keydown', this.activityHandler)
            this.activityHandler = null
        }
        if (this.inactivityTimer)
        {
            clearTimeout(this.inactivityTimer)
            this.inactivityTimer = null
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
            else if (mod === 'profile' || mod === 'experience' || mod === 'credentials' || mod === 'settings')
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
            else if (mod === 'messages')
            {
                const msgs = await this.apiFetch('/api/admin/messages')
                this.messagesList = msgs.messages || []
            }
            else if (mod === 'audit')
            {
                const qs = new URLSearchParams()
                if (this.auditEntityFilter) qs.set('entityType', this.auditEntityFilter)
                if (this.auditActionFilter) qs.set('action', this.auditActionFilter)
                const query = qs.toString() ? `?${qs.toString()}` : ''
                const logs = await this.apiFetch(`/api/admin/audit-logs${query}`)
                this.auditLogs = logs.logs || []
            }
        }
        catch (err)
        {
            this.showToast(err.message || 'Failed to load admin data', true)
        }
    }

    uploadFileWithProgress(url, file, altText = '')
    {
        return new Promise(async (resolve, reject) =>
        {
            const token = await getIdToken().catch(() => null)
            if (!token)
            {
                reject(new Error('Authentication required'))
                return
            }

            const xhr = new XMLHttpRequest()
            xhr.open('POST', url, true)
            xhr.setRequestHeader('Authorization', `Bearer ${token}`)
            xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream')
            xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name))
            xhr.setRequestHeader('X-Alt-Text', encodeURIComponent(altText || ''))

            xhr.upload.onprogress = (ev) =>
            {
                if (ev.lengthComputable)
                {
                    const pct = Math.min(100, Math.round((ev.loaded / ev.total) * 100))
                    this.uploadProgress = { label: file.name, percent: pct }
                    const bar = this.container.querySelector('.js-upload-progress-fill')
                    const txt = this.container.querySelector('.js-upload-progress-text')
                    if (bar && txt)
                    {
                        bar.style.width = `${pct}%`
                        txt.textContent = `Uploading ${file.name} (${pct}%)`
                    }
                    else
                    {
                        this.render()
                    }
                }
            }

            xhr.onload = () =>
            {
                this.uploadProgress = null
                let data = {}
                try { data = JSON.parse(xhr.responseText || '{}') } catch {}
                if (xhr.status >= 200 && xhr.status < 300)
                    resolve(data.asset)
                else
                    reject(new Error(data.error || `Upload failed (${xhr.status})`))
            }

            xhr.onerror = () =>
            {
                this.uploadProgress = null
                reject(new Error('Network error during upload'))
            }

            xhr.send(file)
        })
    }

    async uploadFile(file, altText = '')
    {
        return this.uploadFileWithProgress('/api/admin/media', file, altText)
    }

    async replaceAssetFile(assetId, file, altText = '')
    {
        return this.uploadFileWithProgress(`/api/admin/media/${assetId}/replace`, file, altText)
    }

    async downloadMessagesCsv()
    {
        const token = await getIdToken()
        if (!token) throw new Error('Authentication required')
        const res = await fetch('/api/admin/messages/export', {
            headers: { Authorization: `Bearer ${token}` }
        })
        if (!res.ok)
            throw new Error(`Export failed (${res.status})`)
        const blob = await res.blob()
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `contact-messages-${new Date().toISOString().slice(0, 10)}.csv`
        document.body.appendChild(a)
        a.click()
        a.remove()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
    }

    newEmptyProject()
    {
        const nextNum = String(this.projectsList.length + 1).padStart(2, '0')
        return {
            slug: '',
            projectNumber: nextNum,
            title: '',
            category: 'Web Application',
            galleryCategories: ['Web Application'],
            status: 'Personal project',
            statusType: 'personal',
            featured: false,
            published: true,
            sortOrder: this.projectsList.length + 1,
            projectDate: '',
            year: String(new Date().getFullYear()),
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
            groupedStack: {},
            contribution: '',
            architecture: '',
            challengePairs: [],
            processSteps: [],
            implementationDetails: '',
            challenges: '',
            solutions: '',
            results: '',
            lessonsLearned: '',
            liveUrl: '',
            repoUrl: '',
            docsUrl: '',
            videoUrl: '',
            caseStudyPdfUrl: '',
            coverImageUrl: '',
            billboardImageUrl: '',
            coverImageAlt: '',
            versions: [],
            media: []
        }
    }

    openProjectEditor(project)
    {
        this.editingProject = JSON.parse(JSON.stringify(project))
        this.projectTab = 'basics'
        this.projectSlugTouched = Boolean(project.id)
        this.markdownPreview = false
        this.markDirty(false)
        this.draftAvailable = null
        try
        {
            const key = `${DRAFT_KEY_PREFIX}${project.id || 'new'}`
            const saved = localStorage.getItem(key)
            if (saved)
            {
                const parsed = JSON.parse(saved)
                if (parsed && parsed.title !== undefined)
                    this.draftAvailable = { key, savedAt: parsed._savedAt || '', data: parsed }
            }
        }
        catch {}
        this.render()
    }

    syncCurrentTabIntoEditingProject()
    {
        if (!this.editingProject) return
        const form = this.container.querySelector('form.js-project-form')
        if (!form) return
        const p = this.editingProject
        const getVal = (name) =>
        {
            const el = form.querySelector(`[name="${name}"]`)
            return el ? el.value : undefined
        }
        const splitLines = (v) =>
            String(v || '')
                .split(/\r?\n/)
                .map((s) => s.trim())
                .filter(Boolean)
        const splitComma = (v) =>
            String(v || '')
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)

        const fields = [
            'title', 'slug', 'projectNumber', 'category', 'status', 'statusType',
            'role', 'teamType', 'projectDate', 'year', 'shortSummary',
            'liveUrl', 'repoUrl', 'docsUrl', 'videoUrl', 'caseStudyPdfUrl',
            'overview', 'problemSolved', 'whyCreated', 'contribution',
            'architecture', 'implementationDetails', 'challenges', 'solutions',
            'results', 'lessonsLearned', 'coverImageUrl', 'billboardImageUrl', 'coverImageAlt'
        ]
        for (const f of fields)
        {
            const v = getVal(f)
            if (v !== undefined) p[f] = v
        }

        const sortEl = form.querySelector('[name="sortOrder"]')
        if (sortEl) p.sortOrder = Number(sortEl.value || 0)

        const featEl = form.querySelector('[name="featured"]')
        if (featEl) p.featured = featEl.checked

        const pubEl = form.querySelector('[name="published"]')
        if (pubEl) p.published = pubEl.checked

        const galCatEl = getVal('galleryCategories')
        if (galCatEl !== undefined) p.galleryCategories = splitComma(galCatEl)

        const objEl = getVal('objectives')
        if (objEl !== undefined) p.objectives = splitLines(objEl)

        const impEl = getVal('implementedFeatures')
        if (impEl !== undefined) p.implementedFeatures = splitLines(impEl)

        const planEl = getVal('plannedFeatures')
        if (planEl !== undefined) p.plannedFeatures = splitLines(planEl)

        const futEl = getVal('futureImprovements')
        if (futEl !== undefined) p.futureImprovements = splitLines(futEl)

        const procEl = getVal('processSteps')
        if (procEl !== undefined) p.processSteps = splitLines(procEl)

        const techEl = getVal('technologies')
        if (techEl !== undefined) p.technologies = splitComma(techEl)

        const challengeRows = form.querySelectorAll('.js-challenge-pair-row')
        if (challengeRows.length > 0)
        {
            p.challengePairs = Array.from(challengeRows).map((row) => ({
                title: row.querySelector('.js-cp-title')?.value?.trim() || '',
                detail: row.querySelector('.js-cp-detail')?.value?.trim() || ''
            })).filter((pair) => pair.title || pair.detail)
        }

        const stackGroupInputs = form.querySelectorAll('.js-grouped-stack-input')
        if (stackGroupInputs.length > 0)
        {
            const nextGrouped = { ...(p.groupedStack || {}) }
            stackGroupInputs.forEach((inp) =>
            {
                const k = inp.dataset.stackGroup
                if (k)
                {
                    const vals = splitComma(inp.value)
                    if (vals.length) nextGrouped[k] = vals
                    else delete nextGrouped[k]
                }
            })
            p.groupedStack = nextGrouped
        }

        try
        {
            const key = `${DRAFT_KEY_PREFIX}${p.id || 'new'}`
            localStorage.setItem(key, JSON.stringify({ ...p, _savedAt: new Date().toISOString() }))
        }
        catch {}
    }

    async saveProfilePatch(patch, toastMessage)
    {
        const current = this.profileData || portfolioStore.profile
        const nextPayload = { ...current, ...patch }
        const saved = await this.apiFetch('/api/admin/profile', {
            method: 'PUT',
            body: nextPayload
        })
        this.profileData = saved.profile
        this.markDirty(false)
        await portfolioStore.refresh()
        if (toastMessage)
            this.showToast(toastMessage)
        else
            this.render()
    }

    async saveProjectFromEditor(mode)
    {
        this.syncCurrentTabIntoEditingProject()
        const p = this.editingProject
        if (!p) return
        const publishedVal = mode === 'draft'
            ? false
            : mode === 'publish'
                ? true
                : p.published !== false

        const plannedList = Array.isArray(p.plannedFeatures) ? p.plannedFeatures : []
        const futureList = Array.isArray(p.futureImprovements) && p.futureImprovements.length
            ? p.futureImprovements
            : plannedList

        const payload = {
            slug: String(p.slug || toSlug(p.title)),
            projectNumber: String(p.projectNumber || '').trim() || null,
            title: String(p.title || ''),
            category: String(p.category || 'Web Application'),
            galleryCategories: Array.isArray(p.galleryCategories) && p.galleryCategories.length ? p.galleryCategories : [String(p.category || 'Web')],
            status: String(p.status || 'Personal project'),
            statusType: String(p.statusType || 'personal'),
            featured: Boolean(p.featured),
            published: publishedVal,
            sortOrder: Number(p.sortOrder || 0),
            projectDate: String(p.projectDate || '').trim() || null,
            year: String(p.year || '').trim() || null,
            role: String(p.role || 'Developer'),
            teamType: String(p.teamType || '').trim() || null,
            shortSummary: String(p.shortSummary || ''),
            overview: String(p.overview || ''),
            problemSolved: String(p.problemSolved || '').trim() || null,
            whyCreated: String(p.whyCreated || '').trim() || null,
            objectives: Array.isArray(p.objectives) ? p.objectives : [],
            implementedFeatures: Array.isArray(p.implementedFeatures) ? p.implementedFeatures : [],
            plannedFeatures: plannedList,
            futureImprovements: futureList,
            technologies: Array.isArray(p.technologies) ? p.technologies : [],
            groupedStack: p.groupedStack && typeof p.groupedStack === 'object' ? p.groupedStack : {},
            contribution: String(p.contribution || '').trim() || null,
            architecture: String(p.architecture || '').trim() || null,
            challengePairs: Array.isArray(p.challengePairs) ? p.challengePairs : [],
            processSteps: Array.isArray(p.processSteps) ? p.processSteps : [],
            implementationDetails: String(p.implementationDetails || p.overview || 'Implementation details pending.'),
            challenges: String(p.challenges || '').trim() || null,
            solutions: String(p.solutions || '').trim() || null,
            results: String(p.results || '').trim() || null,
            lessonsLearned: String(p.lessonsLearned || '').trim() || null,
            liveUrl: String(p.liveUrl || '').trim() || null,
            repoUrl: String(p.repoUrl || '').trim() || null,
            docsUrl: String(p.docsUrl || '').trim() || null,
            videoUrl: String(p.videoUrl || '').trim() || null,
            caseStudyPdfUrl: String(p.caseStudyPdfUrl || '').trim() || null,
            coverImageUrl: String(p.coverImageUrl || '').trim() || null,
            billboardImageUrl: String(p.billboardImageUrl || '').trim() || null,
            coverImageAlt: String(p.coverImageAlt || '').trim() || null
        }

        let savedId = Number(p.id || 0)
        if (savedId > 0)
        {
            await this.apiFetch(`/api/admin/projects/${savedId}`, { method: 'PUT', body: payload })
        }
        else
        {
            const created = await this.apiFetch('/api/admin/projects', { method: 'POST', body: payload })
            savedId = created.project?.id || 0
        }

        try
        {
            localStorage.removeItem(`${DRAFT_KEY_PREFIX}${p.id || 'new'}`)
            localStorage.removeItem(`${DRAFT_KEY_PREFIX}new`)
        }
        catch {}

        this.markDirty(false)
        this.draftAvailable = null
        await this.loadModuleData('projects')
        const refreshed = this.projectsList.find((item) => item.id === savedId)
        this.editingProject = refreshed ? JSON.parse(JSON.stringify(refreshed)) : null
        await portfolioStore.refresh()
        this.showToast(publishedVal ? 'Project saved & published.' : 'Project saved as draft.')
    }

    bindEvents()
    {
        this.container.addEventListener('input', (e) =>
        {
            const el = e.target
            if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement))
                return

            if (el.classList.contains('js-project-search-input'))
            {
                this.projectSearch = el.value
                this.render()
                const restored = this.container.querySelector('.js-project-search-input')
                if (restored)
                {
                    restored.focus()
                    restored.setSelectionRange(this.projectSearch.length, this.projectSearch.length)
                }
                return
            }

            if (el.classList.contains('js-github-import-input'))
            {
                this.githubImportUrl = el.value
                return
            }

            if (this.editingProject && el.closest('form.js-project-form'))
            {
                if (el.name === 'slug')
                    this.projectSlugTouched = true
                if (el.name === 'title' && !this.projectSlugTouched && !this.editingProject.id)
                {
                    const slugInput = el.form?.querySelector('input[name="slug"]')
                    if (slugInput)
                        slugInput.value = toSlug(el.value)
                }
                if (el.name && el.name.endsWith('Url'))
                {
                    const badge = el.parentElement?.querySelector('.js-url-hint')
                    if (badge)
                    {
                        const ok = isValidUrlField(el.value)
                        badge.textContent = !el.value.trim() ? '' : ok ? 'Valid URL' : 'Use https:// or /uploads/...'
                        badge.className = `js-url-hint admin-url-hint ${ok ? 'is-ok' : 'is-bad'}`
                    }
                }
                this.markDirty(true)
            }
            else if (el.closest('.admin-form'))
            {
                this.markDirty(true)
            }
        })

        this.container.addEventListener('dragstart', (e) =>
        {
            const projRow = e.target.closest('tr[data-project-drag-id]')
            if (projRow)
            {
                this.dragProjectId = Number(projRow.dataset.projectDragId)
                projRow.classList.add('is-dragging')
                return
            }
            const mediaCard = e.target.closest('[data-media-drag-id]')
            if (mediaCard)
            {
                this.dragMediaId = Number(mediaCard.dataset.mediaDragId)
                mediaCard.classList.add('is-dragging')
            }
        })

        this.container.addEventListener('dragend', () =>
        {
            this.dragProjectId = null
            this.dragMediaId = null
            this.container.querySelectorAll('.is-dragging').forEach((n) => n.classList.remove('is-dragging'))
        })

        this.container.addEventListener('dragover', (e) =>
        {
            if (this.dragProjectId || this.dragMediaId)
                e.preventDefault()
        })

        this.container.addEventListener('drop', async (e) =>
        {
            const targetRow = e.target.closest('tr[data-project-drag-id]')
            if (targetRow && this.dragProjectId)
            {
                e.preventDefault()
                const targetId = Number(targetRow.dataset.projectDragId)
                if (targetId && targetId !== this.dragProjectId)
                {
                    const ordered = [...this.projectsList]
                    const fromIdx = ordered.findIndex((p) => p.id === this.dragProjectId)
                    const toIdx = ordered.findIndex((p) => p.id === targetId)
                    if (fromIdx >= 0 && toIdx >= 0)
                    {
                        const [moved] = ordered.splice(fromIdx, 1)
                        ordered.splice(toIdx, 0, moved)
                        try
                        {
                            await this.apiFetch('/api/admin/projects/reorder', {
                                method: 'POST',
                                body: { ids: ordered.map((p) => p.id) }
                            })
                            await this.loadModuleData('projects')
                            await portfolioStore.refresh()
                            this.showToast('Project order saved.')
                        }
                        catch (err)
                        {
                            this.showToast(err.message, true)
                        }
                    }
                }
                this.dragProjectId = null
                return
            }

            const targetMedia = e.target.closest('[data-media-drag-id]')
            if (targetMedia && this.dragMediaId && this.editingProject?.id)
            {
                e.preventDefault()
                const targetId = Number(targetMedia.dataset.mediaDragId)
                const gallery = Array.isArray(this.editingProject.media) ? [...this.editingProject.media] : []
                const fromIdx = gallery.findIndex((m) => m.id === this.dragMediaId)
                const toIdx = gallery.findIndex((m) => m.id === targetId)
                if (fromIdx >= 0 && toIdx >= 0 && fromIdx !== toIdx)
                {
                    const [moved] = gallery.splice(fromIdx, 1)
                    gallery.splice(toIdx, 0, moved)
                    try
                    {
                        await this.apiFetch(`/api/admin/projects/${this.editingProject.id}/media/reorder`, {
                            method: 'PUT',
                            body: { mediaIds: gallery.map((m) => m.id) }
                        })
                        await this.loadModuleData('projects')
                        this.editingProject = JSON.parse(JSON.stringify(this.projectsList.find((p) => p.id === this.editingProject.id) || this.editingProject))
                        await portfolioStore.refresh()
                        this.showToast('Gallery order updated.')
                    }
                    catch (err)
                    {
                        this.showToast(err.message, true)
                    }
                }
                this.dragMediaId = null
            }
        })

        this.container.addEventListener('click', async (e) =>
        {
            const target = e.target.closest('button, a[data-route]')
            if (!target) return

            if (target.classList.contains('js-admin-sidebar-toggle'))
            {
                this.mobileMenuOpen = !this.mobileMenuOpen
                this.render()
                return
            }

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
                const route = target.dataset.route
                this.guardDiscard(() =>
                {
                    this.mobileMenuOpen = false
                    this.onNavigate(route)
                })
                return
            }

            if (target.classList.contains('js-preview-game'))
            {
                this.guardDiscard(() =>
                {
                    this.mobileMenuOpen = false
                    this.onNavigate('/?enter3d=1')
                })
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
                this.markDirty(false)
                await signOutUser()
                return
            }

            if (target.dataset.module)
            {
                const nextMod = target.dataset.module
                this.guardDiscard(async () =>
                {
                    this.activeModule = nextMod
                    this.mobileMenuOpen = false
                    this.editingProject = null
                    this.editingSkill = null
                    this.editingJourney = null
                    this.editingService = null
                    this.editingExpIndex = -1
                    this.editingHighlightIndex = -1
                    this.editingAchievementIndex = -1
                    this.editingCertIndex = -1
                    await this.loadModuleData(this.activeModule)
                    this.render()
                })
                return
            }

            if (target.dataset.quickModule)
            {
                const mod = target.dataset.quickModule
                const visFilter = target.dataset.visFilter
                const newProj = target.dataset.newProject === '1'
                this.guardDiscard(async () =>
                {
                    this.activeModule = mod
                    if (visFilter)
                        this.projectVisibilityFilter = visFilter
                    await this.loadModuleData(this.activeModule)
                    if (newProj)
                        this.openProjectEditor(this.newEmptyProject())
                    else
                        this.render()
                })
                return
            }

            if (target.dataset.projectTab && this.editingProject)
            {
                this.syncCurrentTabIntoEditingProject()
                this.projectTab = target.dataset.projectTab
                this.render()
                return
            }

            if (target.classList.contains('js-toggle-md-preview'))
            {
                this.syncCurrentTabIntoEditingProject()
                this.markdownPreview = !this.markdownPreview
                this.render()
                return
            }

            if (target.classList.contains('js-restore-local-draft') && this.draftAvailable && this.editingProject)
            {
                const d = this.draftAvailable.data
                this.editingProject = { ...this.editingProject, ...d }
                this.draftAvailable = null
                this.markDirty(true)
                this.showToast('Local unsaved draft restored into editor.')
                return
            }

            if (target.classList.contains('js-discard-local-draft') && this.draftAvailable)
            {
                try { localStorage.removeItem(this.draftAvailable.key) } catch {}
                this.draftAvailable = null
                this.render()
                return
            }

            if (target.classList.contains('js-github-autofill'))
            {
                const url = this.githubImportUrl.trim() || this.container.querySelector('.js-github-import-input')?.value?.trim() || ''
                if (!url)
                {
                    this.showToast('Paste a https://github.com/owner/repo URL first.', true)
                    return
                }
                this.githubLoading = true
                this.render()
                try
                {
                    const res = await this.apiFetch('/api/admin/github-preview', {
                        method: 'POST',
                        body: { repoUrl: url }
                    })
                    const pv = res.preview || {}
                    if (!this.editingProject)
                        this.openProjectEditor(this.newEmptyProject())
                    else
                        this.syncCurrentTabIntoEditingProject()
                    Object.assign(this.editingProject, {
                        title: this.editingProject.title || pv.title || '',
                        slug: this.editingProject.slug || pv.slug || '',
                        shortSummary: this.editingProject.shortSummary || pv.shortSummary || '',
                        overview: this.editingProject.overview || pv.overview || '',
                        technologies: this.editingProject.technologies?.length ? this.editingProject.technologies : (pv.technologies || []),
                        repoUrl: pv.repoUrl || this.editingProject.repoUrl || url,
                        liveUrl: pv.liveUrl || this.editingProject.liveUrl || '',
                        year: pv.year || this.editingProject.year || ''
                    })
                    this.markDirty(true)
                    this.githubLoading = false
                    this.showToast('GitHub repository details imported.')
                }
                catch (err)
                {
                    this.githubLoading = false
                    this.showToast(err.message, true)
                }
                return
            }

            if (target.dataset.projVisFilter)
            {
                this.projectVisibilityFilter = target.dataset.projVisFilter
                this.render()
                return
            }

            if (target.dataset.mediaFilter)
            {
                this.mediaFilter = target.dataset.mediaFilter
                this.render()
                return
            }

            // Project list & editor actions
            if (target.classList.contains('js-new-project'))
            {
                this.openProjectEditor(this.newEmptyProject())
                return
            }

            if (target.classList.contains('js-edit-project'))
            {
                const id = Number(target.dataset.id)
                const found = this.projectsList.find((p) => p.id === id)
                if (found) this.openProjectEditor(found)
                return
            }

            if (target.classList.contains('js-duplicate-project'))
            {
                const id = Number(target.dataset.id)
                try
                {
                    await this.apiFetch(`/api/admin/projects/${id}/duplicate`, { method: 'POST' })
                    await this.loadModuleData('projects')
                    await portfolioStore.refresh()
                    this.showToast('Project duplicated as draft.')
                }
                catch (err)
                {
                    this.showToast(err.message, true)
                }
                return
            }

            if (target.classList.contains('js-restore-version') && this.editingProject?.id)
            {
                const versionIndex = Number(target.dataset.versionIndex)
                this.requestConfirm({
                    title: 'Restore Previous Version',
                    body: 'Restore text fields from this saved snapshot? Current unsaved form edits will be overwritten.',
                    confirmLabel: 'Restore Snapshot',
                    onConfirm: async () =>
                    {
                        try
                        {
                            const res = await this.apiFetch(`/api/admin/projects/${this.editingProject.id}/restore-version`, {
                                method: 'POST',
                                body: { index: versionIndex }
                            })
                            this.markDirty(false)
                            await this.loadModuleData('projects')
                            if (res.project) this.openProjectEditor(res.project)
                            await portfolioStore.refresh()
                            this.showToast('Project snapshot restored.')
                        }
                        catch (err)
                        {
                            this.showToast(err.message, true)
                        }
                    }
                })
                return
            }

            if (target.classList.contains('js-cancel-edit'))
            {
                this.guardDiscard(() =>
                {
                    this.editingProject = null
                    this.editingSkill = null
                    this.editingJourney = null
                    this.editingService = null
                    this.render()
                })
                return
            }

            // Tech chip helpers inside Tab 4
            if (target.classList.contains('js-add-tech-chip') && this.editingProject)
            {
                this.syncCurrentTabIntoEditingProject()
                const chip = target.dataset.tech || this.container.querySelector('.js-custom-tech-input')?.value?.trim() || ''
                if (chip)
                {
                    const list = Array.isArray(this.editingProject.technologies) ? [...this.editingProject.technologies] : []
                    if (!list.includes(chip)) list.push(chip)
                    this.editingProject.technologies = list
                    this.markDirty(true)
                    this.render()
                }
                return
            }

            if (target.classList.contains('js-remove-tech-chip') && this.editingProject)
            {
                this.syncCurrentTabIntoEditingProject()
                const idx = Number(target.dataset.index)
                const list = [...(this.editingProject.technologies || [])]
                list.splice(idx, 1)
                this.editingProject.technologies = list
                this.markDirty(true)
                this.render()
                return
            }

            // Challenge Pair helpers inside Tab 3
            if (target.classList.contains('js-add-challenge-pair') && this.editingProject)
            {
                this.syncCurrentTabIntoEditingProject()
                const list = Array.isArray(this.editingProject.challengePairs) ? [...this.editingProject.challengePairs] : []
                list.push({ title: '', detail: '' })
                this.editingProject.challengePairs = list
                this.markDirty(true)
                this.render()
                return
            }

            if (target.classList.contains('js-remove-challenge-pair') && this.editingProject)
            {
                this.syncCurrentTabIntoEditingProject()
                const idx = Number(target.dataset.index)
                const list = [...(this.editingProject.challengePairs || [])]
                list.splice(idx, 1)
                this.editingProject.challengePairs = list
                this.markDirty(true)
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
                            body: { mediaIds: gallery.map((m) => m.id) }
                        })
                        await this.loadModuleData('projects')
                        this.editingProject = JSON.parse(JSON.stringify(this.projectsList.find((p) => p.id === projectId) || this.editingProject))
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
                    this.editingProject = JSON.parse(JSON.stringify(this.projectsList.find((p) => p.id === projectId) || this.editingProject))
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
                            this.editingProject = JSON.parse(JSON.stringify(this.projectsList.find((p) => p.id === projectId) || this.editingProject))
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
                    this.editingProject = JSON.parse(JSON.stringify(this.projectsList.find((p) => p.id === projectId) || this.editingProject))
                    await portfolioStore.refresh()
                    this.showToast('Cover image updated.')
                }
                catch (err)
                {
                    this.showToast(err.message, true)
                }
                return
            }

            if (target.classList.contains('js-set-project-billboard'))
            {
                const projectId = Number(target.dataset.projectId)
                const url = target.dataset.url || ''
                const matchingAsset = this.mediaList.find((a) => a.url === url)
                const billboardUrl = matchingAsset?.variants?.billboardUrl || url
                try
                {
                    await this.apiFetch(`/api/admin/projects/${projectId}`, {
                        method: 'PATCH',
                        body: { billboardImageUrl: billboardUrl }
                    })
                    await this.loadModuleData('projects')
                    this.editingProject = JSON.parse(JSON.stringify(this.projectsList.find((p) => p.id === projectId) || this.editingProject))
                    await portfolioStore.refresh()
                    this.showToast('3D Game Billboard image assigned (16:9).')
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
                    this.editingProject = JSON.parse(JSON.stringify(this.projectsList.find((p) => p.id === projectId) || this.editingProject))
                    await portfolioStore.refresh()
                    this.showToast('Media added to project gallery.')
                }
                catch (err)
                {
                    this.showToast(err.message, true)
                }
                return
            }

            // Photo Wall actions (Profile & 3D About District)
            if (target.classList.contains('js-add-photowall-item'))
            {
                const current = this.profileData || portfolioStore.profile
                const list = Array.isArray(current.photoWall) ? [...current.photoWall] : []
                const url = target.dataset.url || ''
                const alt = target.dataset.alt || ''
                if (url)
                {
                    list.push({ url, caption: alt || 'Portfolio highlight', alt: alt || 'Portfolio visual' })
                    await this.saveProfilePatch({ photoWall: list }, 'Added frame to 3D Photo Wall.')
                }
                return
            }

            if (target.classList.contains('js-remove-photowall-item'))
            {
                const idx = Number(target.dataset.index)
                const current = this.profileData || portfolioStore.profile
                const list = [...(current.photoWall || [])]
                list.splice(idx, 1)
                await this.saveProfilePatch({ photoWall: list }, 'Removed Photo Wall frame.')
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
                    ? `WARNING: This file is currently referenced in ${inUseCount} place(s): ${(asset.usageLocations || []).join(', ')}. Deleting it will break those visuals unless replaced.`
                    : `Permanently delete "${asset?.originalName || 'this asset'}" and all its WebP derivatives?`
                this.requestConfirm({
                    title: inUseCount > 0 ? 'Asset Is Currently In Use' : 'Delete Media Asset',
                    body: usageNote,
                    confirmLabel: inUseCount > 0 ? 'Force Delete Asset' : 'Delete Asset',
                    onConfirm: async () =>
                    {
                        try
                        {
                            const suffix = inUseCount > 0 ? '?force=1' : ''
                            await this.apiFetch(`/api/admin/media/${id}${suffix}`, { method: 'DELETE' })
                            await this.loadModuleData('media')
                            this.showToast('Media file and variants deleted.')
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

            // Experience, Highlights, Achievements & Certifications CRUD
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
                    body: `Remove "${item?.role || 'this entry'}"?`,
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
                    description: 'Factual summary of shipped deliverable or milestone.'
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

            if (target.classList.contains('js-add-achievement'))
            {
                const current = this.profileData || portfolioStore.profile
                const list = Array.isArray(current.achievements) ? [...current.achievements] : []
                list.push({
                    id: `ach-${Date.now()}`,
                    title: 'New Achievement',
                    issuer: 'Organization / Event',
                    period: String(new Date().getFullYear()),
                    description: '',
                    imageUrl: null,
                    linkUrl: null
                })
                this.editingAchievementIndex = list.length - 1
                await this.saveProfilePatch({ achievements: list }, 'New achievement record added.')
                return
            }
            if (target.classList.contains('js-edit-achievement'))
            {
                const idx = Number(target.dataset.index)
                this.editingAchievementIndex = this.editingAchievementIndex === idx ? -1 : idx
                this.render()
                return
            }
            if (target.classList.contains('js-delete-achievement'))
            {
                const idx = Number(target.dataset.index)
                const current = this.profileData || portfolioStore.profile
                const list = [...(current.achievements || [])]
                const item = list[idx]
                this.requestConfirm({
                    title: 'Delete Achievement Record',
                    body: `Remove "${item?.title || 'this achievement'}"?`,
                    confirmLabel: 'Remove Record',
                    onConfirm: async () =>
                    {
                        list.splice(idx, 1)
                        this.editingAchievementIndex = -1
                        await this.saveProfilePatch({ achievements: list }, 'Achievement removed.')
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
                    title: 'New Credential',
                    issuer: 'Issuing Institution',
                    period: String(new Date().getFullYear()),
                    description: '',
                    credentialUrl: null,
                    imageUrl: null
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
                    body: `Remove "${item?.title || item?.name || 'this certification'}"?`,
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
                this.markDirty(false)
                this.render()
                return
            }
            if (target.classList.contains('js-edit-skill'))
            {
                const id = Number(target.dataset.id)
                this.editingSkill = this.skillsList.find((s) => s.id === id) || null
                this.markDirty(false)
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
                this.markDirty(false)
                this.render()
                return
            }
            if (target.classList.contains('js-edit-journey'))
            {
                const id = Number(target.dataset.id)
                this.editingJourney = this.journeyList.find((j) => j.id === id) || null
                this.markDirty(false)
                this.render()
                return
            }
            if (target.classList.contains('js-pick-journey-media'))
            {
                const url = target.dataset.url || ''
                const field = this.container.querySelector('form.js-journey-form input[name="imageUrl"]')
                if (field && url)
                {
                    field.value = url
                    this.markDirty(true)
                }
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
                this.markDirty(false)
                this.render()
                return
            }
            if (target.classList.contains('js-edit-service'))
            {
                const id = Number(target.dataset.id)
                this.editingService = this.servicesList.find((s) => s.id === id) || null
                this.markDirty(false)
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
            if (target.classList.contains('js-export-messages-csv'))
            {
                try
                {
                    await this.downloadMessagesCsv()
                    this.showToast('Messages exported to CSV.')
                }
                catch (err)
                {
                    this.showToast(err.message, true)
                }
                return
            }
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
                    await this.loadModuleData('messages')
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
                            await this.loadModuleData('messages')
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
            const el = e.target
            if (el instanceof HTMLSelectElement)
            {
                if (el.classList.contains('js-project-status-filter'))
                {
                    this.projectStatusFilter = el.value
                    this.render()
                    return
                }
                if (el.classList.contains('js-project-featured-filter'))
                {
                    this.projectFeaturedFilter = el.value
                    this.render()
                    return
                }
                if (el.classList.contains('js-audit-entity-filter'))
                {
                    this.auditEntityFilter = el.value
                    await this.loadModuleData('audit')
                    this.render()
                    return
                }
                if (el.classList.contains('js-audit-action-filter'))
                {
                    this.auditActionFilter = el.value
                    await this.loadModuleData('audit')
                    this.render()
                    return
                }
            }

            if (!(el instanceof HTMLInputElement)) return

            if (el.classList.contains('js-media-upload-input') && el.files?.length)
            {
                try
                {
                    for (const file of Array.from(el.files))
                        await this.uploadFile(file)
                    await this.loadModuleData(this.activeModule)
                    this.showToast(`Uploaded ${el.files.length} file(s).`)
                }
                catch (err)
                {
                    this.showToast(err.message, true)
                }
                el.value = ''
                return
            }

            if (el.classList.contains('js-replace-asset-input') && el.files?.[0])
            {
                const id = Number(el.dataset.id)
                const altText = el.dataset.alt || ''
                try
                {
                    await this.replaceAssetFile(id, el.files[0], altText)
                    await this.loadModuleData('media')
                    await portfolioStore.refresh()
                    this.showToast('Asset replaced and all matching references updated.')
                }
                catch (err)
                {
                    this.showToast(err.message, true)
                }
                el.value = ''
                return
            }

            if (el.classList.contains('js-upload-profile-portrait') && el.files?.[0])
            {
                try
                {
                    const asset = await this.uploadFile(el.files[0], 'Sanjaya Lakshan portrait')
                    const targetField = this.container.querySelector('input[name="profileImageUrl"]')
                    if (targetField) targetField.value = asset.url
                    this.markDirty(true)
                    this.showToast('Portrait uploaded. Click Save Profile to apply.')
                }
                catch (err)
                {
                    this.showToast(err.message, true)
                }
                el.value = ''
                return
            }

            if (el.classList.contains('js-upload-resume-pdf') && el.files?.[0])
            {
                try
                {
                    const asset = await this.uploadFile(el.files[0], 'Sanjaya Lakshan Resume PDF')
                    const targetField = this.container.querySelector('input[name="resumeUrl"]')
                    if (targetField) targetField.value = asset.url
                    this.markDirty(true)
                    this.showToast('Resume PDF uploaded. Click Save Profile to publish.')
                }
                catch (err)
                {
                    this.showToast(err.message, true)
                }
                el.value = ''
                return
            }

            if (el.classList.contains('js-upload-fullcv-pdf') && el.files?.[0])
            {
                try
                {
                    const asset = await this.uploadFile(el.files[0], 'Sanjaya Lakshan Full CV PDF')
                    const targetField = this.container.querySelector('input[name="fullCvUrl"]')
                    if (targetField) targetField.value = asset.url
                    this.markDirty(true)
                    this.showToast('Full CV PDF uploaded. Click Save Profile to publish.')
                }
                catch (err)
                {
                    this.showToast(err.message, true)
                }
                el.value = ''
                return
            }

            if (el.classList.contains('js-upload-project-pdf') && el.files?.[0] && this.editingProject)
            {
                try
                {
                    const asset = await this.uploadFile(el.files[0], `${this.editingProject.title || 'Project'} Case Study PDF`)
                    this.syncCurrentTabIntoEditingProject()
                    this.editingProject.caseStudyPdfUrl = asset.url
                    const targetField = this.container.querySelector('input[name="caseStudyPdfUrl"]')
                    if (targetField) targetField.value = asset.url
                    this.markDirty(true)
                    this.showToast('Case study PDF uploaded. Save project to attach.')
                }
                catch (err)
                {
                    this.showToast(err.message, true)
                }
                el.value = ''
                return
            }

            if (el.classList.contains('js-upload-project-gallery') && el.files?.length)
            {
                const projectId = Number(el.dataset.projectId)
                if (!projectId) return
                try
                {
                    for (const file of Array.from(el.files))
                    {
                        const asset = await this.uploadFile(file, this.editingProject?.title || '')
                        await this.apiFetch(`/api/admin/projects/${projectId}/media`, {
                            method: 'POST',
                            body: { imageUrl: asset.url, altText: asset.altText || file.name }
                        })
                    }
                    await this.loadModuleData('projects')
                    this.editingProject = JSON.parse(JSON.stringify(this.projectsList.find((p) => p.id === projectId) || this.editingProject))
                    await portfolioStore.refresh()
                    this.showToast('Screenshot(s) uploaded with WebP variants.')
                }
                catch (err)
                {
                    this.showToast(err.message, true)
                }
                el.value = ''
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
                        interests: splitLines('aboutInterests'),
                        hobbies: splitLines('hobbies'),
                        introduction: splitLines('introduction'),
                        gameAboutText: String(fd.get('gameAboutText') || '').trim() || null,
                        availabilityStatus: String(fd.get('availabilityStatus') || '').trim() || undefined,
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
                    }, 'Profile, availability, CV & 3D persona saved.')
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

                if (form.classList.contains('js-achievement-item-form'))
                {
                    const idx = Number(form.dataset.index)
                    const current = this.profileData || portfolioStore.profile
                    const list = [...(current.achievements || [])]
                    list[idx] = {
                        ...list[idx],
                        id: list[idx]?.id || `ach-${idx + 1}`,
                        title: String(fd.get('title') || ''),
                        issuer: String(fd.get('issuer') || ''),
                        period: String(fd.get('period') || ''),
                        description: String(fd.get('description') || ''),
                        imageUrl: String(fd.get('imageUrl') || '').trim() || null,
                        linkUrl: String(fd.get('linkUrl') || '').trim() || null
                    }
                    this.editingAchievementIndex = -1
                    await this.saveProfilePatch({ achievements: list }, 'Achievement updated.')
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
                        title: String(fd.get('title') || ''),
                        issuer: String(fd.get('issuer') || ''),
                        period: String(fd.get('period') || ''),
                        description: String(fd.get('description') || ''),
                        credentialUrl: String(fd.get('credentialUrl') || '').trim() || null,
                        imageUrl: String(fd.get('imageUrl') || '').trim() || null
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
                            achievements: form.querySelector('input[name="vis_achievements"]')?.checked !== false,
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
                    const submitterMode = e.submitter?.dataset?.saveMode
                    await this.saveProjectFromEditor(submitterMode)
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
                    this.markDirty(false)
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
                    this.markDirty(false)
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
                    this.markDirty(false)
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

    renderUploadProgress()
    {
        if (!this.uploadProgress) return ''
        return `
            <div class="admin-progress-wrap" role="status">
                <div class="admin-progress-text js-upload-progress-text">Uploading ${escapeHtml(this.uploadProgress.label)} (${this.uploadProgress.percent}%)</div>
                <div class="admin-progress-track">
                    <div class="admin-progress-fill js-upload-progress-fill" style="width:${this.uploadProgress.percent}%;"></div>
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
                        ${this.sessionExpiredNotice ? `<p class="admin-error-box">${escapeHtml(this.sessionExpiredNotice)}</p>` : ''}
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
            <div class="admin-topbar">
                <button type="button" class="classic-btn ghost admin-mobile-nav-btn js-admin-sidebar-toggle" aria-expanded="${String(this.mobileMenuOpen)}">
                    ☰ Menu
                </button>
                <div class="admin-topbar-status">
                    ${this.isDirty ? '<span class="admin-pill is-warn">Unsaved edits</span>' : '<span class="admin-muted">Signed in: ' + escapeHtml(this.user?.email || '') + '</span>'}
                </div>
                <div class="admin-head-actions">
                    <a href="/" data-route="/" class="classic-btn ghost">Preview Site</a>
                    <button type="button" class="classic-btn ghost js-preview-game">Preview Game</button>
                    <button type="button" class="classic-btn ghost js-admin-signout">Sign Out</button>
                </div>
            </div>
            <div class="admin-layout ${this.mobileMenuOpen ? 'is-menu-open' : ''}">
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
                    ${this.renderUploadProgress()}
                    ${this.renderActiveModule()}
                </main>
            </div>
            ${this.renderConfirmModal()}
        `
    }

    renderActiveModule()
    {
        if (this.activeModule === 'overview') return this.renderOverview()
        if (this.activeModule === 'projects') return this.renderProjects()
        if (this.activeModule === 'media') return this.renderMedia()
        if (this.activeModule === 'profile') return this.renderProfile()
        if (this.activeModule === 'experience') return this.renderExperienceAndHighlights()
        if (this.activeModule === 'credentials') return this.renderCredentials()
        if (this.activeModule === 'skills') return this.renderSkills()
        if (this.activeModule === 'journey') return this.renderJourney()
        if (this.activeModule === 'services') return this.renderServices()
        if (this.activeModule === 'messages') return this.renderMessages()
        if (this.activeModule === 'audit') return this.renderAuditLog()
        if (this.activeModule === 'settings') return this.renderSettings()
        return ''
    }

    renderOverview()
    {
        const c = this.overviewData?.counts || {}
        const health = this.overviewData?.health || {}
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
                <div class="admin-stat-card"><span>Media Assets</span><strong>${c.mediaAssets ?? 0}</strong><small class="admin-muted">${formatBytes(c.mediaBytes)}</small></div>
                <div class="admin-stat-card"><span>Unread Messages</span><strong>${c.unreadMessages ?? 0} / ${c.messages ?? 0}</strong></div>
            </div>
            <section class="admin-panel">
                <div class="admin-panel-head">
                    <h2>System Health</h2>
                    <span class="admin-pill">${health.databaseConnected ? 'Connected' : 'Checking'}</span>
                </div>
                <div class="admin-health-row">
                    <span>Database: <strong>${escapeHtml(health.databaseMode || 'Cloud SQL PostgreSQL')}</strong></span>
                    <span>Media Storage: <strong>${escapeHtml(health.storageMode || 'Local Disk (/uploads)')}</strong></span>
                    <span>Queued Contact Fallback: <strong>${Number(health.pendingContactQueue || 0)}</strong></span>
                </div>
            </section>
            <div class="admin-split-grid">
                <section class="admin-panel">
                    <div class="admin-panel-head">
                        <h2>Recent Contact Messages</h2>
                        <button type="button" class="classic-btn ghost" data-quick-module="messages">Open Inbox</button>
                    </div>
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
                    <div class="admin-panel-head">
                        <h2>Recent Activity</h2>
                        <button type="button" class="classic-btn ghost" data-quick-module="audit">View Full Log</button>
                    </div>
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
        const photoWall = Array.isArray(p.photoWall) ? p.photoWall : []
        const imageAssets = this.mediaList.filter((a) => a.mimeType?.startsWith('image/'))

        return `
            <header class="admin-page-head">
                <div>
                    <p class="admin-kicker">MODULE / PROFILE & 3D PERSONA</p>
                    <h1>Profile, Bio, Availability, CV & Photo Wall</h1>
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
                    <label>Availability Note<input name="availabilityNote" value="${escapeHtml(p.availabilityNote || '')}" /></label>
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
                    <label>Resume PDF URL
                        <input name="resumeUrl" value="${escapeHtml(p.resumeUrl || '')}" placeholder="/uploads/resume.pdf" />
                        <span class="admin-upload-inline">Upload Resume PDF: <input type="file" accept="application/pdf" class="js-upload-resume-pdf" /></span>
                    </label>
                    <label>Full CV PDF URL
                        <input name="fullCvUrl" value="${escapeHtml(p.fullCvUrl || '')}" placeholder="/uploads/full-cv.pdf" />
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
                    <label>Development Interests (one per line)
                        <textarea name="aboutInterests" rows="3">${escapeHtml((about.interests || p.interests || []).join('\n'))}</textarea>
                    </label>
                    <label>Personal Hobbies (one per line — shown in 3D About District)
                        <textarea name="hobbies" rows="3">${escapeHtml((p.hobbies || []).join('\n'))}</textarea>
                    </label>
                    <label>3D Driving Game Bio / Workstation Summary
                        <textarea name="gameAboutText" rows="3" placeholder="Concise intro shown on the 3D About District board">${escapeHtml(p.gameAboutText || '')}</textarea>
                    </label>
                </div>
                <div class="admin-form-actions">
                    <button type="submit" class="classic-btn primary">Save Profile, Availability & CV</button>
                </div>
            </form>

            <section class="admin-panel" style="margin-top:20px;">
                <div class="admin-panel-head">
                    <h2>3D World Photo Wall (${photoWall.length})</h2>
                    <span class="admin-muted">Frames displayed on the 3D About Workstation District</span>
                </div>
                ${photoWall.length === 0 ? '<p class="admin-muted">No custom photo frames added yet. Pick uploaded images below to display in the 3D world.</p>' : ''}
                <div class="admin-media-grid" style="margin-bottom:14px;">
                    ${photoWall.map((frame, idx) => `
                        <div class="admin-media-card">
                            <img src="${escapeHtml(frame.url)}" alt="${escapeHtml(frame.alt || frame.caption || '')}" />
                            <div class="admin-media-meta">
                                <strong>${escapeHtml(frame.caption || 'Frame #' + (idx + 1))}</strong>
                                <button type="button" class="classic-btn ghost js-remove-photowall-item" data-index="${idx}">Remove Frame</button>
                            </div>
                        </div>
                    `).join('')}
                </div>
                ${imageAssets.length > 0 ? `
                    <p class="admin-muted" style="margin-bottom:6px;">Add from Media Library:</p>
                    <div class="admin-chip-row">
                        ${imageAssets.map((a) => `
                            <button type="button" class="admin-chip-btn js-add-photowall-item" data-url="${escapeHtml(a.url)}" data-alt="${escapeHtml(a.altText || a.originalName)}">
                                + ${escapeHtml(a.originalName)}
                            </button>
                        `).join('')}
                    </div>
                ` : ''}
            </section>
        `
    }

    renderExperienceAndHighlights()
    {
        const p = this.profileData || portfolioStore.profile
        const expList = Array.isArray(p.experienceEntries) ? p.experienceEntries : []
        const highlights = Array.isArray(p.highlights) ? p.highlights : []

        return `
            <header class="admin-page-head">
                <div>
                    <p class="admin-kicker">MODULE / EXPERIENCE & HIGHLIGHTS</p>
                    <h1>Experience Entries & Engineering Highlights</h1>
                </div>
            </header>
            <section class="admin-panel">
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
        `
    }

    renderCredentials()
    {
        const p = this.profileData || portfolioStore.profile
        const achievements = Array.isArray(p.achievements) ? p.achievements : []
        const certs = Array.isArray(p.certifications) ? p.certifications : []

        return `
            <header class="admin-page-head">
                <div>
                    <p class="admin-kicker">MODULE / CREDENTIALS</p>
                    <h1>Achievements & Certifications</h1>
                </div>
            </header>

            <section class="admin-panel">
                <div class="admin-panel-head">
                    <h2>Verified Achievements (${achievements.length})</h2>
                    <button type="button" class="classic-btn primary js-add-achievement">+ Add Achievement</button>
                </div>
                ${achievements.length === 0 ? '<p class="admin-muted">Empty lists remain hidden on the public website until real records are added.</p>' : ''}
                <div class="admin-cards-list">
                    ${achievements.map((item, idx) => `
                        <article class="admin-msg-card">
                            <div class="admin-panel-head">
                                <div>
                                    <strong>${escapeHtml(item.title)}</strong>
                                    <div class="admin-muted">${escapeHtml(item.issuer || '')} · ${escapeHtml(item.period || '')}</div>
                                </div>
                                <div class="admin-row-actions">
                                    <button type="button" class="classic-btn ghost js-edit-achievement" data-index="${idx}">${this.editingAchievementIndex === idx ? 'Close' : 'Edit'}</button>
                                    <button type="button" class="classic-btn ghost js-delete-achievement" data-index="${idx}">Delete</button>
                                </div>
                            </div>
                            ${this.editingAchievementIndex === idx ? `
                                <form class="admin-form js-achievement-item-form" data-index="${idx}">
                                    <div class="admin-form-grid">
                                        <label>Title<input name="title" required value="${escapeHtml(item.title || '')}" /></label>
                                        <label>Issuer / Competition<input name="issuer" value="${escapeHtml(item.issuer || '')}" /></label>
                                        <label>Period / Year<input name="period" value="${escapeHtml(item.period || '')}" /></label>
                                        <label>Reference URL (optional)<input name="linkUrl" value="${escapeHtml(item.linkUrl || '')}" /></label>
                                        <label>Image URL (optional)<input name="imageUrl" value="${escapeHtml(item.imageUrl || '')}" /></label>
                                    </div>
                                    <label>Description<textarea name="description" rows="2">${escapeHtml(item.description || '')}</textarea></label>
                                    <div class="admin-form-actions"><button type="submit" class="classic-btn primary">Save Achievement</button></div>
                                </form>
                            ` : `<p>${escapeHtml(item.description || '')}</p>`}
                        </article>
                    `).join('')}
                </div>
            </section>

            <section class="admin-panel" style="margin-top:16px;">
                <div class="admin-panel-head">
                    <h2>Certifications (${certs.length})</h2>
                    <button type="button" class="classic-btn primary js-add-cert">+ Add Certification</button>
                </div>
                ${certs.length === 0 ? '<p class="admin-muted">Empty lists remain hidden on the public website until real records are added.</p>' : ''}
                <div class="admin-cards-list">
                    ${certs.map((item, idx) => `
                        <article class="admin-msg-card">
                            <div class="admin-panel-head">
                                <div>
                                    <strong>${escapeHtml(item.title || item.name || 'Certification')}</strong>
                                    <div class="admin-muted">${escapeHtml(item.issuer || '')} · ${escapeHtml(item.period || item.date || '')}</div>
                                </div>
                                <div class="admin-row-actions">
                                    <button type="button" class="classic-btn ghost js-edit-cert" data-index="${idx}">${this.editingCertIndex === idx ? 'Close' : 'Edit'}</button>
                                    <button type="button" class="classic-btn ghost js-delete-cert" data-index="${idx}">Delete</button>
                                </div>
                            </div>
                            ${this.editingCertIndex === idx ? `
                                <form class="admin-form js-cert-item-form" data-index="${idx}">
                                    <div class="admin-form-grid">
                                        <label>Credential Title<input name="title" required value="${escapeHtml(item.title || item.name || '')}" /></label>
                                        <label>Issuer<input name="issuer" required value="${escapeHtml(item.issuer || '')}" /></label>
                                        <label>Date / Period<input name="period" value="${escapeHtml(item.period || item.date || '')}" /></label>
                                        <label>Credential Verification URL<input name="credentialUrl" value="${escapeHtml(item.credentialUrl || item.verificationUrl || '')}" /></label>
                                        <label>Certificate Asset / Badge URL<input name="imageUrl" value="${escapeHtml(item.imageUrl || item.assetUrl || '')}" /></label>
                                    </div>
                                    <label>Notes / Scope<textarea name="description" rows="2">${escapeHtml(item.description || '')}</textarea></label>
                                    <div class="admin-form-actions"><button type="submit" class="classic-btn primary">Save Certification</button></div>
                                </form>
                            ` : `<p>${escapeHtml(item.description || '')}</p>`}
                        </article>
                    `).join('')}
                </div>
            </section>
        `
    }

    renderProjectEditor(p)
    {
        const gallery = Array.isArray(p.media) ? p.media : []
        const versions = Array.isArray(p.versions) ? p.versions : []
        const challengePairs = Array.isArray(p.challengePairs) ? p.challengePairs : []
        const technologies = Array.isArray(p.technologies) ? p.technologies : []
        const groupedStack = p.groupedStack && typeof p.groupedStack === 'object' ? p.groupedStack : {}
        const activeTab = this.projectTab || 'basics'

        const renderTabContent = () =>
        {
            if (activeTab === 'basics')
            {
                return `
                    <div class="admin-form-grid">
                        <label>Title<input name="title" required value="${escapeHtml(p.title)}" /></label>
                        <label>URL Slug (/projects/slug)<input name="slug" required value="${escapeHtml(p.slug)}" /></label>
                        <label>Display Number (e.g. 01)<input name="projectNumber" value="${escapeHtml(p.projectNumber || '')}" placeholder="01" /></label>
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
                        <label>Sort Order<input name="sortOrder" type="number" value="${Number(p.sortOrder || 0)}" /></label>
                    </div>
                    <div class="admin-checks-row">
                        <label class="admin-check"><input type="checkbox" name="featured" ${p.featured ? 'checked' : ''} /> Featured Project</label>
                        <label class="admin-check"><input type="checkbox" name="published" ${p.published !== false ? 'checked' : ''} /> Published on Website (uncheck for Draft)</label>
                    </div>
                    <label>Short Summary (Card Description)<textarea name="shortSummary" rows="3" required>${escapeHtml(p.shortSummary)}</textarea></label>
                `
            }

            if (activeTab === 'links')
            {
                const urlInput = (label, name, val, placeholder) => `
                    <label>${label}
                        <div class="admin-url-row">
                            <input name="${name}" value="${escapeHtml(val || '')}" placeholder="${placeholder}" />
                            ${val && isValidUrlField(val) ? `<a href="${escapeHtml(sanitizeHref(val) || val)}" target="_blank" rel="noopener noreferrer" class="classic-btn ghost">Open</a>` : ''}
                        </div>
                        <span class="js-url-hint admin-url-hint"></span>
                    </label>
                `
                return `
                    <div class="admin-form-grid">
                        ${urlInput('Live Demo URL (optional)', 'liveUrl', p.liveUrl, 'https://...')}
                        ${urlInput('GitHub Repository URL (optional)', 'repoUrl', p.repoUrl, 'https://github.com/...')}
                        ${urlInput('Demo Video URL (YouTube / MP4)', 'videoUrl', p.videoUrl, 'https://...')}
                        ${urlInput('Documentation URL (optional)', 'docsUrl', p.docsUrl, 'https://...')}
                        ${urlInput('Case Study PDF URL (optional)', 'caseStudyPdfUrl', p.caseStudyPdfUrl, '/uploads/case-study.pdf')}
                    </div>
                    <label class="admin-upload-inline">Upload Case Study PDF:
                        <input type="file" accept="application/pdf" class="js-upload-project-pdf" />
                    </label>
                `
            }

            if (activeTab === 'casestudy')
            {
                return `
                    <div class="admin-panel-head">
                        <span class="admin-muted">Supports light Markdown (**bold**, ## headings, - bullets, \`code\`)</span>
                        <button type="button" class="classic-btn ghost js-toggle-md-preview">${this.markdownPreview ? 'Back to Edit' : 'Live Markdown Preview'}</button>
                    </div>
                    ${
                        this.markdownPreview
                            ? `<div class="admin-md-preview">
                                <h3>Overview</h3>${renderSimpleMarkdown(p.overview)}
                                <h3>Problem Solved</h3>${renderSimpleMarkdown(p.problemSolved)}
                                <h3>Architecture &amp; Approach</h3>${renderSimpleMarkdown(p.architecture)}
                                <h3>Implementation Details</h3>${renderSimpleMarkdown(p.implementationDetails)}
                                <h3>Results &amp; Lessons</h3>${renderSimpleMarkdown(p.results)}${renderSimpleMarkdown(p.lessonsLearned)}
                            </div>`
                            : `
                                <label>Overview<textarea name="overview" rows="3" required>${escapeHtml(p.overview)}</textarea></label>
                                <label>Why It Was Created<textarea name="whyCreated" rows="2">${escapeHtml(p.whyCreated || '')}</textarea></label>
                                <label>Problem Being Solved<textarea name="problemSolved" rows="3">${escapeHtml(p.problemSolved || '')}</textarea></label>
                                <label>Main Objectives (one per line)<textarea name="objectives" rows="3">${escapeHtml((p.objectives || []).join('\n'))}</textarea></label>
                                <label>Role & Contribution<textarea name="contribution" rows="2">${escapeHtml(p.contribution || '')}</textarea></label>
                                <label>Architecture & Technical Approach<textarea name="architecture" rows="3">${escapeHtml(p.architecture || '')}</textarea></label>
                                <label>Development Process Steps (one step per line)<textarea name="processSteps" rows="3">${escapeHtml((p.processSteps || []).join('\n'))}</textarea></label>
                                <label>Implemented Features (one per line)<textarea name="implementedFeatures" rows="4">${escapeHtml((p.implementedFeatures || []).join('\n'))}</textarea></label>
                                <label>Planned / Next Features (one per line)<textarea name="plannedFeatures" rows="3">${escapeHtml((p.plannedFeatures || []).join('\n'))}</textarea></label>
                                <label>Future Improvements (one per line)<textarea name="futureImprovements" rows="3">${escapeHtml((Array.isArray(p.futureImprovements) ? p.futureImprovements : []).join('\n'))}</textarea></label>
                                <label>Implementation Details<textarea name="implementationDetails" rows="4" required>${escapeHtml(p.implementationDetails)}</textarea></label>

                                <div class="admin-panel" style="margin:6px 0;">
                                    <div class="admin-panel-head">
                                        <h3>Engineering Challenges & Solutions (${challengePairs.length})</h3>
                                        <button type="button" class="classic-btn ghost js-add-challenge-pair">+ Add Challenge Pair</button>
                                    </div>
                                    ${challengePairs.map((pair, idx) => `
                                        <div class="admin-challenge-pair js-challenge-pair-row">
                                            <input type="text" class="js-cp-title" value="${escapeHtml(pair.title || '')}" placeholder="Challenge summary" />
                                            <textarea rows="2" class="js-cp-detail" placeholder="Root cause and solution">${escapeHtml(pair.detail || '')}</textarea>
                                            <button type="button" class="classic-btn ghost js-remove-challenge-pair" data-index="${idx}">Remove</button>
                                        </div>
                                    `).join('')}
                                </div>

                                <div class="admin-form-grid">
                                    <label>Challenges Summary<textarea name="challenges" rows="3">${escapeHtml(p.challenges || '')}</textarea></label>
                                    <label>Solutions Summary<textarea name="solutions" rows="3">${escapeHtml(p.solutions || '')}</textarea></label>
                                </div>
                                <label>Results / Outcomes<textarea name="results" rows="2">${escapeHtml(p.results || '')}</textarea></label>
                                <label>Lessons Learned<textarea name="lessonsLearned" rows="2">${escapeHtml(p.lessonsLearned || '')}</textarea></label>
                            `
                    }
                    ${versions.length > 0 ? `
                        <section class="admin-panel" style="margin-top:12px;">
                            <div class="admin-panel-head">
                                <h3>Version History (Last ${versions.length} saves)</h3>
                            </div>
                            <ul class="admin-list">
                                ${versions.map((v, idx) => `
                                    <li>
                                        <div><strong>${escapeHtml(v.title || p.title)}</strong> · <span class="admin-muted">${new Date(v.savedAt).toLocaleString()} by ${escapeHtml(v.savedBy || 'admin')}</span></div>
                                        <button type="button" class="classic-btn ghost js-restore-version" data-version-index="${idx}">Restore</button>
                                    </li>
                                `).join('')}
                            </ul>
                        </section>
                    ` : ''}
                `
            }

            if (activeTab === 'stack')
            {
                return `
                    <label>Technologies (comma-separated)
                        <input name="technologies" value="${escapeHtml(technologies.join(', '))}" />
                    </label>
                    <div class="admin-chip-row">
                        ${technologies.map((t, idx) => `
                            <span class="admin-chip-tag">
                                ${escapeHtml(t)}
                                <button type="button" class="js-remove-tech-chip" data-index="${idx}" title="Remove">×</button>
                            </span>
                        `).join('')}
                    </div>
                    <div class="admin-url-row">
                        <input type="text" class="js-custom-tech-input" placeholder="Add technology…" />
                        <button type="button" class="classic-btn ghost js-add-tech-chip">+ Add Tag</button>
                    </div>
                    <div>
                        <p class="admin-muted" style="margin-bottom:6px;">Quick Add Suggestions:</p>
                        <div class="admin-chip-row">
                            ${TECH_SUGGESTIONS.filter((s) => !technologies.includes(s)).map((s) => `
                                <button type="button" class="admin-chip-btn js-add-tech-chip" data-tech="${escapeHtml(s)}">+ ${escapeHtml(s)}</button>
                            `).join('')}
                        </div>
                    </div>
                    <hr class="admin-divider" />
                    <p class="admin-muted">Grouped Tech Stack (used on Case Study architecture breakdown):</p>
                    <div class="admin-form-grid">
                        ${STACK_GROUPS.map((g) => `
                            <label>${escapeHtml(g.label)} (comma-separated)
                                <input type="text" class="js-grouped-stack-input" data-stack-group="${g.key}" value="${escapeHtml((groupedStack[g.key] || []).join(', '))}" />
                            </label>
                        `).join('')}
                    </div>
                `
            }

            // Tab 5: media
            return `
                <div class="admin-form-grid">
                    <label>Cover Image URL<input name="coverImageUrl" value="${escapeHtml(p.coverImageUrl || '')}" /></label>
                    <label>Cover Alt Text<input name="coverImageAlt" value="${escapeHtml(p.coverImageAlt || '')}" /></label>
                    <label>3D Game Billboard Image URL (16:9)<input name="billboardImageUrl" value="${escapeHtml(p.billboardImageUrl || '')}" placeholder="Defaults to Cover Image if empty" /></label>
                </div>
                ${p.billboardImageUrl ? `
                    <div class="admin-billboard-preview">
                        <span class="admin-muted">3D Game Billboard Preview (16:9):</span>
                        <img src="${escapeHtml(p.billboardImageUrl)}" alt="3D billboard preview" />
                    </div>
                ` : ''}
                ${p.id ? `
                    <section class="admin-panel" style="margin-top:12px;">
                        <div class="admin-panel-head">
                            <h2>Project Gallery Screenshots (${gallery.length})</h2>
                            <label class="classic-btn primary">Upload Screenshot(s)
                                <input type="file" multiple accept="image/png,image/jpeg,image/webp" class="js-upload-project-gallery" data-project-id="${p.id}" hidden />
                            </label>
                        </div>
                        <p class="admin-muted" style="margin-bottom:8px;">Drag screenshots to reorder, or use arrows. You can also set any screenshot as the Card Cover or 3D Billboard.</p>
                        <div class="admin-media-grid">
                            ${gallery.map((m, idx) => `
                                <div class="admin-media-card" draggable="true" data-media-drag-id="${m.id}">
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
                                            <button type="button" class="classic-btn ghost js-set-project-billboard" data-project-id="${p.id}" data-url="${escapeHtml(m.imageUrl)}">Set 3D Billboard</button>
                                            <button type="button" class="classic-btn ghost js-delete-project-media" data-project-id="${p.id}" data-media-id="${m.id}">Remove</button>
                                        </div>
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                        ${this.mediaList.length > 0 ? `
                            <div style="margin-top:14px;">
                                <p class="admin-muted">Attach from Media Library:</p>
                                <div class="admin-chip-row">
                                    ${this.mediaList.filter((a) => a.mimeType?.startsWith('image/')).map((a) => `
                                        <button type="button" class="admin-chip-btn js-attach-media-to-project" data-project-id="${p.id}" data-url="${escapeHtml(a.url)}" data-alt="${escapeHtml(a.altText || a.originalName)}">+ ${escapeHtml(a.originalName)}</button>
                                    `).join('')}
                                </div>
                            </div>
                        ` : ''}
                    </section>
                ` : '<p class="admin-muted">Save the project once to unlock screenshot gallery uploads.</p>'}
            `
        }

        return `
            <header class="admin-page-head">
                <div>
                    <p class="admin-kicker">MODULE 02 / PROJECT EDITOR</p>
                    <h1>${p.id ? `Edit: ${escapeHtml(p.title)}` : 'Create New Project'}</h1>
                </div>
                <div class="admin-head-actions">
                    ${p.id && p.slug ? `<a href="/projects/${escapeHtml(p.slug)}?preview=1" data-route="/projects/${escapeHtml(p.slug)}?preview=1" class="classic-btn ghost">Preview Case Study</a>` : ''}
                    <button type="button" class="classic-btn ghost js-cancel-edit">Back to List</button>
                </div>
            </header>

            ${this.draftAvailable ? `
                <div class="admin-toast" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
                    <span>Local unsaved draft found (${this.draftAvailable.savedAt ? new Date(this.draftAvailable.savedAt).toLocaleString() : 'recent'}).</span>
                    <div class="admin-row-actions">
                        <button type="button" class="classic-btn primary js-restore-local-draft">Restore Draft</button>
                        <button type="button" class="classic-btn ghost js-discard-local-draft">Discard</button>
                    </div>
                </div>
            ` : ''}

            <div class="admin-panel" style="margin-bottom:14px;">
                <div class="admin-url-row">
                    <input type="url" class="admin-search js-github-import-input" style="flex:1;" placeholder="Import from GitHub (https://github.com/owner/repo)" value="${escapeHtml(this.githubImportUrl)}" />
                    <button type="button" class="classic-btn ghost js-github-autofill" ${this.githubLoading ? 'disabled' : ''}>${this.githubLoading ? 'Fetching…' : 'GitHub Auto-Fill'}</button>
                </div>
            </div>

            <div class="admin-tabs-bar" role="tablist" aria-label="Project editor tabs">
                ${PROJECT_TABS.map((tab) => `
                    <button type="button" role="tab" aria-selected="${String(activeTab === tab.id)}" class="admin-chip-btn ${activeTab === tab.id ? 'is-active' : ''}" data-project-tab="${tab.id}">
                        ${escapeHtml(tab.label)}
                    </button>
                `).join('')}
            </div>

            <form class="admin-form js-project-form" data-id="${p.id || 0}">
                ${renderTabContent()}
                <div class="admin-form-actions">
                    <button type="submit" class="classic-btn primary" data-save-mode="publish">Save &amp; Publish</button>
                    <button type="submit" class="classic-btn ghost" data-save-mode="draft">Save as Draft</button>
                    <button type="submit" class="classic-btn ghost">Save (Use Checkbox)</button>
                    <button type="button" class="classic-btn ghost js-cancel-edit">Cancel</button>
                </div>
            </form>
        `
    }

    renderProjects()
    {
        if (this.editingProject)
            return this.renderProjectEditor(this.editingProject)

        const q = this.projectSearch.trim().toLowerCase()
        const publishedCount = this.projectsList.filter((p) => p.published).length
        const draftCount = this.projectsList.length - publishedCount
        const statuses = Array.from(new Set(this.projectsList.map((p) => p.status).filter(Boolean)))
        const filtered = this.projectsList.filter((p) =>
        {
            if (this.projectVisibilityFilter === 'published' && !p.published) return false
            if (this.projectVisibilityFilter === 'draft' && p.published) return false
            if (this.projectStatusFilter !== 'all' && p.status !== this.projectStatusFilter) return false
            if (this.projectFeaturedFilter === 'featured' && !p.featured) return false
            return !q || p.title.toLowerCase().includes(q) || p.category.toLowerCase().includes(q)
        })

        return `
            <header class="admin-page-head">
                <div>
                    <p class="admin-kicker">MODULE 02 / PROJECTS</p>
                    <h1>Projects (${this.projectsList.length})</h1>
                </div>
                <div class="admin-head-actions">
                    <input type="search" class="admin-search js-project-search-input" placeholder="Search projects…" value="${escapeHtml(this.projectSearch)}" />
                    <button type="button" class="classic-btn primary js-new-project">+ New Project</button>
                </div>
            </header>
            <div class="admin-panel" style="margin-bottom:12px;">
                <div class="admin-url-row">
                    <input type="url" class="admin-search js-github-import-input" style="flex:1;" placeholder="Create project from GitHub URL (https://github.com/owner/repo)" value="${escapeHtml(this.githubImportUrl)}" />
                    <button type="button" class="classic-btn ghost js-github-autofill" ${this.githubLoading ? 'disabled' : ''}>${this.githubLoading ? 'Fetching…' : 'GitHub Import'}</button>
                </div>
            </div>
            <div class="admin-panel-head" style="margin-bottom:12px;">
                <div class="admin-chip-row">
                    <button type="button" class="admin-chip-btn ${this.projectVisibilityFilter === 'all' ? 'is-active' : ''}" data-proj-vis-filter="all">All (${this.projectsList.length})</button>
                    <button type="button" class="admin-chip-btn ${this.projectVisibilityFilter === 'published' ? 'is-active' : ''}" data-proj-vis-filter="published">Published (${publishedCount})</button>
                    <button type="button" class="admin-chip-btn ${this.projectVisibilityFilter === 'draft' ? 'is-active' : ''}" data-proj-vis-filter="draft">Drafts (${draftCount})</button>
                </div>
                <div class="admin-head-actions">
                    <select class="admin-search js-project-status-filter" style="min-width:150px;">
                        <option value="all" ${this.projectStatusFilter === 'all' ? 'selected' : ''}>All statuses</option>
                        ${statuses.map((st) => `<option value="${escapeHtml(st)}" ${this.projectStatusFilter === st ? 'selected' : ''}>${escapeHtml(st)}</option>`).join('')}
                    </select>
                    <select class="admin-search js-project-featured-filter" style="min-width:130px;">
                        <option value="all" ${this.projectFeaturedFilter === 'all' ? 'selected' : ''}>All priority</option>
                        <option value="featured" ${this.projectFeaturedFilter === 'featured' ? 'selected' : ''}>Featured only</option>
                    </select>
                </div>
            </div>
            <p class="admin-muted" style="margin-bottom:8px;">Tip: Drag rows or use ↑ / ↓ arrows to set display order across the Classic site &amp; 3D World.</p>
            <div class="admin-table-wrap">
                <table class="admin-table">
                    <thead>
                        <tr><th>Order</th><th>Project</th><th>Category</th><th>Status</th><th>Visibility</th><th>Actions</th></tr>
                    </thead>
                    <tbody>
                        ${filtered.map((p) => `
                            <tr draggable="true" data-project-drag-id="${p.id}">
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
                                    <button type="button" class="classic-btn ghost js-duplicate-project" data-id="${p.id}">Duplicate</button>
                                    <button type="button" class="classic-btn ghost js-toggle-publish-project" data-id="${p.id}" data-published="${String(Boolean(p.published))}">${p.published ? 'Unpublish' : 'Publish'}</button>
                                    <a href="/projects/${escapeHtml(p.slug)}?preview=1" data-route="/projects/${escapeHtml(p.slug)}?preview=1" class="classic-btn ghost">Preview</a>
                                    <button type="button" class="classic-btn ghost js-delete-project" data-id="${p.id}" data-title="${escapeHtml(p.title)}">Delete</button>
                                </td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        `
    }

    renderMedia()
    {
        const filteredMedia = this.mediaList.filter((a) =>
        {
            if (this.mediaFilter === 'images') return a.mimeType?.startsWith('image/')
            if (this.mediaFilter === 'pdfs') return a.mimeType === 'application/pdf'
            return true
        })

        return `
            <header class="admin-page-head">
                <div>
                    <p class="admin-kicker">MODULE / MEDIA MANAGER</p>
                    <h1>Uploaded Images & Files (${this.mediaList.length})</h1>
                </div>
                <label class="classic-btn primary">Upload File(s)
                    <input type="file" multiple accept="image/png,image/jpeg,image/webp,application/pdf" class="js-media-upload-input" hidden />
                </label>
            </header>
            <div class="admin-chip-row" style="margin-bottom:12px;">
                <button type="button" class="admin-chip-btn ${this.mediaFilter === 'all' ? 'is-active' : ''}" data-media-filter="all">All (${this.mediaList.length})</button>
                <button type="button" class="admin-chip-btn ${this.mediaFilter === 'images' ? 'is-active' : ''}" data-media-filter="images">Images (${this.mediaList.filter((a) => a.mimeType?.startsWith('image/')).length})</button>
                <button type="button" class="admin-chip-btn ${this.mediaFilter === 'pdfs' ? 'is-active' : ''}" data-media-filter="pdfs">PDFs (${this.mediaList.filter((a) => a.mimeType === 'application/pdf').length})</button>
            </div>
            <div class="admin-media-grid">
                ${
                    filteredMedia.length === 0
                        ? '<p class="admin-muted">No files match this filter. Upload PNG, JPG, WebP, or PDF files up to 10 MB (auto-stripped EXIF & WebP derivatives generated).</p>'
                        : filteredMedia
                              .map((a) =>
                              {
                                  const usageCount = Number(a.usageCount || 0)
                                  const usageText = Array.isArray(a.usageLocations) && a.usageLocations.length
                                      ? a.usageLocations.join(' • ')
                                      : 'Not referenced'
                                  const variants = a.variants && typeof a.variants === 'object' ? a.variants : {}
                                  return `<div class="admin-media-card">
                                      ${
                                          a.mimeType === 'application/pdf'
                                              ? '<div class="admin-pdf-badge">PDF</div>'
                                              : `<img src="${escapeHtml(variants.thumbnailUrl || a.url)}" alt="${escapeHtml(a.altText || a.originalName)}" />`
                                      }
                                      <div class="admin-media-meta">
                                          <div class="admin-panel-head" style="margin-bottom:2px;">
                                              <strong>${escapeHtml(a.originalName)}</strong>
                                              <span class="admin-pill ${usageCount === 0 ? 'is-draft' : ''}" title="${escapeHtml(usageText)}">${usageCount > 0 ? `In use (${usageCount})` : 'Unused'}</span>
                                          </div>
                                          <span class="admin-muted">${formatBytes(a.sizeBytes)} · ${escapeHtml(a.mimeType)}</span>
                                          ${variants.billboardUrl ? '<span class="admin-muted">WebP variants: thumb · med · lg · 16:9 billboard</span>' : ''}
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
                    <div><p class="admin-kicker">MODULE / SKILLS</p><h1>${s.id ? 'Edit Skill Group' : 'New Skill Group'}</h1></div>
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
                <div><p class="admin-kicker">MODULE / SKILLS</p><h1>Skills & Technologies</h1></div>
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
                    <div><p class="admin-kicker">MODULE / JOURNEY</p><h1>${j.id ? 'Edit Milestone' : 'New Milestone'}</h1></div>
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
                        <label>External Link (optional)<input name="externalLink" value="${escapeHtml(j.externalLink || '')}" placeholder="https://..." /></label>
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
                <div><p class="admin-kicker">MODULE / JOURNEY</p><h1>Education & Career Journey</h1></div>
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
                    <div><p class="admin-kicker">MODULE / SERVICES</p><h1>${s.id ? 'Edit Service' : 'New Service'}</h1></div>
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
                <div><p class="admin-kicker">MODULE / SERVICES</p><h1>Services & Capabilities</h1></div>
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

    renderMessages()
    {
        const messages = this.messagesList.filter(
            (m) => this.messageFilter === 'all' || m.status === this.messageFilter
        )

        return `
            <header class="admin-page-head">
                <div>
                    <p class="admin-kicker">MODULE / CONTACT INBOX</p>
                    <h1>Contact Inquiries (${this.messagesList.length})</h1>
                </div>
                <div class="admin-head-actions">
                    <button type="button" class="classic-btn primary js-export-messages-csv">Export CSV</button>
                </div>
            </header>
            <div class="admin-chip-row" style="margin-bottom:12px;">
                ${['all', 'unread', 'read', 'replied', 'archived']
                    .map((f) => `<button type="button" class="admin-chip-btn ${this.messageFilter === f ? 'is-active' : ''}" data-msg-filter="${f}">${f}</button>`)
                    .join('')}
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
                                          <a class="classic-btn primary" href="mailto:${encodeURIComponent(m.senderEmail)}?subject=${encodeURIComponent(`Re: ${m.subject}`)}">Reply by Email</a>
                                          <button type="button" class="classic-btn ghost js-msg-status" data-id="${m.id}" data-status="read">Mark Read</button>
                                          <button type="button" class="classic-btn ghost js-msg-status" data-id="${m.id}" data-status="replied">Mark Replied</button>
                                          <button type="button" class="classic-btn ghost js-msg-status" data-id="${m.id}" data-status="unread">Mark Unread</button>
                                          <button type="button" class="classic-btn ghost js-msg-status" data-id="${m.id}" data-status="archived">Archive</button>
                                          <button type="button" class="classic-btn ghost js-delete-msg" data-id="${m.id}">Delete</button>
                                      </div>
                                  </article>`
                              )
                              .join('')
                }
            </div>
        `
    }

    renderAuditLog()
    {
        return `
            <header class="admin-page-head">
                <div>
                    <p class="admin-kicker">MODULE / AUDIT LOG</p>
                    <h1>Admin Activity Log (${this.auditLogs.length})</h1>
                </div>
                <div class="admin-head-actions">
                    <select class="admin-search js-audit-entity-filter" style="min-width:150px;">
                        <option value="" ${!this.auditEntityFilter ? 'selected' : ''}>All Entities</option>
                        ${['project', 'project_media', 'media_asset', 'site_profile', 'skill', 'journey', 'service', 'contact_message']
                            .map((ent) => `<option value="${ent}" ${this.auditEntityFilter === ent ? 'selected' : ''}>${ent}</option>`)
                            .join('')}
                    </select>
                    <select class="admin-search js-audit-action-filter" style="min-width:130px;">
                        <option value="" ${!this.auditActionFilter ? 'selected' : ''}>All Actions</option>
                        ${['create', 'update', 'patch', 'delete', 'publish', 'unpublish', 'reorder', 'duplicate', 'restore_version', 'upload', 'replace']
                            .map((act) => `<option value="${act}" ${this.auditActionFilter === act ? 'selected' : ''}>${act}</option>`)
                            .join('')}
                    </select>
                </div>
            </header>
            <div class="admin-table-wrap">
                <table class="admin-table">
                    <thead>
                        <tr><th>Timestamp</th><th>Actor</th><th>Action</th><th>Entity</th><th>Details</th></tr>
                    </thead>
                    <tbody>
                        ${
                            this.auditLogs.length === 0
                                ? '<tr><td colspan="5" class="admin-muted">No matching audit entries found.</td></tr>'
                                : this.auditLogs
                                      .map((l) => `
                                          <tr>
                                              <td class="admin-muted">${new Date(l.createdAt).toLocaleString()}</td>
                                              <td>${escapeHtml(l.actorEmail)}</td>
                                              <td><span class="admin-pill">${escapeHtml(l.action)}</span></td>
                                              <td>${escapeHtml(l.entityType)}${l.entityId ? ` #${escapeHtml(l.entityId)}` : ''}</td>
                                              <td>${escapeHtml(l.details || '—')}</td>
                                          </tr>
                                      `)
                                      .join('')
                        }
                    </tbody>
                </table>
            </div>
        `
    }

    renderSettings()
    {
        const p = this.profileData || portfolioStore.profile
        const vis = p.sectionVisibility || {}

        return `
            <header class="admin-page-head">
                <div><p class="admin-kicker">MODULE / SETTINGS</p><h1>SEO Metadata &amp; Section Visibility</h1></div>
            </header>
            <section class="admin-panel">
                <form class="admin-form js-settings-form">
                    <div class="admin-form-grid">
                        <label>SEO Page Title<input name="seoTitle" value="${escapeHtml(p.seoTitle || '')}" /></label>
                        <label>Social Share Image URL<input name="socialShareImageUrl" value="${escapeHtml(p.socialShareImageUrl || '/social/share-image.png')}" /></label>
                    </div>
                    <label>SEO Meta Description<textarea name="seoDescription" rows="2">${escapeHtml(p.seoDescription || '')}</textarea></label>
                    <p class="admin-muted">Toggle public sections on the Classic portfolio site:</p>
                    <div class="admin-checks-row">
                        <label class="admin-check"><input type="checkbox" name="vis_about" ${vis.about !== false ? 'checked' : ''} /> About</label>
                        <label class="admin-check"><input type="checkbox" name="vis_projects" ${vis.projects !== false ? 'checked' : ''} /> Projects</label>
                        <label class="admin-check"><input type="checkbox" name="vis_skills" ${vis.skills !== false ? 'checked' : ''} /> Skills</label>
                        <label class="admin-check"><input type="checkbox" name="vis_journey" ${vis.journey !== false ? 'checked' : ''} /> Journey</label>
                        <label class="admin-check"><input type="checkbox" name="vis_experience" ${vis.experience !== false ? 'checked' : ''} /> Experience</label>
                        <label class="admin-check"><input type="checkbox" name="vis_highlights" ${vis.highlights !== false ? 'checked' : ''} /> Highlights</label>
                        <label class="admin-check"><input type="checkbox" name="vis_achievements" ${vis.achievements === true ? 'checked' : ''} /> Achievements</label>
                        <label class="admin-check"><input type="checkbox" name="vis_certifications" ${vis.certifications === true ? 'checked' : ''} /> Certifications</label>
                        <label class="admin-check"><input type="checkbox" name="vis_services" ${vis.services !== false ? 'checked' : ''} /> Services</label>
                        <label class="admin-check"><input type="checkbox" name="vis_contact" ${vis.contact !== false ? 'checked' : ''} /> Contact</label>
                        <label class="admin-check"><input type="checkbox" name="vis_world3d" ${vis.world3d !== false ? 'checked' : ''} /> 3D World Button</label>
                    </div>
                    <div class="admin-form-actions"><button type="submit" class="classic-btn primary">Save Settings</button></div>
                </form>
            </section>
        `
    }
}
