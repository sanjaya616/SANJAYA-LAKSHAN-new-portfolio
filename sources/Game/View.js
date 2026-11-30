import * as THREE from 'three/webgpu'
import CameraControls from 'camera-controls'
import { Game } from './Game.js'
import { Events } from './Events.js'
import { clamp, lerp, remap, smoothstep } from './utilities/maths.js'
import { mix, uniform, vec4, Fn, positionGeometry, attribute } from 'three/tsl'
import gsap from 'gsap'
import { Pointer } from './Inputs/Pointer.js'
import { alea } from 'seedrandom'

CameraControls.install({ THREE: THREE })

const rng = new alea('speedLines')

// Pre-allocated scratch math objects (zero allocations inside update)
const _upWorld = new THREE.Vector3(0, 1, 0)
const _vec3A = new THREE.Vector3()
const _vec3B = new THREE.Vector3()
const _vec3C = new THREE.Vector3()
const _vec3D = new THREE.Vector3()
const _vehiclePos = new THREE.Vector3()
const _vehicleForward = new THREE.Vector3()
const _vehicleUp = new THREE.Vector3()
const _vehicleVelocity = new THREE.Vector3()
const _forwardFlat = new THREE.Vector3()
const _desiredPos = new THREE.Vector3()
const _desiredTarget = new THREE.Vector3()
const _prevCamPos = new THREE.Vector3()
const _camForward = new THREE.Vector3()
const _lookMatrix = new THREE.Matrix4()
const _desiredQuat = new THREE.Quaternion()
const _vec2A = new THREE.Vector2()
const _vec2B = new THREE.Vector2()

export class View
{
    static MODE_CHASE = 1
    static MODE_DEFAULT = 1
    static MODE_FIRST_PERSON = 2
    static MODE_EAGLE_EYE = 3
    static MODE_FREE_ORBIT = 4
    static MODE_FREE = 4

    static MODES = [
        { id: View.MODE_CHASE, key: 'chase', label: 'Chase' },
        { id: View.MODE_FIRST_PERSON, key: 'first-person', label: 'First Person' },
        { id: View.MODE_EAGLE_EYE, key: 'eagle-eye', label: 'Eagle Eye' },
        { id: View.MODE_FREE_ORBIT, key: 'free-orbit', label: 'Free Orbit' }
    ]

    constructor(idealRatio = 1920 / 1080)
    {
        this.game = Game.getInstance()
        this.events = new Events()

        this.mode = View.MODE_CHASE
        this.position = new THREE.Vector3()
        this.delta = new THREE.Vector3()
        this.idealRatio = idealRatio
        this.ratioOverflow = Math.max(1, this.idealRatio / this.game.viewport.ratio) - 1

        // Vehicle tracking & smooth mode transitions
        const defaultRespawn = this.game.respawns.getDefault()
        const initialYaw = defaultRespawn?.rotation ?? 0
        this.smoothedForward = new THREE.Vector3(Math.cos(initialYaw), 0, -Math.sin(initialYaw)).normalize()
        this.currentTarget = new THREE.Vector3(defaultRespawn.position.x, 0.9, defaultRespawn.position.z)

        this.chaseOrbitYaw = 0
        this.chaseOrbitPitch = 0
        this.chaseOrbitIdleTime = 0
        this.firstPersonYaw = 0
        this.firstPersonPitch = 0

        this.transitionAlpha = 1
        this.transitionFromPos = new THREE.Vector3()
        this.transitionFromQuat = new THREE.Quaternion()
        this.transitionFromFov = 34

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
                        chase: View.MODE_CHASE,
                        firstPerson: View.MODE_FIRST_PERSON,
                        eagleEye: View.MODE_EAGLE_EYE,
                        freeOrbit: View.MODE_FREE_ORBIT,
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
        this.setFree()
        this.setCinematic()
        this.setSpeedLines()
        this.setMapControls()
        this.setCameraInputsAndHud()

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
    }

    getModeName(mode = this.mode)
    {
        return View.MODES.find(item => item.id === mode)?.key ?? 'chase'
    }

    getModeLabel(mode = this.mode)
    {
        return View.MODES.find(item => item.id === mode)?.label ?? 'Chase'
    }

    cycleMode()
    {
        const currentIndex = View.MODES.findIndex(item => item.id === this.mode)
        const nextIndex = (currentIndex + 1) % View.MODES.length
        this.setMode(View.MODES[nextIndex].id)
    }

    toggleMode()
    {
        this.setMode(this.mode === View.MODE_FREE_ORBIT ? View.MODE_CHASE : View.MODE_FREE_ORBIT)
    }

    setMode(mode)
    {
        const valid = View.MODES.some(item => item.id === mode)
        const nextMode = valid ? mode : View.MODE_CHASE

        if(nextMode === this.mode)
        {
            this.syncHudButtons()
            return
        }

        // Snapshot current pose for smooth transition blend
        this.transitionFromPos.copy(this.camera.position)
        this.transitionFromQuat.copy(this.camera.quaternion)
        this.transitionFromFov = this.camera.fov
        this.transitionAlpha = 0

        this.mode = nextMode
        this.focusPoint.smoothedPosition.copy(this.focusPoint.position)

        if(this.mode === View.MODE_CHASE)
        {
            this.chaseOrbitYaw = 0
            this.chaseOrbitPitch = 0
        }

        if(this.mode === View.MODE_FREE_ORBIT)
        {
            this.freeMode.enabled = true
            this.freeMode.setTarget(this.currentTarget.x, this.currentTarget.y, this.currentTarget.z)
            this.freeMode.setPosition(this.camera.position.x, this.camera.position.y, this.camera.position.z)
        }
        else
        {
            this.freeMode.enabled = false
        }

        this.syncHudButtons()
        this.events.trigger('modeChange', [ this.mode, this.getModeName(this.mode), this.getModeLabel(this.mode) ])
    }

    setCameraInputsAndHud()
    {
        this.game.inputs.addActions([
            { name: 'cameraCycle', categories: [ 'wandering', 'racing' ], keys: [ 'Keyboard.KeyC', 'Keyboard.c' ] }
        ])

        this.game.inputs.events.on('cameraCycle', (action) =>
        {
            if(action.active)
                this.cycleMode()
        })

        if(this.game.debug.active)
        {
            this.game.inputs.addActions([
                { name: 'viewToggle', categories: [], keys: [ 'Keyboard.KeyV' ] }
            ])

            this.game.inputs.events.on('viewToggle', (action) =>
            {
                if(action.active)
                    this.toggleMode()
            })
        }

        this.hudElement = document.querySelector('.js-camera-hud')
        this.hudButtons = Array.from(document.querySelectorAll('.js-camera-hud-btn'))

        for(const button of this.hudButtons)
        {
            button.addEventListener('click', () =>
            {
                const modeId = Number(button.dataset.mode)
                if(Number.isFinite(modeId))
                {
                    this.setMode(modeId)
                }
            })
        }

        this.syncHudButtons()
    }

    syncHudButtons()
    {
        if(!this.hudButtons)
            return

        for(const button of this.hudButtons)
        {
            const isActive = Number(button.dataset.mode) === this.mode
            button.classList.toggle('is-active', isActive)
            button.setAttribute('aria-pressed', isActive ? 'true' : 'false')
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

        this.focusPoint.helper = new THREE.Mesh(new THREE.SphereGeometry(0.5, 32, 32), new THREE.MeshBasicNodeMaterial({ color: new THREE.Color('orange').multiplyScalar(4), wireframe: false }))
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
        this.optimalArea.baseNearDistance = 24
        this.optimalArea.baseFarDistance = 52
        this.optimalArea.nearDistance = 24
        this.optimalArea.farDistance = 52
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
            const savedFov = this.defaultCamera.fov

            let radiusMax = (this.spherical.radius.edges.max + this.ratioOverflow * this.spherical.radius.nonIdealRatioOffset)

            if(this.game.quality.level === 0)
                radiusMax *= 1 - this.zoom.speedAmplitude

            const offset = new THREE.Vector3()
            offset.setFromSphericalCoords(radiusMax, this.spherical.phi, this.spherical.theta)

            this.defaultCamera.fov = 25
            this.defaultCamera.position.set(0, 0, 0).add(offset)
            this.defaultCamera.lookAt(new THREE.Vector3())
            this.defaultCamera.updateProjectionMatrix()
            this.defaultCamera.updateWorldMatrix()

            this.optimalArea.raycaster.setFromCamera(new THREE.Vector2(1, -1), this.defaultCamera)
            this.optimalArea.raycaster.ray.intersectPlane(this.optimalArea.floorPlane, this.optimalArea.nearPosition)
            this.optimalArea.quad2[0].base.x = this.optimalArea.nearPosition.x
            this.optimalArea.quad2[0].base.y = this.optimalArea.nearPosition.z

            this.optimalArea.raycaster.setFromCamera(new THREE.Vector2(-1, 1), this.defaultCamera)
            this.optimalArea.raycaster.ray.intersectPlane(this.optimalArea.floorPlane, this.optimalArea.farPosition)
            this.optimalArea.quad2[2].base.x = this.optimalArea.farPosition.x
            this.optimalArea.quad2[2].base.y = this.optimalArea.farPosition.z

            const centerA = this.optimalArea.nearPosition.clone().lerp(this.optimalArea.farPosition, 0.5)

            this.optimalArea.raycaster.setFromCamera(new THREE.Vector2(-1, -1), this.defaultCamera)
            this.optimalArea.raycaster.ray.intersectPlane(this.optimalArea.floorPlane, this.optimalArea.nearPosition)
            this.optimalArea.quad2[3].base.x = this.optimalArea.nearPosition.x
            this.optimalArea.quad2[3].base.y = this.optimalArea.nearPosition.z

            this.optimalArea.raycaster.setFromCamera(new THREE.Vector2(1, 1), this.defaultCamera)
            this.optimalArea.raycaster.ray.intersectPlane(this.optimalArea.floorPlane, this.optimalArea.farPosition)
            this.optimalArea.quad2[1].base.x = this.optimalArea.farPosition.x
            this.optimalArea.quad2[1].base.y = this.optimalArea.farPosition.z

            const centerB = this.optimalArea.nearPosition.clone().lerp(this.optimalArea.farPosition, 0.5)

            this.optimalArea.basePosition = centerA.clone().lerp(centerB, 0.5)
            this.optimalArea.radius = Math.max(26, this.optimalArea.basePosition.distanceTo(this.optimalArea.farPosition))

            this.optimalArea.raycaster.setFromCamera(new THREE.Vector2(0, -1), this.defaultCamera)
            this.optimalArea.raycaster.ray.intersectPlane(this.optimalArea.floorPlane, this.optimalArea.nearPosition)

            this.optimalArea.raycaster.setFromCamera(new THREE.Vector2(0, 1), this.defaultCamera)
            this.optimalArea.raycaster.ray.intersectPlane(this.optimalArea.floorPlane, this.optimalArea.farPosition)

            this.optimalArea.baseNearDistance = this.defaultCamera.position.distanceTo(this.optimalArea.nearPosition)
            this.optimalArea.baseFarDistance = this.defaultCamera.position.distanceTo(this.optimalArea.farPosition)
            this.optimalArea.nearDistance = this.optimalArea.baseNearDistance
            this.optimalArea.farDistance = this.optimalArea.baseFarDistance

            this.defaultCamera.fov = savedFov
            this.defaultCamera.position.copy(savedPosition)
            this.defaultCamera.quaternion.copy(savedQuaternion)
            this.defaultCamera.updateProjectionMatrix()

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
            { name: 'zoom',       categories: [ 'wandering', 'racing' ], keys: [ 'Wheel.roll' ] },
            { name: 'zoomToggle', categories: [ 'wandering', 'racing' ], keys: [ 'Gamepad.r3' ] },
        ])

        this.game.inputs.events.on('zoom', (action) =>
        {
            this.zoom.baseRatio -= action.value * this.zoom.sensitivity
            this.zoom.baseRatio = clamp(this.zoom.baseRatio, 0, 1)
        })

        this.game.inputs.events.on('zoomToggle', (action) =>
        {
            if(action.active)
            {
                this.zoom.toggle -= this.zoom.toggleLast
                this.zoom.toggleLast = this.zoom.toggle
            }
            else
            {
                this.zoom.toggle = 0
            }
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
        this.camera = new THREE.PerspectiveCamera(34, this.game.viewport.ratio, 0.1, 220)
        this.camera.position.setFromSphericalCoords(this.spherical.radius.current, this.spherical.phi, this.spherical.theta)

        this.defaultCamera = this.camera.clone()
        this.freeCamera = this.camera.clone()

        this.game.scene.add(this.camera, this.defaultCamera, this.freeCamera)

        this.cameraHelper = new THREE.CameraHelper(this.defaultCamera)
        this.cameraHelper.visible = false
        this.cameraHelper.userData.preventPreRender = true
        this.game.scene.add(this.cameraHelper)

        if(this.game.debug.active)
        {
            this.debugPanel.addBinding(this.cameraHelper, 'visible', { label: 'cameraHelper' })
        }
    }

    setFree()
    {
        this.freeMode = new CameraControls(this.freeCamera, this.game.domElement)
        this.freeMode.enabled = this.mode === View.MODE_FREE_ORBIT
        this.freeMode.smoothTime = 0.075
        this.freeMode.draggingSmoothTime = 0.075
        this.freeMode.dollySpeed = 0.2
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
            gsap.to(this.game.rendering.cheapDOFPass.strength, { value: 1.5, duration: 1.5, ease: 'power2.inOut', overwrite: true })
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

        this.freeCamera.aspect = this.game.viewport.width / this.game.viewport.height
        this.freeCamera.updateProjectionMatrix()
    }

    throttleResize()
    {
        this.optimalArea.update()
    }

    setMapControls()
    {
        this.game.inputs.addActions([
            { name: 'viewMapPointer', categories: [ 'intro', 'wandering' ], keys: [ 'Pointer.any' ] },
        ])

        this.game.inputs.events.on('viewMapPointer', (action) =>
        {
            if(this.mode === View.MODE_FREE_ORBIT)
                return

            if(action.active)
            {
                if(this.game.inputs.pointer.mode === Pointer.MODE_MOUSE || this.game.inputs.pointer.touches.length >= 2)
                {
                    if(this.mode === View.MODE_CHASE)
                    {
                        this.chaseOrbitYaw = clamp(this.chaseOrbitYaw - this.game.inputs.pointer.delta.x * 0.005, -Math.PI * 0.65, Math.PI * 0.65)
                        this.chaseOrbitPitch = clamp(this.chaseOrbitPitch + this.game.inputs.pointer.delta.y * 0.0035, -0.22, 0.45)
                        this.chaseOrbitIdleTime = 0
                    }
                    else if(this.mode === View.MODE_EAGLE_EYE)
                    {
                        this.focusPoint.isTracking = false
                        _vec2A.set(this.game.inputs.pointer.delta.x, this.game.inputs.pointer.delta.y)
                        _vec2B.set(0, 0)
                        _vec2A.rotateAround(_vec2B, -this.spherical.theta)
                        const smallestSide = Math.min(this.game.viewport.width, this.game.viewport.height) || 1
                        _vec2A.multiplyScalar(10 / smallestSide)
                        this.focusPoint.position.x -= _vec2A.x * 2
                        this.focusPoint.position.z -= _vec2A.y * 2
                    }
                }

                // Pinch zoom
                this.zoom.baseRatio += this.game.inputs.pointer.pinch.distanceDelta * 0.005
                this.zoom.baseRatio = clamp(this.zoom.baseRatio, 0, 1)
            }
        })
    }

    update()
    {
        const dt = Math.max(0.0001, Math.min(0.1, this.game.ticker.delta || 1 / 60))

        // Right-stick gamepad orbit / pan
        if(this.mode !== View.MODE_FREE_ORBIT && this.game.inputs.gamepad.joysticks.right.active && !this.cinematic.active)
        {
            if(this.mode === View.MODE_CHASE)
            {
                this.chaseOrbitYaw = clamp(this.chaseOrbitYaw - this.game.inputs.gamepad.joysticks.right.x * dt * 1.8, -Math.PI * 0.65, Math.PI * 0.65)
                this.chaseOrbitPitch = clamp(this.chaseOrbitPitch + this.game.inputs.gamepad.joysticks.right.y * dt * 1.2, -0.22, 0.45)
                this.chaseOrbitIdleTime = 0
            }
            else if(this.mode === View.MODE_EAGLE_EYE)
            {
                this.focusPoint.isTracking = false
                _vec2A.set(this.game.inputs.gamepad.joysticks.right.x, this.game.inputs.gamepad.joysticks.right.y)
                _vec2B.set(0, 0)
                _vec2A.rotateAround(_vec2B, -this.spherical.theta)
                _vec2A.multiplyScalar(20 * dt)
                this.focusPoint.position.x += _vec2A.x
                this.focusPoint.position.z += _vec2A.y
            }
        }

        // Focus point tracking + magnet
        if(this.focusPoint.isTracking)
        {
            this.focusPoint.position.x = this.focusPoint.trackedPosition.x
            this.focusPoint.position.z = this.focusPoint.trackedPosition.z
        }

        if(this.focusPoint.magnet.active)
        {
            const dx = this.focusPoint.trackedPosition.x - this.focusPoint.position.x
            const dz = this.focusPoint.trackedPosition.z - this.focusPoint.position.z
            const dist = Math.hypot(dx, dz)
            const magnetStrength = dist * this.focusPoint.magnet.multiplier
            this.focusPoint.position.x += magnetStrength * dx * dt
            this.focusPoint.position.z += magnetStrength * dz * dt
        }

        const focusLambda = remap(this.focusPoint.easing, 0, 1, 30, 10)
        _vec3A.copy(this.focusPoint.smoothedPosition)
        this.focusPoint.smoothedPosition.x = THREE.MathUtils.damp(this.focusPoint.smoothedPosition.x, this.focusPoint.position.x, focusLambda, dt)
        this.focusPoint.smoothedPosition.y = THREE.MathUtils.damp(this.focusPoint.smoothedPosition.y, this.focusPoint.position.y, focusLambda, dt)
        this.focusPoint.smoothedPosition.z = THREE.MathUtils.damp(this.focusPoint.smoothedPosition.z, this.focusPoint.position.z, focusLambda, dt)

        const focusSpeed = Math.hypot(
            this.focusPoint.smoothedPosition.x - _vec3A.x,
            this.focusPoint.smoothedPosition.z - _vec3A.z
        ) / dt

        if(this.focusPoint.helper.visible)
            this.focusPoint.helper.position.copy(this.focusPoint.smoothedPosition)

        // Zoom smoothing
        if(this.mode !== View.MODE_FREE_ORBIT)
        {
            if(this.zoom.toggle !== 0)
            {
                this.zoom.baseRatio += this.zoom.toggle * 0.01
                this.zoom.baseRatio = clamp(this.zoom.baseRatio, 0, 1)
            }

            const zoomSpeedRatio = smoothstep(focusSpeed, this.zoom.speedEdge.min, this.zoom.speedEdge.max)
            this.zoom.ratio = this.zoom.baseRatio

            if(this.focusPoint.isTracking && this.game.quality.level === 0)
                this.zoom.ratio += this.zoom.speedAmplitude * zoomSpeedRatio

            this.zoom.smoothedRatio = THREE.MathUtils.damp(this.zoom.smoothedRatio, this.zoom.ratio, 10, dt)
        }

        // Read live vehicle pose safely (handles pre-physics intro startup cleanly)
        const vehicle = this.game.physicalVehicle
        const floor = this.game.world?.floor
        let vehicleSpeed = 0
        let vehicleSteering = 0
        let vehicleAccel = 0

        if(vehicle)
        {
            _vehiclePos.copy(vehicle.position)
            _vehicleForward.copy(vehicle.forward).normalize()
            _vehicleUp.copy(vehicle.upward).normalize()
            _vehicleVelocity.copy(vehicle.velocity).divideScalar(Math.max(0.0001, this.game.ticker.deltaScaled || 1 / 60))
            vehicleSpeed = vehicle.speed || 0
            vehicleSteering = this.game.player?.steering || 0
            vehicleAccel = this.game.player?.accelerating || 0
        }
        else
        {
            _vehiclePos.set(this.focusPoint.smoothedPosition.x, 0.9, this.focusPoint.smoothedPosition.z)
            _vehicleForward.copy(this.smoothedForward)
            _vehicleUp.copy(_upWorld)
            _vehicleVelocity.set(0, 0, 0)
        }

        // Flatten heading for smooth chase / eagle orientation
        _forwardFlat.set(_vehicleForward.x, 0, _vehicleForward.z)
        if(_forwardFlat.lengthSq() < 0.0001)
            _forwardFlat.copy(this.smoothedForward)
        else
            _forwardFlat.normalize()

        // Smooth heading faster while moving, very gently when parked so tight spins feel clean
        const headingLambda = lerp(3.5, 9.0, smoothstep(vehicleSpeed, 0.5, 16))
        this.smoothedForward.x = THREE.MathUtils.damp(this.smoothedForward.x, _forwardFlat.x, headingLambda, dt)
        this.smoothedForward.z = THREE.MathUtils.damp(this.smoothedForward.z, _forwardFlat.z, headingLambda, dt)
        this.smoothedForward.y = 0
        if(this.smoothedForward.lengthSq() < 0.0001)
            this.smoothedForward.set(1, 0, 0)
        else
            this.smoothedForward.normalize()

        // Slowly recenter temporary pointer orbit offset while actively driving
        if(this.mode === View.MODE_CHASE)
        {
            const pointerDragging = this.game.inputs.actions.get('viewMapPointer')?.active
            if(!pointerDragging && (Math.abs(vehicleAccel) > 0.1 || vehicleSpeed > 2.5))
            {
                this.chaseOrbitIdleTime += dt
                if(this.chaseOrbitIdleTime > 0.45)
                {
                    this.chaseOrbitYaw = THREE.MathUtils.damp(this.chaseOrbitYaw, 0, 3.2, dt)
                    this.chaseOrbitPitch = THREE.MathUtils.damp(this.chaseOrbitPitch, 0, 3.2, dt)
                }
            }
        }

        // Compute desired camera pose & target FOV per mode
        let targetFov = 34
        _prevCamPos.copy(this.camera.position)

        if(this.mode === View.MODE_CHASE)
        {
            const speedNorm = smoothstep(vehicleSpeed, 2, 32)
            const chaseDist = lerp(9.0, 15.5, 1 - this.zoom.smoothedRatio) + this.ratioOverflow * 5.0 + speedNorm * 2.2
            const chaseHeight = lerp(4.0, 7.2, 1 - this.zoom.smoothedRatio) + this.chaseOrbitPitch * 5.0
            const baseYaw = Math.atan2(this.smoothedForward.z, this.smoothedForward.x) + this.chaseOrbitYaw

            _vec3B.set(Math.cos(baseYaw), 0, Math.sin(baseYaw))

            _desiredTarget.copy(this.focusPoint.smoothedPosition)
            _desiredTarget.y = Math.max(0.85, _vehiclePos.y + 0.55)
            _desiredTarget.addScaledVector(this.smoothedForward, 1.4 + speedNorm * 1.4)

            _desiredPos.copy(_vehiclePos)
            _desiredPos.y = Math.max(0.85, _vehiclePos.y)
            _desiredPos.addScaledVector(_vec3B, -chaseDist)
            _desiredPos.y += chaseHeight

            const terrainY = floor ? floor.getElevationAt(_desiredPos.x, _desiredPos.z) : 0
            _desiredPos.y = Math.max(_desiredPos.y, terrainY + 1.15)

            targetFov = 34 + speedNorm * 5.0
        }
        else if(this.mode === View.MODE_FIRST_PERSON)
        {
            // Smooth local steering look-ahead + gentle acceleration pitch without world position lag
            this.firstPersonYaw = THREE.MathUtils.damp(this.firstPersonYaw, vehicleSteering * 0.14, 10, dt)
            this.firstPersonPitch = THREE.MathUtils.damp(this.firstPersonPitch, clamp(vehicleAccel * -0.025, -0.04, 0.04), 8, dt)

            // Front hood / forward cockpit anchor: ahead of cabin/antenna & cleanly above hood (+0.852 / +0.979)
            _desiredPos.copy(_vehiclePos)
            _desiredPos.addScaledVector(_vehicleForward, 1.58)
            _desiredPos.addScaledVector(_vehicleUp, 1.14)

            const terrainY = floor ? floor.getElevationAt(_desiredPos.x, _desiredPos.z) : 0
            _desiredPos.y = Math.max(_desiredPos.y, terrainY + 0.85)

            // Rotate forward vector subtly around vehicleUp for steering anticipation
            _vec3C.copy(_vehicleForward).applyAxisAngle(_vehicleUp, this.firstPersonYaw)

            _desiredTarget.copy(_desiredPos)
            _desiredTarget.addScaledVector(_vec3C, 22)
            _desiredTarget.addScaledVector(_vehicleUp, -0.35 + this.firstPersonPitch * 8.0)

            const speedNorm = smoothstep(vehicleSpeed, 4, 34)
            targetFov = 62 + speedNorm * 6.0
        }
        else if(this.mode === View.MODE_EAGLE_EYE)
        {
            const eagleHeight = lerp(24, 40, 1 - this.zoom.smoothedRatio) + this.ratioOverflow * 10
            const leadX = clamp(_vehicleVelocity.x * 0.25, -4, 4)
            const leadZ = clamp(_vehicleVelocity.z * 0.25, -4, 4)

            _desiredTarget.set(
                this.focusPoint.smoothedPosition.x + leadX,
                Math.max(0.5, _vehiclePos.y),
                this.focusPoint.smoothedPosition.z + leadZ
            )

            // Slight trail behind smoothed forward for natural directional orientation cue
            _desiredPos.copy(_desiredTarget)
            _desiredPos.addScaledVector(this.smoothedForward, -10.5)
            _desiredPos.y += eagleHeight

            const terrainY = floor ? floor.getElevationAt(_desiredPos.x, _desiredPos.z) : 0
            _desiredPos.y = Math.max(_desiredPos.y, terrainY + 8.0)

            targetFov = 36
        }

        // Update legacy spherical/radius properties consumed by Foliage.js and debug
        if(this.mode !== View.MODE_FREE_ORBIT)
        {
            this.position.copy(_desiredPos)
            this.currentTarget.copy(_desiredTarget)

            _lookMatrix.lookAt(_desiredPos, _desiredTarget, _upWorld)
            _desiredQuat.setFromRotationMatrix(_lookMatrix)

            this.defaultCamera.position.copy(_desiredPos)
            this.defaultCamera.quaternion.copy(_desiredQuat)

            // Roll kick (explosions / impacts) in Chase & Eagle Eye
            this.roll.velocity = -this.roll.value * this.roll.pullStrength * this.game.ticker.deltaScaled
            this.roll.speed += this.roll.velocity
            this.roll.value += this.roll.speed * this.game.ticker.deltaScaled
            this.roll.speed *= 1 - this.roll.damping * this.game.ticker.deltaScaled

            if(this.mode !== View.MODE_FIRST_PERSON && Math.abs(this.roll.value) > 0.0001)
            {
                _vec3D.set(0, 0, 1)
                _desiredQuat.multiply(_desiredQuat.clone().setFromAxisAngle(_vec3D, this.roll.value))
                this.defaultCamera.quaternion.copy(_desiredQuat)
            }

            // World-area cinematic overrides
            if(this.cinematic.progress > 0)
            {
                this.cinematic.dummy.position.copy(this.cinematic.position)
                this.cinematic.dummy.lookAt(this.cinematic.target)
                this.defaultCamera.position.lerp(this.cinematic.dummy.position, this.cinematic.progress)
                this.defaultCamera.quaternion.slerp(this.cinematic.dummy.quaternion, this.cinematic.progress)
                targetFov = lerp(targetFov, 25, this.cinematic.progress)
            }

            // Smooth mode-switch blend into final camera
            if(this.transitionAlpha < 0.999)
            {
                this.transitionAlpha = THREE.MathUtils.damp(this.transitionAlpha, 1, 7.5, dt)
                this.camera.position.lerpVectors(this.transitionFromPos, this.defaultCamera.position, this.transitionAlpha)
                this.camera.quaternion.slerpQuaternions(this.transitionFromQuat, this.defaultCamera.quaternion, this.transitionAlpha)
                const blendedFov = lerp(this.transitionFromFov, targetFov, this.transitionAlpha)
                if(Math.abs(this.camera.fov - blendedFov) > 0.01)
                {
                    this.camera.fov = blendedFov
                    this.camera.updateProjectionMatrix()
                }
            }
            else
            {
                this.transitionAlpha = 1
                this.camera.position.copy(this.defaultCamera.position)
                this.camera.quaternion.copy(this.defaultCamera.quaternion)
                const nextFov = THREE.MathUtils.damp(this.camera.fov, targetFov, 8, dt)
                if(Math.abs(this.camera.fov - nextFov) > 0.01)
                {
                    this.camera.fov = nextFov
                    this.camera.updateProjectionMatrix()
                }
            }

            if(Math.abs(this.defaultCamera.fov - this.camera.fov) > 0.01)
            {
                this.defaultCamera.fov = this.camera.fov
                this.defaultCamera.updateProjectionMatrix()
            }
        }
        else
        {
            this.freeMode.update(dt)
            this.freeMode.getTarget(this.currentTarget)

            if(this.transitionAlpha < 0.999)
            {
                this.transitionAlpha = THREE.MathUtils.damp(this.transitionAlpha, 1, 7.5, dt)
                this.camera.position.lerpVectors(this.transitionFromPos, this.freeCamera.position, this.transitionAlpha)
                this.camera.quaternion.slerpQuaternions(this.transitionFromQuat, this.freeCamera.quaternion, this.transitionAlpha)
                const blendedFov = lerp(this.transitionFromFov, 30, this.transitionAlpha)
                if(Math.abs(this.camera.fov - blendedFov) > 0.01)
                {
                    this.camera.fov = blendedFov
                    this.camera.updateProjectionMatrix()
                }
            }
            else
            {
                this.transitionAlpha = 1
                this.camera.position.copy(this.freeCamera.position)
                this.camera.quaternion.copy(this.freeCamera.quaternion)
                const nextFov = THREE.MathUtils.damp(this.camera.fov, 30, 8, dt)
                if(Math.abs(this.camera.fov - nextFov) > 0.01)
                {
                    this.camera.fov = nextFov
                    this.camera.updateProjectionMatrix()
                }
            }
        }

        // Update delta (consumed by Scenery.js without allocation)
        this.delta.copy(this.camera.position).sub(_prevCamPos)

        // Update spherical metadata (consumed by Foliage.js & Nipple.js)
        this.spherical.offset.copy(this.camera.position).sub(this.currentTarget)
        const activeOffsetLen = this.spherical.offset.length()
        this.spherical.radius.current = this.mode === View.MODE_FIRST_PERSON
            ? 24
            : Math.max(10, activeOffsetLen)

        // Matrices
        this.camera.updateMatrixWorld()
        this.defaultCamera.updateMatrixWorld()
        this.freeCamera.updateMatrixWorld()

        // Optimal area + fog distance adaptation across all 4 camera modes
        if(this.optimalArea.needsUpdate)
            this.optimalArea.update()

        this.camera.getWorldDirection(_camForward)
        _camForward.y = 0
        if(_camForward.lengthSq() < 0.0001)
            _camForward.copy(this.smoothedForward)
        else
            _camForward.normalize()

        let lookAhead = 0
        if(this.mode === View.MODE_FIRST_PERSON)
        {
            lookAhead = this.optimalArea.radius * 0.55
            this.optimalArea.nearDistance = this.optimalArea.baseNearDistance + 4
            this.optimalArea.farDistance = this.optimalArea.baseFarDistance + 18
        }
        else if(this.mode === View.MODE_CHASE)
        {
            lookAhead = this.optimalArea.radius * 0.35
            this.optimalArea.nearDistance = this.optimalArea.baseNearDistance
            this.optimalArea.farDistance = this.optimalArea.baseFarDistance + 8
        }
        else if(this.mode === View.MODE_EAGLE_EYE)
        {
            lookAhead = 0
            this.optimalArea.nearDistance = Math.max(this.optimalArea.baseNearDistance, this.camera.position.y + 8)
            this.optimalArea.farDistance = Math.max(this.optimalArea.baseFarDistance + 24, this.camera.position.y + 42)
        }
        else
        {
            lookAhead = this.optimalArea.radius * 0.25
            this.optimalArea.nearDistance = this.optimalArea.baseNearDistance
            this.optimalArea.farDistance = this.optimalArea.baseFarDistance + 14
        }

        this.optimalArea.position.set(
            this.currentTarget.x + _camForward.x * lookAhead,
            0,
            this.currentTarget.z + _camForward.z * lookAhead
        )

        for(const point of this.optimalArea.quad2)
        {
            point.offseted.x = point.base.x + this.focusPoint.position.x
            point.offseted.y = point.base.y + this.focusPoint.position.z
        }

        // Speed lines (subtler in First Person so forward driving remains clean)
        this.speedLines.clipSpaceTarget.value.copy(this.speedLines.worldTarget)
        if(this.mode === View.MODE_FIRST_PERSON)
            this.speedLines.clipSpaceTarget.value.addScaledVector(_vehicleForward, 18)
        this.speedLines.clipSpaceTarget.value.project(this.camera)

        const targetSpeedLineStrength = this.mode === View.MODE_FIRST_PERSON
            ? this.speedLines.strength * 0.35
            : this.speedLines.strength
        this.speedLines.smoothedStrength.value = THREE.MathUtils.damp(this.speedLines.smoothedStrength.value, targetSpeedLineStrength, 2, dt)
    }
}