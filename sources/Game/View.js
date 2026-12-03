import * as THREE from 'three/webgpu'
import { Game } from './Game.js'
import { Events } from './Events.js'
import { clamp, lerp, remap, smoothstep } from './utilities/maths.js'
import { dampExp, computeChaseCameraPose, computeCameraFov } from './utilities/vehicleDynamics.js'
import { mix, uniform, vec4, Fn, positionGeometry, attribute } from 'three/tsl'
import gsap from 'gsap'
import { alea } from 'seedrandom'

const rng = new alea('speedLines')

export class View
{
    static MODE_DEFAULT = 1
    static MODE_FIRST_PERSON = 2

    static MODES = [
        { id: View.MODE_DEFAULT, key: 'chase', label: 'CHASE' },
        { id: View.MODE_FIRST_PERSON, key: 'firstPerson', label: 'FIRST PERSON' },
    ]

    constructor(idealRatio = 1920 / 1080)
    {
        this.game = Game.getInstance()
        this.events = new Events()

        this.mode = View.MODE_DEFAULT
        this.fogScale = 1
        this.position = new THREE.Vector3()
        this.delta = new THREE.Vector3()
        this.idealRatio = idealRatio
        this.ratioOverflow = Math.max(1, this.idealRatio / this.game.viewport.ratio) - 1

        // Reusable scratch objects (zero per-frame allocations)
        this._v0 = new THREE.Vector3()
        this._v1 = new THREE.Vector3()
        this._v2 = new THREE.Vector3()
        this._v3 = new THREE.Vector3()
        this._v4 = new THREE.Vector3()
        this._q0 = new THREE.Quaternion()
        this._q1 = new THREE.Quaternion()
        this._m0 = new THREE.Matrix4()
        this._ray = null

        this._targetPos = new THREE.Vector3()
        this._targetQuat = new THREE.Quaternion()
        this._targetFov = 25
        this._chaseLookTarget = new THREE.Vector3()
        this._worldUp = new THREE.Vector3(0, 1, 0)
        this.chase = {
            azimuth: Math.PI * 0.25,
            initialized: false
        }
        this.shake = {
            strength: 0
        }
        this._domListeners = []

        if(this.game.debug.active)
        {
            this.debugPanel = this.game.debug.panel.addFolder({
                title: '🎥 View',
                expanded: false,
            })

            this.debugPanel.addBinding(
                this,
                'mode',
                {
                    options:
                    {
                        chase: View.MODE_DEFAULT,
                        firstPerson: View.MODE_FIRST_PERSON,
                    }
                }
            ).on('change', () =>
            {
                this.setMode(this.mode)
            })
        }

        this.setFocusPoint()
        this.setZoom()
        this.setSpherical()
        this.setRoll()
        this.setCameras()
        this.setOptimalArea()
        this.setFirstPerson()
        this.setTransition()
        this.setCinematic()
        this.setSpeedLines()
        this.setCameraSelector()
        this.setMode(View.MODE_DEFAULT, { immediate: true })

        this.game.ticker.events.on('tick', () =>
        {
            this.update()
        }, 7)

        this.update()

        this.game.viewport.events.on('change', () =>
        {
            this.resize()
        })

        this.game.viewport.events.on('throttleChange', () =>
        {
            this.throttleResize()
        }, 1)

        // Camera cycling (C key & Gamepad R3)
        this.game.inputs.addActions([
            { name: 'cameraCycle', categories: [ 'intro', 'wandering', 'racing' ], keys: [ 'Keyboard.KeyC', 'Gamepad.r3' ] }
        ])

        this.game.inputs.events.on('cameraCycle', (action) =>
        {
            if(action.active)
            {
                this.cycleMode()
            }
        })
    }

    getModeMeta(mode = this.mode)
    {
        return View.MODES.find(item => item.id === mode) || View.MODES[0]
    }

    cycleMode(step = 1)
    {
        const currentIndex = View.MODES.findIndex(item => item.id === this.mode)
        const baseIndex = currentIndex === -1 ? 0 : currentIndex
        const nextIndex = (baseIndex + step + View.MODES.length) % View.MODES.length
        this.setMode(View.MODES[nextIndex].id)
    }

    setMode(mode, { immediate = false } = {})
    {
        const nextMeta = View.MODES.find(item => item.id === mode)
        if(!nextMeta)
            return

        if(this.transition && this.mode !== mode)
        {
            this.transition.fromPosition.copy(this.camera.position)
            this.transition.fromQuaternion.copy(this.camera.quaternion)
            this.transition.fromFov = this.camera.fov
        }

        this.mode = nextMeta.id
        document.documentElement.dataset.cameraMode = nextMeta.key

        this.game.world?.visualVehicle?.setFirstPersonVisibility?.(this.mode === View.MODE_FIRST_PERSON)

        this.focusPoint.isTracking = true
        this.focusPoint.smoothedPosition.copy(this.focusPoint.position)

        if(this.mode === View.MODE_DEFAULT)
        {
            const pv = this.game.physicalVehicle
            if(pv && Math.hypot(pv.forward.x, pv.forward.z) > 0.001)
            {
                this.chase.azimuth = Math.atan2(-pv.forward.x, -pv.forward.z)
                this.chase.initialized = true
            }
        }

        // Smooth GSAP transition between camera modes
        if(this.transition)
        {
            const skipAnimation = immediate || this.game.quality?.reducedMotion
            if(this.transition.tween)
                this.transition.tween.kill()

            if(skipAnimation)
            {
                this.transition.weight = 0
                this.transition.active = false
            }
            else
            {
                this.transition.weight = 1
                this.transition.active = true
                this.transition.tween = gsap.to(this.transition, {
                    weight: 0,
                    duration: 0.62,
                    ease: 'power3.out',
                    overwrite: true,
                    onComplete: () =>
                    {
                        this.transition.active = false
                    }
                })
            }
        }

        // Keep road & distant scenery razor sharp in non-chase modes
        if(this.game.rendering?.cheapDOFPass?.strength && !this.cinematic?.active)
        {
            const targetDOF = this.mode === View.MODE_DEFAULT ? 1.5 : 0
            gsap.to(this.game.rendering.cheapDOFPass.strength, {
                value: targetDOF,
                duration: immediate ? 0 : 0.45,
                ease: 'power2.out',
                overwrite: true
            })
        }

        this.updateCameraSelectorUI()
        this.events.trigger('modeChange', [ this.mode, nextMeta ])
    }

    setTransition()
    {
        this.transition = {
            active: false,
            weight: 0,
            tween: null,
            fromPosition: this.camera.position.clone(),
            fromQuaternion: this.camera.quaternion.clone(),
            fromFov: this.camera.fov
        }
    }

    setFirstPerson()
    {
        this.firstPerson = {
            fovBase: 60,
            fovBoostAdd: 8,
            steerYaw: 0,
            steerRoll: 0,
            pitchOffset: 0,
            reverseBlend: 0,
            heightOffset: 0,
            smoothedY: 1.5,
            smoothedPos: new THREE.Vector3(),
            smoothedForward: new THREE.Vector3(1, 0, 0),
            initialized: false
        }
    }

    setCameraSelector()
    {
        this.selectorContainer = document.querySelector('.js-camera-selector')
        this.mobileCycleBtn = document.querySelector('.js-camera-mobile-btn')

        const trackDomListener = (element, type, fn, options) =>
        {
            if(!element)
                return
            element.addEventListener(type, fn, options)
            this._domListeners.push({ element, type, fn, options })
        }

        const guardHudPointer = (element) =>
        {
            if(!element)
                return
            for(const evt of [ 'pointerdown', 'mousedown', 'touchstart' ])
            {
                trackDomListener(element, evt, (event) =>
                {
                    event.stopPropagation()
                }, { passive: true })
            }
        }

        if(this.selectorContainer)
        {
            guardHudPointer(this.selectorContainer)
            for(const button of this.selectorContainer.querySelectorAll('.js-camera-mode-btn'))
            {
                trackDomListener(button, 'click', (event) =>
                {
                    event.preventDefault()
                    event.stopPropagation()
                    const key = button.dataset.cameraMode
                    const match = View.MODES.find(item => item.key === key)
                    if(match)
                        this.setMode(match.id)
                })
            }
        }

        if(this.mobileCycleBtn)
        {
            guardHudPointer(this.mobileCycleBtn)
            trackDomListener(this.mobileCycleBtn, 'click', (event) =>
            {
                event.preventDefault()
                event.stopPropagation()
                this.cycleMode()
            })
        }

        this.updateCameraSelectorUI()
    }

    destroy()
    {
        if(this.transition?.tween)
        {
            this.transition.tween.kill()
            this.transition.tween = null
        }
        for(const entry of this._domListeners)
        {
            entry.element?.removeEventListener(entry.type, entry.fn, entry.options)
        }
        this._domListeners = []
        this.focusPoint?.helper?.removeFromParent?.()
        this.speedLines?.mesh?.removeFromParent?.()
    }

    updateCameraSelectorUI()
    {
        const meta = this.getModeMeta()

        if(this.selectorContainer)
        {
            for(const button of this.selectorContainer.querySelectorAll('.js-camera-mode-btn'))
            {
                const isActive = button.dataset.cameraMode === meta.key
                button.classList.toggle('is-active', isActive)
                button.setAttribute('aria-pressed', String(isActive))
            }
        }

        if(this.mobileCycleBtn)
        {
            const labelEl = this.mobileCycleBtn.querySelector('.js-camera-mobile-label')
            if(labelEl)
                labelEl.textContent = meta.label
            this.mobileCycleBtn.setAttribute('aria-label', `Camera: ${meta.label}. Tap to switch camera view`)
        }
    }

    getGroundHeightAt(x, z)
    {
        const floor = this.game.world?.floor
        const terrainY = floor?.getHeightAt ? floor.getHeightAt(x, z) : 0
        const waterY = this.game.water?.surfaceElevation ?? -2.5
        return Math.max(terrainY, waterY)
    }

    resolveTerrainAndStaticCollision(origin, targetPos, minClearance = 0.75)
    {
        // Keep camera cleanly above terrain heightfield and water
        const groundY = this.getGroundHeightAt(targetPos.x, targetPos.z)
        if(targetPos.y < groundY + minClearance)
            targetPos.y = groundY + minClearance

        // Optional Rapier static-geometry line-of-sight guard
        const physicsWorld = this.game.physics?.world
        const RAPIER = this.game.RAPIER
        if(!physicsWorld || !RAPIER)
            return

        if(!this._ray)
            this._ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 })

        this._v3.subVectors(targetPos, origin)
        const distance = this._v3.length()
        if(distance < 0.5)
            return

        this._v3.divideScalar(distance)
        this._ray.origin.x = origin.x
        this._ray.origin.y = origin.y + 0.35
        this._ray.origin.z = origin.z
        this._ray.dir.x = this._v3.x
        this._ray.dir.y = this._v3.y
        this._ray.dir.z = this._v3.z

        // Query static colliders only (ignores vehicle and movable props)
        const excludeBody = this.game.physicalVehicle?.chassis?.physical?.body
        const hit = physicsWorld.castRay(
            this._ray,
            distance - 0.25,
            true,
            RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC,
            undefined,
            undefined,
            excludeBody
        )

        if(hit && hit.timeOfImpact > 0.6 && hit.timeOfImpact < distance - 0.35)
        {
            // Gently pull forward or elevate slightly depending on vertical offset
            if(this.mode === View.MODE_DEFAULT)
            {
                const hitPointY = this._ray.origin.y + this._ray.dir.y * hit.timeOfImpact
                targetPos.y = Math.max(targetPos.y, hitPointY + 1.4)
            }
            else
            {
                const safeDist = Math.max(0.55, hit.timeOfImpact - 0.35)
                targetPos.copy(origin).addScaledVector(this._v3, safeDist)
                targetPos.y = Math.max(targetPos.y, groundY + minClearance)
            }
        }
    }

    setFocusPoint()
    {
        const defaultRespawn = this.game.respawns.getDefault()

        this.focusPoint = {}
        this.focusPoint.trackedPosition = new THREE.Vector3(defaultRespawn.position.x, 0, defaultRespawn.position.z)
        this.focusPoint.isTracking = true
        this.focusPoint.position = this.focusPoint.trackedPosition.clone()
        this.focusPoint.smoothedPosition = this.focusPoint.trackedPosition.clone()
        this.focusPoint.isEased = true
        this.focusPoint.easing = 1
        this.focusPoint.magnet = {}
        this.focusPoint.magnet.active = true
        this.focusPoint.magnet.multiplier = 0.25

        const focusActionsNames = [
            'forward',
            'right',
            'backward',
            'left',
            'boost',
            'brake',
            'respawn',
            'suspensions',
            'suspensionsFront',
            'suspensionsBack',
            'suspensionsRight',
            'suspensionsLeft',
            'suspensionsFrontLeft',
            'suspensionsFrontRight',
            'suspensionsBackRight',
            'suspensionsBackLeft',
            'interact',
            'whisper'
        ]
        this.game.inputs.events.on('actionStart', (action) =>
        {
            if(focusActionsNames.indexOf(action.name) !== -1)
                this.focusPoint.isTracking = true
        })

        this.focusPoint.helper = new THREE.Mesh(
            new THREE.SphereGeometry(0.5, 32, 32),
            new THREE.MeshBasicNodeMaterial({ color: new THREE.Color('orange').multiplyScalar(4), wireframe: false })
        )
        this.focusPoint.helper.visible = false
        this.focusPoint.helper.userData.preventPreRender = true
        this.game.scene.add(this.focusPoint.helper)

        if(this.game.debug.active)
        {
            const zoomDebugPanel = this.debugPanel.addFolder({
                title: 'Magnet',
                expanded: true,
            })
            zoomDebugPanel.addBinding(this.focusPoint.magnet, 'multiplier', { min: 0, max: 1, step: 0.0001 })
        }
    }

    setOptimalArea()
    {
        this.optimalArea = {}
        this.optimalArea.needsUpdate = true
        this.optimalArea.position = new THREE.Vector3()
        this.optimalArea.basePosition = new THREE.Vector3()
        this.optimalArea.nearPosition = new THREE.Vector3()
        this.optimalArea.farPosition = new THREE.Vector3()
        this.optimalArea.nearDistance = null
        this.optimalArea.farDistance = null
        this.optimalArea.radius = 0
        this.optimalArea.raycaster = new THREE.Raycaster()
        this.optimalArea.quad2 = [
            { base: new THREE.Vector2(), offseted: new THREE.Vector2(), helper: null },
            { base: new THREE.Vector2(), offseted: new THREE.Vector2(), helper: null },
            { base: new THREE.Vector2(), offseted: new THREE.Vector2(), helper: null },
            { base: new THREE.Vector2(), offseted: new THREE.Vector2(), helper: null },
        ]

        this.optimalArea.floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)

        this.optimalArea.update = () =>
        {
            const savedPosition = this.defaultCamera.position.clone()
            const savedQuaternion = this.defaultCamera.quaternion.clone()

            let radiusMax = (this.spherical.radius.edges.max + this.ratioOverflow * this.spherical.radius.nonIdealRatioOffset)

            if(this.game.quality.level === 0)
                radiusMax *= 1 - this.zoom.speedAmplitude

            const offset = new THREE.Vector3()
            offset.setFromSphericalCoords(radiusMax, this.spherical.phi, this.spherical.theta)

            this.defaultCamera.position.set(0, 0, 0).add(offset)
            this.defaultCamera.lookAt(new THREE.Vector3())
            this.defaultCamera.updateProjectionMatrix()
            this.defaultCamera.updateWorldMatrix()

            // First near/far diagonal
            this.optimalArea.raycaster.setFromCamera(new THREE.Vector2(1, -1), this.defaultCamera)
            this.optimalArea.raycaster.ray.intersectPlane(this.optimalArea.floorPlane, this.optimalArea.nearPosition)
            this.optimalArea.quad2[0].base.x = this.optimalArea.nearPosition.x
            this.optimalArea.quad2[0].base.y = this.optimalArea.nearPosition.z

            this.optimalArea.raycaster.setFromCamera(new THREE.Vector2(-1, 1), this.defaultCamera)
            this.optimalArea.raycaster.ray.intersectPlane(this.optimalArea.floorPlane, this.optimalArea.farPosition)
            this.optimalArea.quad2[2].base.x = this.optimalArea.farPosition.x
            this.optimalArea.quad2[2].base.y = this.optimalArea.farPosition.z

            const centerA = this.optimalArea.nearPosition.clone().lerp(this.optimalArea.farPosition, 0.5)

            // Second near/far diagonal
            this.optimalArea.raycaster.setFromCamera(new THREE.Vector2(-1, -1), this.defaultCamera)
            this.optimalArea.raycaster.ray.intersectPlane(this.optimalArea.floorPlane, this.optimalArea.nearPosition)
            this.optimalArea.quad2[3].base.x = this.optimalArea.nearPosition.x
            this.optimalArea.quad2[3].base.y = this.optimalArea.nearPosition.z

            this.optimalArea.raycaster.setFromCamera(new THREE.Vector2(1, 1), this.defaultCamera)
            this.optimalArea.raycaster.ray.intersectPlane(this.optimalArea.floorPlane, this.optimalArea.farPosition)
            this.optimalArea.quad2[1].base.x = this.optimalArea.farPosition.x
            this.optimalArea.quad2[1].base.y = this.optimalArea.farPosition.z

            const centerB = this.optimalArea.nearPosition.clone().lerp(this.optimalArea.farPosition, 0.5)

            // Center between the two diagonal centers
            this.optimalArea.basePosition = centerA.clone().lerp(centerB, 0.5)

            // Radius
            this.optimalArea.radius = this.optimalArea.basePosition.distanceTo(this.optimalArea.farPosition)

            // Distances
            this.optimalArea.raycaster.setFromCamera(new THREE.Vector2(0, -1), this.defaultCamera)
            this.optimalArea.raycaster.ray.intersectPlane(this.optimalArea.floorPlane, this.optimalArea.nearPosition)

            this.optimalArea.raycaster.setFromCamera(new THREE.Vector2(0, 1), this.defaultCamera)
            this.optimalArea.raycaster.ray.intersectPlane(this.optimalArea.floorPlane, this.optimalArea.farPosition)

            this.optimalArea.nearDistance = this.defaultCamera.position.distanceTo(this.optimalArea.nearPosition)
            this.optimalArea.farDistance = this.defaultCamera.position.distanceTo(this.optimalArea.farPosition)

            // Restore state
            this.defaultCamera.position.copy(savedPosition)
            this.defaultCamera.quaternion.copy(savedQuaternion)

            this.optimalArea.needsUpdate = false
        }
    }

    setZoom()
    {
        this.zoom = {}
        this.zoom.baseRatio = 0.6
        this.zoom.ratio = this.zoom.baseRatio
        this.zoom.smoothedRatio = this.zoom.baseRatio
        this.zoom.speedAmplitude = -0.4
        this.zoom.speedEdge = { min: 5, max: 40 }
        this.zoom.sensitivity = 0.05
        this.zoom.toggle = 0
        this.zoom.toggleLast = -1

        this.game.inputs.addActions([
            { name: 'zoom', categories: [ 'wandering', 'racing' ], keys: [ 'Wheel.roll' ] },
        ])

        this.game.inputs.events.on('zoom', (action) =>
        {
            this.zoom.baseRatio -= action.value * this.zoom.sensitivity
            this.zoom.baseRatio = clamp(this.zoom.baseRatio, 0, 1)
        })

        if(this.game.debug.active)
        {
            const zoomDebugPanel = this.debugPanel.addFolder({
                title: 'Zoom',
                expanded: false,
            })
            zoomDebugPanel.addBinding(this.zoom, 'speedAmplitude', { min: 0, max: 1, step: 0.001 })
            zoomDebugPanel.addBinding(this.zoom, 'speedEdge', { min: 0, max: 100, step: 0.001 })
            zoomDebugPanel.addBinding(this.zoom, 'sensitivity', { min: 0, max: 0.5, step: 0.0001 })
        }
    }

    setSpherical()
    {
        this.spherical = {}
        this.spherical.phi = Math.PI * (this.game.quality.level === 0 ? 0.31 : 0.27)
        this.spherical.theta = Math.PI * 0.25

        this.spherical.radius = {}
        this.spherical.radius.edges = { min: 15, max: 30 }
        this.spherical.radius.current = lerp(this.spherical.radius.edges.min, this.spherical.radius.edges.max, 1 - this.zoom.smoothedRatio)
        this.spherical.radius.nonIdealRatioOffset = 9

        this.spherical.offset = new THREE.Vector3()
        this.spherical.offset.setFromSphericalCoords(this.spherical.radius.current, this.spherical.phi, this.spherical.theta)

        if(this.game.debug.active)
        {
            const sphericalDebugPanel = this.debugPanel.addFolder({
                title: 'Spherical',
                expanded: false,
            })
            sphericalDebugPanel.addBinding(this.spherical, 'phi', { min: 0, max: Math.PI * 0.5, step: 0.001 })
            sphericalDebugPanel.addBinding(this.spherical, 'theta', { min: -Math.PI, max: Math.PI, step: 0.001 })
            sphericalDebugPanel.addBinding(this.spherical.radius, 'edges', { min: 0, max: 100, step: 0.001 })
        }
    }

    setRoll()
    {
        this.roll = {}
        this.roll.value = 0
        this.roll.velocity = 0
        this.roll.speed = 0
        this.roll.damping = 4
        this.roll.pullStrength = 100
        this.roll.kickStrength = 1

        this.roll.kick = (strength = 1) =>
        {
            this.roll.speed = strength * this.roll.kickStrength * (Math.random() < 0.5 ? -1 : 1)
        }

        if(this.game.debug.active)
        {
            const rollDebugPanel = this.debugPanel.addFolder({
                title: 'Roll',
                expanded: false,
            })
            rollDebugPanel
                .addButton({ title: 'kick' })
                .on('click', () =>
                {
                    this.roll.kick()
                })

            rollDebugPanel.addBinding(this.roll, 'damping', { min: 0, max: 20, step: 0.1 })
            rollDebugPanel.addBinding(this.roll, 'pullStrength', { min: 0, max: 400, step: 0.1 })
            rollDebugPanel.addBinding(this.roll, 'kickStrength', { min: 0, max: 10, step: 0.1 })
        }
    }

    setCameras()
    {
        this.camera = new THREE.PerspectiveCamera(25, this.game.viewport.ratio, 0.2, 240)
        this.camera.position.setFromSphericalCoords(this.spherical.radius.current, this.spherical.phi, this.spherical.theta)

        this.defaultCamera = this.camera.clone()

        this.game.scene.add(this.camera, this.defaultCamera)

        this.cameraHelper = new THREE.CameraHelper(this.defaultCamera)
        this.cameraHelper.visible = false
        this.cameraHelper.userData.preventPreRender = true
        this.game.scene.add(this.cameraHelper)

        if(this.game.debug.active)
        {
            this.debugPanel.addBinding(this.cameraHelper, 'visible', { label: 'cameraHelper' })
        }
    }

    setCinematic()
    {
        this.cinematic = {}
        this.cinematic.active = false
        this.cinematic.progress = 0
        this.cinematic.position = new THREE.Vector3()
        this.cinematic.target = new THREE.Vector3()
        this.cinematic.dummy = this.camera.clone()
        this.cinematic.nonIdealRatioOffset = 10

        this.cinematic.start = (position, target) =>
        {
            this.cinematic.active = true
            this.cinematic.position = position.clone()
            this.cinematic.target = target.clone()

            if(this.ratioOverflow > 0)
            {
                const delta = this.cinematic.position.clone().sub(this.cinematic.target).setLength(this.ratioOverflow * this.cinematic.nonIdealRatioOffset)
                this.cinematic.position.add(delta)
            }

            gsap.to(this.cinematic, { progress: 1, duration: 1.5, ease: 'power2.inOut', overwrite: true })
            gsap.to(this.game.rendering.cheapDOFPass.strength, { value: 0, duration: 1.5, ease: 'power2.inOut', overwrite: true })
        }

        this.cinematic.end = () =>
        {
            this.cinematic.active = false
            gsap.to(this.cinematic, { progress: 0, duration: 1, ease: 'power2.inOut', overwrite: true })
            const targetDOF = this.mode === View.MODE_DEFAULT ? 1.5 : 0
            gsap.to(this.game.rendering.cheapDOFPass.strength, { value: targetDOF, duration: 1.5, ease: 'power2.inOut', overwrite: true })
        }
    }

    setSpeedLines()
    {
        this.speedLines = {}
        this.speedLines.strength = 0
        this.speedLines.smoothedStrength = uniform(this.speedLines.strength)
        this.speedLines.worldTarget = new THREE.Vector3()
        this.speedLines.clipSpaceTarget = uniform(new THREE.Vector3())
        this.speedLines.speed = uniform(12)

        const linesCount = 30
        const positionArray = new Float32Array(linesCount * 3 * 3)
        const timeRandomnessArray = new Float32Array(linesCount * 3)
        const distanceArray = new Float32Array(linesCount * 3)
        const tipnessArray = new Float32Array(linesCount * 3)
        const maxDistance = Math.hypot(1, 1)

        for(let i = 0; i < linesCount; i++)
        {
            const i9 = i * 9
            const i3 = i * 3

            const vertexMiddle = new THREE.Vector2(0, 1)
            const angle = Math.PI * 2 * rng()
            vertexMiddle.rotateAround(new THREE.Vector2(), angle)

            const thickness = rng() * 0.01 + 0.002
            const vertexLeft = vertexMiddle.clone().rotateAround(new THREE.Vector2(), thickness)
            const vertexRight = vertexMiddle.clone().rotateAround(new THREE.Vector2(), -thickness)

            vertexMiddle.multiplyScalar(maxDistance)
            vertexLeft.multiplyScalar(maxDistance)
            vertexRight.multiplyScalar(maxDistance)

            positionArray[i9 + 0] = vertexLeft.x
            positionArray[i9 + 1] = vertexLeft.y
            positionArray[i9 + 2] = 0

            positionArray[i9 + 3] = vertexMiddle.x
            positionArray[i9 + 4] = vertexMiddle.y
            positionArray[i9 + 5] = 0

            positionArray[i9 + 6] = vertexRight.x
            positionArray[i9 + 7] = vertexRight.y
            positionArray[i9 + 8] = 0

            timeRandomnessArray[i3 + 0] = i
            timeRandomnessArray[i3 + 1] = i
            timeRandomnessArray[i3 + 2] = i

            const distance = rng() * 0.4 + 0.4
            distanceArray[i3 + 0] = distance
            distanceArray[i3 + 1] = distance
            distanceArray[i3 + 2] = distance

            tipnessArray[i3 + 0] = 0
            tipnessArray[i3 + 1] = 1
            tipnessArray[i3 + 2] = 0
        }

        this.speedLines.geometry = new THREE.BufferGeometry()
        this.speedLines.geometry.setAttribute('position', new THREE.Float32BufferAttribute(positionArray, 3))
        this.speedLines.geometry.setAttribute('timeRandomness', new THREE.Float32BufferAttribute(timeRandomnessArray, 1))
        this.speedLines.geometry.setAttribute('distance', new THREE.Float32BufferAttribute(distanceArray, 1))
        this.speedLines.geometry.setAttribute('tipness', new THREE.Float32BufferAttribute(tipnessArray, 1))

        this.speedLines.material = new THREE.MeshBasicNodeMaterial({ wireframe: false, depthWrite: false, depthTest: false })
        this.speedLines.material.vertexNode = Fn(() =>
        {
            const timeRandomness = attribute('timeRandomness')
            const distance = attribute('distance')
            const tipness = attribute('tipness')

            const osciliation = this.game.ticker.elapsedScaledUniform.mul(this.speedLines.speed).add(timeRandomness).sin().div(2).add(0.5)
            const newPosition = mix(positionGeometry.xy, this.speedLines.clipSpaceTarget.xy, tipness.mul(osciliation).mul(distance).mul(this.speedLines.smoothedStrength))

            return vec4(newPosition, 0, 1)
        })()
        this.speedLines.material.outputNode = vec4(1)

        this.speedLines.mesh = new THREE.Mesh(this.speedLines.geometry, this.speedLines.material)
        this.speedLines.mesh.frustumCulled = false
        this.speedLines.mesh.renderOrder = 10
        this.game.scene.add(this.speedLines.mesh)

        if(this.game.debug.active)
        {
            const folder = this.debugPanel.addFolder({
                title: 'Speed lines',
                expanded: false,
            })
            folder.addBinding(this.speedLines, 'strength', { label: 'strength', min: 0, max: 1, step: 0.001 })
            folder.addBinding(this.speedLines.speed, 'value', { label: 'speed', min: 0, max: 100, step: 0.001 })
        }
    }

    resize()
    {
        this.ratioOverflow = Math.max(1, this.idealRatio / this.game.viewport.ratio) - 1

        this.camera.aspect = this.game.viewport.width / this.game.viewport.height
        this.camera.updateProjectionMatrix()

        this.defaultCamera.aspect = this.game.viewport.width / this.game.viewport.height
        this.defaultCamera.updateProjectionMatrix()
    }

    throttleResize()
    {
        this.optimalArea.update()
    }

    computeFirstPersonPose(dt)
    {
        const pv = this.game.physicalVehicle
        const player = this.game.player
        const fp = this.firstPerson

        const vehPos = pv ? pv.position : this.focusPoint.trackedPosition
        const vehForward = pv ? pv.forward : this._v2.set(1, 0, 0)
        const vehSideward = pv ? pv.sideward : this._v3.set(0, 0, 1)
        const vehUpward = pv ? pv.upward : this._worldUp
        const speed = pv ? pv.speed : 0
        const forwardSpeed = pv ? pv.forwardSpeed : 0

        if(!fp.initialized)
        {
            fp.smoothedY = vehPos.y
            fp.smoothedPos.copy(vehPos)
            fp.smoothedForward.copy(vehForward)
            fp.initialized = true
        }

        // Smooth vertical suspension bounce so jumps and landings stay cushioned
        const inAir = pv ? pv.wheels.inContactCount === 0 : false
        const yDamp = inAir ? 9 : 16
        fp.smoothedY = dampExp(fp.smoothedY, vehPos.y, yDamp, dt)

        // Extract stabilized horizontal forward direction (avoids erratic roll flip during collisions)
        this._v0.set(vehForward.x, 0, vehForward.z)
        if(this._v0.lengthSq() < 0.001)
            this._v0.copy(fp.smoothedForward).setY(0)
        this._v0.normalize()

        // Clamp pitch from terrain slope / jumps
        const rawPitch = clamp(Math.asin(clamp(vehForward.y, -0.95, 0.95)), -0.35, 0.35)
        const isReversing = Boolean(pv && forwardSpeed < -1.2 && (player?.accelerating ?? 0) < -0.1)
        fp.reverseBlend = dampExp(fp.reverseBlend, isReversing ? 1 : 0, 6, dt)

        // Subtle steering yaw anticipation and gentle cornering roll
        const steering = player ? player.steering : 0
        const steerScale = clamp(speed / 12, 0.15, 1)
        const targetSteerYaw = steering * 0.14 * steerScale
        const targetSteerRoll = -steering * 0.032 * clamp(speed / 16, 0, 1)

        // Subtle longitudinal pitch for acceleration / braking
        const accel = player ? player.accelerating : 0
        const brake = player ? player.braking : 0
        const targetPitchKick = brake * -0.025 + accel * 0.014

        fp.steerYaw = dampExp(fp.steerYaw, targetSteerYaw, 9, dt)
        fp.steerRoll = dampExp(fp.steerRoll, targetSteerRoll, 9, dt)
        fp.pitchOffset = dampExp(fp.pitchOffset, rawPitch + targetPitchKick, 10, dt)

        // Smooth forward direction slightly for collision shock stability
        const fwdAlpha = 1 - Math.exp(-18 * dt)
        fp.smoothedForward.lerp(this._v0, fwdAlpha).normalize()

        // World-space anchor right above the front windshield brow / hood (+1.18 forward, +1.12 up -> outside common roof y=0.98)
        // Gently raises/pulls back in reverse to improve surrounding visibility without jarring orientation flip
        const localForward = lerp(1.18, 0.72, fp.reverseBlend)
        const localHeight = lerp(1.12, 1.32, fp.reverseBlend)

        // Blend stabilized chassis up-vector slightly so mild hill tilt reads naturally while rollovers stay horizon-safe
        const tiltStability = clamp((vehUpward.y - 0.35) / 0.65, 0, 1)
        this._v1.copy(this._worldUp).lerp(vehUpward, 0.28 * tiltStability).normalize()

        this._targetPos
            .set(vehPos.x, fp.smoothedY, vehPos.z)
            .addScaledVector(fp.smoothedForward, localForward)
            .addScaledVector(this._v1, localHeight)

        // Prevent terrain/ground clipping
        const groundY = this.getGroundHeightAt(this._targetPos.x, this._targetPos.z)
        this._targetPos.y = Math.max(this._targetPos.y, groundY + 0.68)

        // Compute look direction with yaw anticipation & damped pitch
        this._q0.setFromAxisAngle(this._worldUp, fp.steerYaw)
        this._v2.copy(fp.smoothedForward).applyQuaternion(this._q0)
        // Rotate slight vertical pitch along side axis
        this._v3.crossVectors(this._worldUp, this._v2).normalize()
        const finalPitch = clamp(fp.pitchOffset - lerp(0.055, 0.11, fp.reverseBlend), -0.45, 0.38)
        this._q1.setFromAxisAngle(this._v3, finalPitch)
        this._v2.applyQuaternion(this._q1)

        // Look back flips camera view in First Person without harsh shake
        const lookBack = Boolean(player?.lookBack)
        if(lookBack)
            this._v2.negate()

        // Look-at target 18m down the road
        this._v4.copy(this._targetPos).addScaledVector(this._v2, 18)

        // Build target quaternion using Matrix4 lookAt + gentle banking roll
        this._m0.lookAt(this._targetPos, this._v4, this._v1)
        this._targetQuat.setFromRotationMatrix(this._m0)

        if(Math.abs(fp.steerRoll) > 0.0005 && !lookBack)
        {
            this._q0.setFromAxisAngle(this._v2.set(0, 0, 1), fp.steerRoll)
            this._targetQuat.multiply(this._q0)
        }

        // Dynamic FOV for speed, boost, drift & reverse readability
        const boostFactor = Boolean(player?.boosting && Math.abs(player?.accelerating || 0) > 0.05)
        this._targetFov = computeCameraFov({
            mode: 'firstPerson',
            speed,
            isBoosting: boostFactor,
            driftIntensity: pv?.driftIntensity || 0,
            reverseBlend: fp.reverseBlend
        })
    }

    update()
    {
        const dt = Math.min(this.game.ticker.delta || 0.016, 0.1)

        // Focus point tracking + vertical elevation follow
        const pv = this.game.physicalVehicle
        if(this.focusPoint.isTracking)
        {
            this.focusPoint.position.x = this.focusPoint.trackedPosition.x
            this.focusPoint.position.z = this.focusPoint.trackedPosition.z
            const targetY = pv ? clamp(pv.position.y * 0.65, -0.5, 16) : 0
            this.focusPoint.position.y = lerp(this.focusPoint.position.y, targetY, clamp(dt * 12, 0, 1))
        }

        if(this.focusPoint.magnet.active && !this.focusPoint.isTracking)
        {
            const magnetDeltaX = this.focusPoint.trackedPosition.x - this.focusPoint.position.x
            const magnetDeltaZ = this.focusPoint.trackedPosition.z - this.focusPoint.position.z
            const distanceToMagnet = Math.hypot(magnetDeltaX, magnetDeltaZ)
            const magnetStrength = distanceToMagnet * this.focusPoint.magnet.multiplier
            this.focusPoint.position.x += magnetStrength * magnetDeltaX * dt
            this.focusPoint.position.z += magnetStrength * magnetDeltaZ * dt
        }

        // Responsive focus smoothing (faster follow while actively driving to eliminate lag)
        const followRate = this.focusPoint.isTracking ? 15 : 10
        const easing = remap(this.focusPoint.easing, 0, 1, 1, clamp(dt * followRate, 0, 1))

        this._v0.copy(this.focusPoint.smoothedPosition).lerp(this.focusPoint.position, easing)
        const dx = this._v0.x - this.focusPoint.smoothedPosition.x
        const dz = this._v0.z - this.focusPoint.smoothedPosition.z
        const focusPointSpeed = dt > 0 ? Math.hypot(dx, dz) / dt : 0
        this.focusPoint.smoothedPosition.copy(this._v0)

        if(this.focusPoint.helper.visible)
            this.focusPoint.helper.position.copy(this.focusPoint.smoothedPosition)

        // Always update defaultCamera so Chase mode + optimalArea / Floor / Shadows remain consistent
        if(this.mode === View.MODE_DEFAULT)
        {
            const zoomSpeedRatio = smoothstep(focusPointSpeed, this.zoom.speedEdge.min, this.zoom.speedEdge.max)
            this.zoom.ratio = this.zoom.baseRatio

            if(this.focusPoint.isTracking && this.game.quality.level === 0)
                this.zoom.ratio += this.zoom.speedAmplitude * zoomSpeedRatio

            this.zoom.smoothedRatio = dampExp(this.zoom.smoothedRatio, this.zoom.ratio, 10, dt)
        }

        let chaseFov = 26
        if(pv && !this.cinematic.active)
        {
            if(!this.chase.initialized && Math.hypot(pv.forward.x, pv.forward.z) > 0.001)
            {
                this.chase.azimuth = Math.atan2(-pv.forward.x, -pv.forward.z)
                this.chase.initialized = true
            }

            const pose = computeChaseCameraPose({
                vehPos: this.focusPoint.smoothedPosition,
                vehForward: pv.forward,
                prevAzimuth: this.chase.azimuth,
                forwardSpeed: pv.forwardSpeed,
                speed: pv.speed,
                isBoosting: Boolean(this.game.player?.boosting && Math.abs(this.game.player?.accelerating || 0) > 0.05),
                driftIntensity: pv.driftIntensity || 0,
                lookBack: Boolean(this.game.player?.lookBack),
                steering: this.game.player?.steering || 0,
                zoomRatio: this.zoom.smoothedRatio,
                dt
            })
            this.chase.azimuth = pose.azimuth
            this._chaseLookTarget.set(pose.lookTarget.x, pose.lookTarget.y, pose.lookTarget.z)
            this.position.set(pose.cameraPos.x, pose.cameraPos.y, pose.cameraPos.z)
            chaseFov = pose.fov
        }
        else
        {
            const radiusMax = this.spherical.radius.edges.max + this.ratioOverflow * this.spherical.radius.nonIdealRatioOffset
            this.spherical.radius.current = lerp(this.spherical.radius.edges.min, radiusMax, 1 - this.zoom.smoothedRatio)
            this.spherical.offset.setFromSphericalCoords(this.spherical.radius.current, this.spherical.phi, this.spherical.theta)
            this._chaseLookTarget.copy(this.focusPoint.smoothedPosition)
            this.position.copy(this._chaseLookTarget).add(this.spherical.offset)
        }

        // Collision / terrain safety for Chase camera
        if(this.mode === View.MODE_DEFAULT && !this.cinematic.active)
        {
            this.resolveTerrainAndStaticCollision(this._chaseLookTarget, this.position, 1.85)
        }

        this.delta.copy(this.position).sub(this.defaultCamera.position)
        this.defaultCamera.position.copy(this.position)
        this.defaultCamera.rotation.set(0, 0, 0)
        this.defaultCamera.lookAt(this._chaseLookTarget)

        // Roll kick response
        this.roll.velocity = -this.roll.value * this.roll.pullStrength * this.game.ticker.deltaScaled
        this.roll.speed += this.roll.velocity
        this.roll.value += this.roll.speed * this.game.ticker.deltaScaled
        this.roll.speed *= 1 - this.roll.damping * this.game.ticker.deltaScaled
        this.defaultCamera.rotation.z += this.roll.value

        // Cinematic override
        if(this.cinematic.progress > 0)
        {
            this.cinematic.dummy.position.copy(this.cinematic.position)
            this.cinematic.dummy.lookAt(this.cinematic.target)
            this.defaultCamera.position.lerp(this.cinematic.dummy.position, this.cinematic.progress)
            this.defaultCamera.quaternion.slerp(this.cinematic.dummy.quaternion, this.cinematic.progress)
        }

        // Determine target pose for the active camera mode (strictly Chase or First Person)
        let targetFogScale = 1
        if(this.cinematic.active || this.mode === View.MODE_DEFAULT)
        {
            this._targetPos.copy(this.defaultCamera.position)
            this._targetQuat.copy(this.defaultCamera.quaternion)
            this._targetFov = this.cinematic.active ? 25 : chaseFov
            targetFogScale = 1
        }
        else if(this.mode === View.MODE_FIRST_PERSON)
        {
            this.computeFirstPersonPose(dt)
            targetFogScale = 1.4
        }

        this.fogScale = dampExp(this.fogScale, targetFogScale, 8, dt)

        // Subtle drift / impact micro-shake (disabled on reduced motion or cinematic lock)
        if(!this.game.quality?.reducedMotion && !this.cinematic.active && pv)
        {
            const recentImpact = (this.game.ticker.elapsed - (pv.lastImpactTime || -99)) < 0.28
                ? clamp((pv.lastImpactForce || 0) / 45, 0, 1) * 0.08
                : 0
            const driftJitter = (pv.driftIntensity || 0) > 0.35 ? pv.driftIntensity * 0.018 : 0
            const targetShake = Math.max(recentImpact, driftJitter)
            this.shake.strength = dampExp(this.shake.strength, targetShake, 14, dt)
            if(this.shake.strength > 0.002)
            {
                const t = this.game.ticker.elapsed * 42
                this._targetPos.x += Math.sin(t) * this.shake.strength
                this._targetPos.y += Math.cos(t * 1.37) * this.shake.strength * 0.7
            }
        }

        // Apply active transition blend if switching camera modes
        if(this.transition && this.transition.weight > 0.001)
        {
            this.camera.position.lerpVectors(this._targetPos, this.transition.fromPosition, this.transition.weight)
            this.camera.quaternion.slerpQuaternions(this._targetQuat, this.transition.fromQuaternion, this.transition.weight)
            const blendedFov = lerp(this._targetFov, this.transition.fromFov, this.transition.weight)
            if(Math.abs(this.camera.fov - blendedFov) > 0.02)
            {
                this.camera.fov = blendedFov
                this.camera.updateProjectionMatrix()
            }
        }
        else
        {
            this.camera.position.copy(this._targetPos)
            this.camera.quaternion.copy(this._targetQuat)
            if(Math.abs(this.camera.fov - this._targetFov) > 0.02)
            {
                this.camera.fov = dampExp(this.camera.fov, this._targetFov, 12, dt)
                this.camera.updateProjectionMatrix()
            }
        }

        // Update matrices
        this.camera.updateMatrixWorld()
        this.defaultCamera.updateMatrixWorld()

        // Optimal area
        if(this.optimalArea.needsUpdate)
            this.optimalArea.update()

        this.optimalArea.position
            .copy(this.optimalArea.basePosition)
            .add(this._v1.set(this.focusPoint.smoothedPosition.x, 0, this.focusPoint.smoothedPosition.z))

        for(const point of this.optimalArea.quad2)
        {
            point.offseted.x = point.base.x + this.focusPoint.position.x
            point.offseted.y = point.base.y + this.focusPoint.position.z
        }

        // Speed lines
        this.speedLines.clipSpaceTarget.value.copy(this.speedLines.worldTarget)
        this.speedLines.clipSpaceTarget.value.project(this.camera)
        this.speedLines.smoothedStrength.value = lerp(this.speedLines.smoothedStrength.value, this.speedLines.strength, dt * 2)
    }
}