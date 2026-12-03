import * as THREE from 'three/webgpu'
import { color } from 'three/tsl'
import { Game } from './Game.js'
import { View } from './View.js'
import { computeDriftMetrics } from './utilities/vehicleDynamics.js'

const BADGES_STORAGE_KEY = 'sanjaya_tech_badges_v1'
const BEST_DRIFT_STORAGE_KEY = 'sanjaya_best_drift_v1'
const LANDSCAPE_TIP_STORAGE_KEY = 'sanjaya_landscape_tip_dismissed'

const TECH_BADGE_SPECS = [
    { id: 'react',      name: 'React & UI',       color: '#61DAFB', zone: 'projects',     offset: [ 4.5, 2.8 ] },
    { id: 'threejs',    name: 'Three.js / 3D',    color: '#EC6D2C', zone: 'landing',      offset: [ 6.2, -4.6 ] },
    { id: 'postgres',   name: 'PostgreSQL',       color: '#58D5C9', zone: 'projects',     offset: [ -5.2, 5.2 ] },
    { id: 'flutter',    name: 'Flutter',          color: '#42A5F5', zone: 'lab',          offset: [ 4.2, -3.8 ] },
    { id: 'typescript', name: 'TypeScript',       color: '#4B9BFF', zone: 'career',       offset: [ 5.5, 2.8 ] },
    { id: 'csharp',     name: 'C# & .NET',        color: '#C084FC', zone: 'career',       offset: [ -4.8, -5.2 ] },
    { id: 'php',        name: 'PHP / MySQL',      color: '#9AA5FF', zone: 'social',       offset: [ 4.6, 3.6 ] },
    { id: 'docker',     name: 'Docker & Linux',   color: '#38BDF8', zone: 'circuit',      offset: [ 5.2, -4.2 ] },
    { id: 'iot',        name: 'C / IoT Hardware', color: '#FFB74D', zone: 'lab',          offset: [ -5.6, 4.2 ] },
    { id: 'tailwind',   name: 'Tailwind / Stylus',color: '#2DD4BF', zone: 'bowling',      offset: [ 4.2, 4.5 ] },
    { id: 'rapier',     name: 'Rapier3D Physics', color: '#FF7066', zone: 'altar',        offset: [ 4.6, -3.6 ] },
    { id: 'nodejs',     name: 'Node.js & Express',color: '#6CC24A', zone: 'achievements', offset: [ -4.6, 4.2 ] },
]

export class GameHUD
{
    constructor()
    {
        this.game = Game.getInstance()
        this.destroyed = false
        this._cleanup = []

        this.isHelpOpen = false
        this.isPauseOpen = false
        this.isTelemetryOpen = false
        this._lastTelemetryAt = 0
        this._telemetryStats = null
        this._lastSpeedKmh = -1
        this._lastNitroPct = -1
        this._lastDriftCombo = -1
        this._lastDriftScore = -1
        this._lastDriftAngle = null

        // Drift state
        this.driftSessionScore = 0
        this.driftTimer = 0
        this.driftIdleTimer = 0
        this.driftCombo = 1
        this.driftBestScore = this.loadBestDriftScore()

        // Unstuck tracker
        this._stuckTime = 0
        this._unstuckVisible = false

        // Collectibles
        this.collectedBadges = this.loadCollectedBadges()
        this.badgeGroup = new THREE.Group()
        this.badgeGroup.name = 'sanjayaTechBadges'
        this.badgeItems = []
        this.badgeGeometries = []
        this.badgeMaterials = []

        this.bindElements()
        this.initTelemetryDOM()
        this.setCollectibleBadges()
        this.bindEvents()
        this.syncDayNightUI()
        this.syncAudioLabel()
        this.syncBadgeCounterUI()
        this.maybeShowPortraitTip()

        this._tickHandler = () => this.update()
        this.game.ticker.events.on('tick', this._tickHandler, 13)
    }

    _listen(target, type, fn, options)
    {
        if(!target)
            return
        target.addEventListener(type, fn, options)
        this._cleanup.push(() => target.removeEventListener(type, fn, options))
    }

    loadCollectedBadges()
    {
        try
        {
            const raw = localStorage.getItem(BADGES_STORAGE_KEY)
            const parsed = raw ? JSON.parse(raw) : []
            return new Set(Array.isArray(parsed) ? parsed : [])
        }
        catch
        {
            return new Set()
        }
    }

    saveCollectedBadges()
    {
        try
        {
            localStorage.setItem(BADGES_STORAGE_KEY, JSON.stringify([ ...this.collectedBadges ]))
        }
        catch
        {
            // Ignore private storage restrictions
        }
    }

    loadBestDriftScore()
    {
        try
        {
            const val = Number(localStorage.getItem(BEST_DRIFT_STORAGE_KEY) || 0)
            return Number.isFinite(val) && val > 0 ? Math.round(val) : 0
        }
        catch
        {
            return 0
        }
    }

    saveBestDriftScore(score)
    {
        try
        {
            localStorage.setItem(BEST_DRIFT_STORAGE_KEY, String(Math.round(score)))
        }
        catch
        {
            // Ignore private storage restrictions
        }
    }

    bindElements()
    {
        const root = this.game.domElement || document
        this.hudRoot = root.querySelector('.js-game-hud')
        this.badgesCountEl = root.querySelector('.js-hud-badges-count')
        this.dayNightBtn = root.querySelector('.js-hud-daynight-btn')
        this.dayNightLabelEl = root.querySelector('.js-hud-daynight-label')
        this.helpBtn = root.querySelector('.js-hud-help-btn')
        this.pauseBtn = root.querySelector('.js-hud-pause-btn')

        this.speedEl = root.querySelector('.js-hud-speed')
        this.nitroFillEl = root.querySelector('.js-hud-nitro-fill')
        this.nitroValEl = root.querySelector('.js-hud-nitro-val')
        this.driftCardEl = root.querySelector('.js-hud-drift')
        this.driftComboEl = root.querySelector('.js-hud-drift-combo')
        this.driftScoreEl = root.querySelector('.js-hud-drift-score')
        this.driftAngleEl = root.querySelector('.js-hud-drift-angle')
        this.driftBestEl = root.querySelector('.js-hud-best-drift')

        this.unstuckPromptEl = root.querySelector('.js-hud-unstuck')
        this.unstuckBtn = root.querySelector('.js-hud-unstuck-btn')

        this.helpOverlayEl = root.querySelector('.js-hud-help')
        this.pauseOverlayEl = root.querySelector('.js-hud-pause')
        this.pauseDayNightLabelEl = root.querySelector('.js-hud-pause-daynight-label')
        this.pauseAudioLabelEl = root.querySelector('.js-hud-pause-audio-label')

        this.telemetryEl = root.querySelector('.js-hud-telemetry')
        this.telemetryBodyEl = root.querySelector('.js-hud-telemetry-body')

        this.orientationToastEl = root.querySelector('.js-hud-orientation-toast')
        this.orientationDismissBtn = root.querySelector('.js-hud-orientation-dismiss')

        if(this.driftBestEl)
            this.driftBestEl.textContent = String(this.driftBestScore)
    }

    initTelemetryDOM()
    {
        if(!this.telemetryBodyEl)
            return

        const fields = [
            [ 'fps', 'FPS' ],
            [ 'frameMs', 'Frame Time' ],
            [ 'drawCalls', 'Draw Calls' ],
            [ 'triangles', 'Triangles' ],
            [ 'geometries', 'Geometries' ],
            [ 'textures', 'Textures' ],
            [ 'heap', 'JS Heap' ],
            [ 'physicsMs', 'Physics Step' ],
            [ 'bodies', 'Physics Bodies' ],
            [ 'particles', 'Active Particles' ],
            [ 'quality', 'Quality / DPR' ],
            [ 'state', 'Game State' ],
            [ 'speed', 'Speed' ],
            [ 'steer', 'Steer' ],
            [ 'slip', 'Grip (F / R)' ],
            [ 'drift', 'Drift / Slip' ],
            [ 'nitro', 'Nitro' ],
            [ 'camera', 'Camera' ]
        ]

        const fragment = document.createDocumentFragment()
        const statsMap = {}
        for(const [ key, label ] of fields)
        {
            const row = document.createElement('div')
            const nameSpan = document.createElement('span')
            nameSpan.textContent = label
            const valStrong = document.createElement('strong')
            valStrong.textContent = '--'
            row.append(nameSpan, valStrong)
            fragment.appendChild(row)
            statsMap[key] = valStrong
        }

        this.telemetryBodyEl.replaceChildren(fragment)
        this._telemetryStats = statsMap
    }

    getTotalActiveParticles()
    {
        const w = this.game.world
        if(!w)
            return 0
        return (
            (w.visualVehicle?.getActiveParticleCount?.() || 0)
            + (w.leaves?.getActiveParticleCount?.() || 0)
            + (w.rain?.getActiveParticleCount?.() || 0)
            + (w.windLines?.getActiveParticleCount?.() || 0)
            + (w.confetti?.getActiveParticleCount?.() || 0)
        )
    }

    setCollectibleBadges()
    {
        const gemGeo = new THREE.OctahedronGeometry(0.42, 0)
        const ringGeo = new THREE.TorusGeometry(0.64, 0.04, 8, 28)
        const ringMat = new THREE.MeshBasicNodeMaterial({
            colorNode: color('#FFF9F0')
        })
        this.badgeGeometries.push(gemGeo, ringGeo)
        this.badgeMaterials.push(ringMat)

        for(let i = 0; i < TECH_BADGE_SPECS.length; i++)
        {
            const spec = TECH_BADGE_SPECS[i]
            if(this.collectedBadges.has(spec.id))
                continue

            const respawn = this.game.respawns?.getByName(spec.zone) || this.game.respawns?.getDefault()
            const baseX = respawn ? respawn.position.x : (i - 6) * 4
            const baseZ = respawn ? respawn.position.z : 12
            const x = baseX + spec.offset[0]
            const z = baseZ + spec.offset[1]
            const floorH = this.game.world?.floor?.getHeightAt?.(x, z)
            const y = Math.max(0.25, floorH ?? 0) + 1.35

            const group = new THREE.Group()
            group.name = `techBadge_${spec.id}`
            group.position.set(x, y, z)

            const gemMat = new THREE.MeshBasicNodeMaterial({
                colorNode: color(spec.color)
            })
            this.badgeMaterials.push(gemMat)

            const gem = new THREE.Mesh(gemGeo, gemMat)
            const ring = new THREE.Mesh(ringGeo, ringMat)
            ring.rotation.x = Math.PI * 0.35

            group.add(gem, ring)
            this.badgeGroup.add(group)

            this.badgeItems.push({
                id: spec.id,
                name: spec.name,
                color: spec.color,
                group,
                gem,
                ring,
                baseY: y,
                phase: i * 0.55,
                collected: false
            })
        }

        if(this.badgeItems.length > 0)
            this.game.scene.add(this.badgeGroup)
    }

    collectBadge(item)
    {
        if(!item || item.collected)
            return

        item.collected = true
        this.collectedBadges.add(item.id)
        this.saveCollectedBadges()

        item.group.visible = false
        item.group.removeFromParent()

        this.syncBadgeCounterUI()

        try
        {
            this.game.achievements?.sounds?.achieve?.play?.()
        }
        catch
        {
            // Ignore audio playback errors
        }

        if(this.game.world?.confetti && this.game.player?.position)
        {
            this.game.world.confetti.pop(this.game.player.position.clone().add(new THREE.Vector3(0, 1.2, 0)))
        }

        const total = TECH_BADGE_SPECS.length
        const count = this.collectedBadges.size
        if(this.game.notifications?.show)
        {
            const html = /* html */`
                <div class="top">
                    <div class="title">Tech Badge Collected</div>
                    <div class="progress">
                        <span class="current">${count}</span> / <span>${total}</span>
                    </div>
                </div>
                <div class="bottom">
                    <div class="description">${item.name} unlocked</div>
                </div>
            `
            this.game.notifications.show(html, 'achievement', 3.4, null, `tech-badge-${item.id}`)
        }
    }

    syncBadgeCounterUI()
    {
        if(this.badgesCountEl)
            this.badgesCountEl.textContent = `${this.collectedBadges.size} / ${TECH_BADGE_SPECS.length}`
    }

    syncDayNightUI(forcedMode = null)
    {
        const isNight = forcedMode ? forcedMode === 'night' : Boolean(this.game.dayCycles?.isNight?.())
        const nextLabel = isNight ? 'Night' : 'Day'
        if(this.dayNightLabelEl)
            this.dayNightLabelEl.textContent = nextLabel
        if(this.dayNightBtn)
            this.dayNightBtn.setAttribute('aria-pressed', String(isNight))
        if(this.pauseDayNightLabelEl)
            this.pauseDayNightLabelEl.textContent = isNight ? 'Switch to Daylight' : 'Switch to Night Mode'
    }

    syncAudioLabel()
    {
        if(this.pauseAudioLabelEl)
        {
            const muted = Boolean(this.game.audio?.mute?.active)
            this.pauseAudioLabelEl.textContent = muted ? 'Sound: Muted (Click to Unmute)' : 'Sound: On (Click to Mute)'
        }
    }

    setHelpOpen(isOpen)
    {
        const next = Boolean(isOpen)
        if(this.isHelpOpen === next)
            return
        this.isHelpOpen = next
        if(next)
        {
            this.isPauseOpen = false
            this.pauseOverlayEl?.classList.remove('is-visible')
            this.pauseOverlayEl?.setAttribute('aria-hidden', 'true')
        }
        this.helpOverlayEl?.classList.toggle('is-visible', next)
        this.helpOverlayEl?.setAttribute('aria-hidden', String(!next))
        this.helpBtn?.setAttribute('aria-expanded', String(next))
        this.game.syncState?.()
    }

    toggleHelp()
    {
        this.setHelpOpen(!this.isHelpOpen)
    }

    setPauseOpen(isOpen)
    {
        const next = Boolean(isOpen)
        if(this.isPauseOpen === next)
            return
        this.isPauseOpen = next
        if(next)
        {
            this.isHelpOpen = false
            this.helpOverlayEl?.classList.remove('is-visible')
            this.helpOverlayEl?.setAttribute('aria-hidden', 'true')
            this.game.inputs?.releaseAll?.()
            this.syncDayNightUI()
            this.syncAudioLabel()
        }
        this.pauseOverlayEl?.classList.toggle('is-visible', next)
        this.pauseOverlayEl?.setAttribute('aria-hidden', String(!next))
        this.pauseBtn?.setAttribute('aria-expanded', String(next))
        this.game.syncState?.()
    }

    togglePause()
    {
        this.setPauseOpen(!this.isPauseOpen)
    }

    toggleTelemetry()
    {
        this.isTelemetryOpen = !this.isTelemetryOpen
        this._lastTelemetryAt = 0
        this.telemetryEl?.classList.toggle('is-visible', this.isTelemetryOpen)
        this.telemetryEl?.setAttribute('aria-hidden', String(!this.isTelemetryOpen))
    }

    maybeShowPortraitTip()
    {
        if(!this.orientationToastEl)
            return
        try
        {
            if(sessionStorage.getItem(LANDSCAPE_TIP_STORAGE_KEY) === '1')
                return
        }
        catch
        {
            // Ignore session storage error
        }

        const isCoarse = Boolean(typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches)
        const isPortrait = window.innerHeight > window.innerWidth
        if(isCoarse && isPortrait && !this.game.portfolioUI?.isReaderMode)
        {
            this.orientationToastEl.classList.add('is-visible')
        }
    }

    bindEvents()
    {
        this._listen(this.dayNightBtn, 'click', () =>
        {
            this.game.dayCycles?.setTimeOfDay('toggle', 1.5)
            this.syncDayNightUI()
        })

        this._listen(this.helpBtn, 'click', () => this.toggleHelp())
        this._listen(this.pauseBtn, 'click', () => this.togglePause())

        this._listen(this.unstuckBtn, 'click', () =>
        {
            this.game.player?.respawn?.()
            this._stuckTime = 0
            this._unstuckVisible = false
            this.unstuckPromptEl?.classList.remove('is-visible')
        })

        // Help close buttons & backdrop click
        if(this.helpOverlayEl)
        {
            this._listen(this.helpOverlayEl, 'click', (event) =>
            {
                if(event.target === this.helpOverlayEl || event.target.closest('.js-hud-help-close'))
                    this.setHelpOpen(false)
            })
        }

        // Pause actions & backdrop click
        if(this.pauseOverlayEl)
        {
            this._listen(this.pauseOverlayEl, 'click', (event) =>
            {
                if(event.target === this.pauseOverlayEl)
                {
                    this.setPauseOpen(false)
                    return
                }
                const actionBtn = event.target.closest('[data-pause-action]')
                if(!actionBtn)
                    return
                const action = actionBtn.dataset.pauseAction
                if(action === 'resume')
                {
                    this.setPauseOpen(false)
                }
                else if(action === 'respawn')
                {
                    this.setPauseOpen(false)
                    this.game.player?.respawn?.()
                }
                else if(action === 'daynight')
                {
                    this.game.dayCycles?.setTimeOfDay('toggle', 1.5)
                    this.syncDayNightUI()
                }
                else if(action === 'controls')
                {
                    this.setPauseOpen(false)
                    this.setHelpOpen(true)
                }
                else if(action === 'audio')
                {
                    this.game.audio?.mute?.toggle?.()
                    this.syncAudioLabel()
                }
                else if(action === 'menu')
                {
                    this.setPauseOpen(false)
                    this.game.menu?.open?.('home')
                }
                else if(action === 'classic')
                {
                    this.setPauseOpen(false)
                    this.game.portfolioUI?.toggleReaderMode?.(true)
                }
            })
        }

        this._listen(this.orientationDismissBtn, 'click', () =>
        {
            this.orientationToastEl?.classList.remove('is-visible')
            try
            {
                sessionStorage.setItem(LANDSCAPE_TIP_STORAGE_KEY, '1')
            }
            catch
            {
                // Ignore
            }
        })

        this._listen(window, 'resize', () =>
        {
            if(this.orientationToastEl?.classList.contains('is-visible') && window.innerWidth > window.innerHeight)
                this.orientationToastEl.classList.remove('is-visible')
        })

        // Keyboard shortcuts: H -> Help overlay, F3 -> Telemetry
        this._listen(document, 'keydown', (event) =>
        {
            const target = event.target
            if(target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable))
                return
            if(this.game.portfolioUI?.isReaderMode || this.game.portfolioUI?.isCommandPaletteOpen)
                return
            if(document.documentElement.classList.contains('is-webgl-fallback'))
                return

            if(event.code === 'KeyH' && !event.ctrlKey && !event.metaKey && !event.altKey)
            {
                event.preventDefault()
                this.toggleHelp()
            }
            else if(event.code === 'F3')
            {
                event.preventDefault()
                this.toggleTelemetry()
            }
        })

        // DayCycles & Audio listeners
        this._nightListener = () => this.syncDayNightUI()
        this._timeOfDayListener = (mode) => this.syncDayNightUI(mode)
        this._muteListener = () => this.syncAudioLabel()
        this.game.dayCycles?.events?.on('night', this._nightListener)
        this.game.dayCycles?.events?.on('timeOfDayChange', this._timeOfDayListener)
        this.game.audio?.events?.on('muteChange', this._muteListener)

        // Crash cancels active unsaved drift streak
        this._impactListener = (force) =>
        {
            if(force > 22 && this.driftSessionScore > 0)
            {
                this.driftSessionScore = 0
                this.driftTimer = 0
                this.driftCombo = 1
            }
        }
        this.game.physicalVehicle?.events?.on('impact', this._impactListener)
    }

    updateCollectibles(elapsed, dt)
    {
        const carPos = this.game.player?.position
        for(const item of this.badgeItems)
        {
            if(item.collected)
                continue

            item.gem.rotation.y += 1.6 * dt
            item.ring.rotation.z -= 1.2 * dt
            item.group.position.y = item.baseY + Math.sin(elapsed * 2.4 + item.phase) * 0.16

            if(carPos)
            {
                const dx = carPos.x - item.group.position.x
                const dy = (carPos.y + 0.6) - item.group.position.y
                const dz = carPos.z - item.group.position.z
                if(dx * dx + dy * dy + dz * dz < 9.0)
                    this.collectBadge(item)
            }
        }
    }

    updateDrivingHUD(dt)
    {
        const pv = this.game.physicalVehicle
        if(!pv)
            return

        const speedKmh = Math.round((pv.xzSpeed || 0) * 3.6)
        const nitroPct = Math.max(0, Math.min(100, Math.round(pv.nitro ?? 100)))

        if(this.speedEl && speedKmh !== this._lastSpeedKmh)
        {
            this._lastSpeedKmh = speedKmh
            this.speedEl.textContent = String(speedKmh)
        }
        if(nitroPct !== this._lastNitroPct)
        {
            this._lastNitroPct = nitroPct
            if(this.nitroFillEl)
                this.nitroFillEl.style.transform = `scaleX(${nitroPct / 100})`
            if(this.nitroValEl)
                this.nitroValEl.textContent = `${nitroPct}%`
        }

        // Drift score accumulation & banking
        const activelyDrifting = Boolean(pv.isDrifting && speedKmh >= 14)
        if(activelyDrifting)
        {
            this.driftTimer += dt
            this.driftIdleTimer = 0
            const metrics = computeDriftMetrics({
                isDrifting: true,
                sideSpeed: pv.sideSpeed || 0,
                forwardSpeed: pv.forwardSpeed || 0,
                driftIntensity: pv.driftIntensity || 0,
                xzSpeed: pv.xzSpeed || 0,
                forward: pv.forward,
                velocityDir: pv.direction,
                driftDuration: this.driftTimer
            })
            this.driftCombo = metrics.combo
            this.driftSessionScore += Math.round(metrics.driftScoreRate * dt)

            if(this.driftCardEl)
                this.driftCardEl.classList.add('is-active')
            if(this.driftComboEl && this.driftCombo !== this._lastDriftCombo)
            {
                this._lastDriftCombo = this.driftCombo
                this.driftComboEl.textContent = `DRIFT x${this.driftCombo}`
            }
            if(this.driftScoreEl && this.driftSessionScore !== this._lastDriftScore)
            {
                this._lastDriftScore = this.driftSessionScore
                this.driftScoreEl.textContent = `+${this.driftSessionScore}`
            }
            const angleRounded = Math.round(Math.abs(metrics.driftAngleDeg))
            if(this.driftAngleEl && angleRounded !== this._lastDriftAngle)
            {
                this._lastDriftAngle = angleRounded
                this.driftAngleEl.textContent = `${angleRounded} deg`
            }
        }
        else
        {
            if(this.driftSessionScore > 0)
            {
                this.driftIdleTimer += dt
                if(this.driftIdleTimer >= 0.7)
                {
                    if(this.driftSessionScore > this.driftBestScore)
                    {
                        this.driftBestScore = Math.round(this.driftSessionScore)
                        this.saveBestDriftScore(this.driftBestScore)
                        if(this.driftBestEl)
                            this.driftBestEl.textContent = String(this.driftBestScore)
                    }
                    this.driftSessionScore = 0
                    this.driftTimer = 0
                    this.driftIdleTimer = 0
                    this.driftCombo = 1
                    this.driftCardEl?.classList.remove('is-active')
                }
            }
            else
            {
                this.driftCardEl?.classList.remove('is-active')
            }
        }

        // Unstuck prompt banner
        const isStuckOrFlipped = Boolean(pv.stuck?.active || pv.upsideDown?.active)
        if(isStuckOrFlipped)
        {
            this._stuckTime += dt
            if(this._stuckTime >= 1.5 && !this._unstuckVisible)
            {
                this._unstuckVisible = true
                this.unstuckPromptEl?.classList.add('is-visible')
            }
        }
        else
        {
            this._stuckTime = 0
            if(this._unstuckVisible)
            {
                this._unstuckVisible = false
                this.unstuckPromptEl?.classList.remove('is-visible')
            }
        }

        // F3 Telemetry Overlay (throttled ~10 Hz, zero per-frame innerHTML allocations)
        if(this.isTelemetryOpen && this._telemetryStats)
        {
            const nowMs = performance.now()
            if(nowMs - this._lastTelemetryAt >= 100)
            {
                this._lastTelemetryAt = nowMs
                const s = this._telemetryStats
                const avgDelta = Math.max(0.001, this.game.ticker.deltaAverage || 0.016)
                const fps = Math.round(1 / avgDelta)
                const frameMs = (avgDelta * 1000).toFixed(1)
                const info = this.game.rendering?.renderer?.info
                const phys = this.game.physics
                const memMB = performance?.memory?.usedJSHeapSize
                    ? `${(performance.memory.usedJSHeapSize / (1024 * 1024)).toFixed(1)} MB`
                    : 'N/A'
                const modeLabel = this.game.view?.mode === View.MODE_FIRST_PERSON ? 'FIRST PERSON' : 'CHASE'
                const tier = this.game.quality?.tierName || 'High'
                const dpr = (this.game.viewport?.pixelRatio || 1).toFixed(2)

                s.fps.textContent = String(fps)
                s.frameMs.textContent = `${frameMs} ms`
                s.drawCalls.textContent = String(info?.render?.drawCalls ?? '--')
                s.triangles.textContent = info?.render?.triangles != null ? info.render.triangles.toLocaleString() : '--'
                s.geometries.textContent = String(info?.memory?.geometries ?? '--')
                s.textures.textContent = String(info?.memory?.textures ?? '--')
                s.heap.textContent = memMB
                s.physicsMs.textContent = phys ? `${(phys.lastStepMs || 0).toFixed(2)} ms` : '--'
                s.bodies.textContent = phys ? `${phys.activeBodyCount || 0} / ${phys.totalBodyCount || 0}` : '--'
                s.particles.textContent = String(this.getTotalActiveParticles())
                s.quality.textContent = `${tier} (${dpr}x)`
                s.state.textContent = String(this.game.state || 'Playing')
                s.speed.textContent = `${speedKmh} km/h (${(pv.xzSpeed || 0).toFixed(1)} m/s)`
                s.steer.textContent = `${(pv.currentSteer || 0).toFixed(2)} rad`
                s.slip.textContent = `${(pv.frontSlipFactor ?? 1).toFixed(2)} / ${(pv.driftSlipFactor ?? 1).toFixed(2)}`
                s.drift.textContent = `${Math.round(pv.driftAngleDeg || 0)} deg (${pv.isDrifting ? `x${this.driftCombo}` : 'idle'})`
                s.nitro.textContent = `${nitroPct}%`
                s.camera.textContent = modeLabel
            }
        }
    }

    update()
    {
        if(this.destroyed)
            return
        const dt = Math.min(this.game.ticker?.delta || 0.016, 0.05)
        const elapsed = this.game.ticker?.elapsed || 0

        this.updateCollectibles(elapsed, dt)
        this.updateDrivingHUD(dt)
    }

    destroy()
    {
        if(this.destroyed)
            return
        this.destroyed = true

        for(const off of this._cleanup)
            off()
        this._cleanup = []

        if(this._tickHandler)
        {
            this.game.ticker?.events?.off('tick', this._tickHandler)
            this._tickHandler = null
        }
        if(this._nightListener)
            this.game.dayCycles?.events?.off('night', this._nightListener)
        if(this._timeOfDayListener)
            this.game.dayCycles?.events?.off('timeOfDayChange', this._timeOfDayListener)
        if(this._muteListener)
            this.game.audio?.events?.off('muteChange', this._muteListener)
        if(this._impactListener)
            this.game.physicalVehicle?.events?.off('impact', this._impactListener)

        this.badgeGroup.removeFromParent()
        for(const geo of this.badgeGeometries)
            geo?.dispose?.()
        for(const mat of this.badgeMaterials)
            mat?.dispose?.()
        this.badgeGeometries = []
        this.badgeMaterials = []
        this.badgeItems = []

        this.setHelpOpen(false)
        this.setPauseOpen(false)
    }
}
