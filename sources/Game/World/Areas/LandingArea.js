import * as THREE from 'three/webgpu'
import { color, float, Fn, fract, instancedArray, mix, sin, step, texture, uniform, uv, vec4 } from 'three/tsl'
import { Inputs } from '../../Inputs/Inputs.js'
import { InteractivePoints } from '../../InteractivePoints.js'
import { Area } from './Area.js'
import gsap from 'gsap'
import { MeshDefaultMaterial } from '../../Materials/MeshDefaultMaterial.js'

export class LandingArea extends Area
{
    constructor(model)
    {
        super(model)

        this.localTime = uniform(0)

        this.setLetters()
        this.setWorkspaceStation()
        this.setKiosk()
        this.setControls()
        this.setBonfire()
        this.setAchievement()
    }

    createLetterGeometry(letter)
    {
        const shape = new THREE.Shape()

        if(letter === 'S')
        {
            shape.moveTo(0.42, 0.68)
            shape.lineTo(-0.42, 0.68)
            shape.lineTo(-0.42, 0.14)
            shape.lineTo(0.14, 0.14)
            shape.lineTo(0.14, -0.14)
            shape.lineTo(-0.42, -0.14)
            shape.lineTo(-0.42, -0.68)
            shape.lineTo(0.42, -0.68)
            shape.lineTo(0.42, -0.14)
            shape.lineTo(-0.14, -0.14)
            shape.lineTo(-0.14, 0.14)
            shape.lineTo(0.42, 0.14)
            shape.closePath()
        }
        else if(letter === 'A')
        {
            shape.moveTo(-0.46, -0.68)
            shape.lineTo(-0.18, -0.68)
            shape.lineTo(-0.14, -0.26)
            shape.lineTo(0.14, -0.26)
            shape.lineTo(0.18, -0.68)
            shape.lineTo(0.46, -0.68)
            shape.lineTo(0.16, 0.68)
            shape.lineTo(-0.16, 0.68)
            shape.closePath()

            const hole = new THREE.Path()
            hole.moveTo(-0.1, 0.0)
            hole.lineTo(0.1, 0.0)
            hole.lineTo(0.0, 0.38)
            hole.closePath()
            shape.holes.push(hole)
        }
        else if(letter === 'N')
        {
            shape.moveTo(-0.44, -0.68)
            shape.lineTo(-0.16, -0.68)
            shape.lineTo(-0.16, 0.18)
            shape.lineTo(0.16, -0.68)
            shape.lineTo(0.44, -0.68)
            shape.lineTo(0.44, 0.68)
            shape.lineTo(0.16, 0.68)
            shape.lineTo(0.16, -0.18)
            shape.lineTo(-0.16, 0.68)
            shape.lineTo(-0.44, 0.68)
            shape.closePath()
        }
        else if(letter === 'J')
        {
            shape.moveTo(-0.42, -0.68)
            shape.lineTo(0.38, -0.68)
            shape.lineTo(0.38, 0.68)
            shape.lineTo(0.10, 0.68)
            shape.lineTo(0.10, -0.40)
            shape.lineTo(-0.14, -0.40)
            shape.lineTo(-0.14, -0.14)
            shape.lineTo(-0.42, -0.14)
            shape.closePath()
        }
        else if(letter === 'Y')
        {
            shape.moveTo(-0.14, -0.68)
            shape.lineTo(0.14, -0.68)
            shape.lineTo(0.14, -0.02)
            shape.lineTo(0.46, 0.68)
            shape.lineTo(0.16, 0.68)
            shape.lineTo(0.0, 0.24)
            shape.lineTo(-0.16, 0.68)
            shape.lineTo(-0.46, 0.68)
            shape.lineTo(-0.14, -0.02)
            shape.closePath()
        }
        else if(letter === 'L')
        {
            shape.moveTo(-0.40, -0.68)
            shape.lineTo(0.40, -0.68)
            shape.lineTo(0.40, -0.34)
            shape.lineTo(-0.12, -0.34)
            shape.lineTo(-0.12, 0.68)
            shape.lineTo(-0.40, 0.68)
            shape.closePath()
        }
        else if(letter === 'K')
        {
            shape.moveTo(-0.42, -0.68)
            shape.lineTo(-0.14, -0.68)
            shape.lineTo(-0.14, -0.06)
            shape.lineTo(0.18, -0.68)
            shape.lineTo(0.46, -0.68)
            shape.lineTo(0.06, 0.02)
            shape.lineTo(0.44, 0.68)
            shape.lineTo(0.16, 0.68)
            shape.lineTo(-0.14, 0.14)
            shape.lineTo(-0.14, 0.68)
            shape.lineTo(-0.42, 0.68)
            shape.closePath()
        }
        else if(letter === 'H')
        {
            shape.moveTo(-0.42, -0.68)
            shape.lineTo(-0.14, -0.68)
            shape.lineTo(-0.14, -0.14)
            shape.lineTo(0.14, -0.14)
            shape.lineTo(0.14, -0.68)
            shape.lineTo(0.42, -0.68)
            shape.lineTo(0.42, 0.68)
            shape.lineTo(0.14, 0.68)
            shape.lineTo(0.14, 0.14)
            shape.lineTo(-0.14, 0.14)
            shape.lineTo(-0.14, 0.68)
            shape.lineTo(-0.42, 0.68)
            shape.closePath()
        }

        const geometry = new THREE.ExtrudeGeometry(shape, {
            depth: 0.38,
            bevelEnabled: true,
            bevelThickness: 0.05,
            bevelSize: 0.04,
            bevelSegments: 3,
            curveSegments: 12
        })
        geometry.center()
        return geometry
    }

    setLetters()
    {
        const references = this.references.items.get('letters') || []
        const sortedRefs = [...references].sort((a, b) => a.position.x - b.position.x)

        const startPos = sortedRefs.length
            ? sortedRefs[0].position.clone()
            : new THREE.Vector3(38.38, 0.745, 44.25)
        const endPos = sortedRefs.length > 1
            ? sortedRefs[sortedRefs.length - 1].position.clone()
            : new THREE.Vector3(49.70, 0.745, 38.97)

        // Remove original author's block letters cleanly
        for(const reference of references)
        {
            if(reference.userData?.object)
                this.game.objects.disable(reference.userData.object)
        }

        const dir = new THREE.Vector3().subVectors(endPos, startPos)
        const yaw = Math.atan2(-dir.z, dir.x)
        const rotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
        const normal = new THREE.Vector3(-dir.z, 0, dir.x).normalize()

        const paletteHex = ['#ff8039', '#f7f2eb', '#7f5af0', '#f7f2eb', '#ff8039', '#58d5c9', '#f7f2eb']
        const materials = {}
        const rows = [
            { word: 'SANJAYA', offset: 0.65 },
            { word: 'LAKSHAN', offset: -0.65 }
        ]

        for(const { word, offset } of rows)
        {
            for(let i = 0; i < word.length; i++)
            {
                const char = word[i]
                const t = word.length > 1 ? i / (word.length - 1) : 0.5
                const pos = new THREE.Vector3().lerpVectors(startPos, endPos, t)
                pos.addScaledVector(normal, offset)
                pos.y = Math.max(pos.y, 0.76)

                const colorHex = paletteHex[(i + (offset < 0 ? 2 : 0)) % paletteHex.length]
                if(!materials[colorHex])
                {
                    materials[colorHex] = new MeshDefaultMaterial({
                        colorNode: color(colorHex)
                    })
                }

                const geometry = this.createLetterGeometry(char)
                const mesh = new THREE.Mesh(geometry, materials[colorHex])
                mesh.name = offset > 0 ? `sanjayaLetter_${char}_${i}` : `sanjayaLetter_lakshan_${char}_${i}`

                const object = this.game.objects.add(
                    {
                        model: mesh,
                        updateMaterials: false,
                        castShadow: true,
                        receiveShadow: true,
                        parent: this.game.scene
                    },
                    {
                        type: 'dynamic',
                        position: pos,
                        rotation: rotation,
                        mass: 0.22,
                        friction: 0.65,
                        restitution: 0.15,
                        sleeping: true,
                        colliders: [
                            { shape: 'cuboid', parameters: [ 0.44, 0.68, 0.24 ], category: 'object' }
                        ]
                    }
                )

                if(object.physical?.colliders[0])
                {
                    object.physical.colliders[0].setActiveEvents(this.game.RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS)
                    object.physical.colliders[0].setContactForceEventThreshold(5)
                    object.physical.onCollision = (force, position) =>
                    {
                        this.game.audio.groups.get('hitBrick').playRandomNext(force, position)
                    }
                }
            }
        }
    }

    setWorkspaceStation()
    {
        const stationPosition = new THREE.Vector3(33.5, 0, 33.8)
        const stationYaw = Math.PI * 0.25
        const stationRotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), stationYaw)

        const stationGroup = new THREE.Group()
        stationGroup.name = 'sanjayaWorkspaceStation'

        const timberMat = new MeshDefaultMaterial({ colorNode: color('#4e3b35') })
        const frameMat = new MeshDefaultMaterial({ colorNode: color('#231e2f') })
        const chairCushionMat = new MeshDefaultMaterial({ colorNode: color('#342a4a') })
        const matPadMat = new MeshDefaultMaterial({ colorNode: color('#171422') })
        const keycapMat = new MeshDefaultMaterial({ colorNode: color('#ece5df') })
        const iotBoardMat = new MeshDefaultMaterial({ colorNode: color('#1f6f5b') })
        const accentMat = new THREE.MeshBasicNodeMaterial({ transparent: true })
        accentMat.outputNode = Fn(() =>
        {
            const out = vec4(color('#ff8039').mul(1.85), 1).toVar()
            out.assign(MeshDefaultMaterial.revealDiscardNodeBuilder(this.game, out))
            return out
        })()
        accentMat.fog = false

        const cyanGlowMat = new THREE.MeshBasicNodeMaterial({ transparent: true })
        cyanGlowMat.outputNode = Fn(() =>
        {
            const out = vec4(color('#58d5c9').mul(1.55), 1).toVar()
            out.assign(MeshDefaultMaterial.revealDiscardNodeBuilder(this.game, out))
            return out
        })()
        cyanGlowMat.fog = false

        const violetGlowMat = new THREE.MeshBasicNodeMaterial({ transparent: true })
        violetGlowMat.outputNode = Fn(() =>
        {
            const out = vec4(color('#7f5af0').mul(1.5), 1).toVar()
            out.assign(MeshDefaultMaterial.revealDiscardNodeBuilder(this.game, out))
            return out
        })()
        violetGlowMat.fog = false

        // Base plinth rug + slim accent border
        const plinth = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.08, 2.2), frameMat)
        plinth.position.y = 0.04
        stationGroup.add(plinth)

        const plinthRim = new THREE.Mesh(new THREE.BoxGeometry(3.64, 0.02, 2.24), violetGlowMat)
        plinthRim.position.y = 0.02
        stationGroup.add(plinthRim)

        // Four desk legs + horizontal cross-brace
        for(const [lx, lz] of [[-1.38, -0.58], [1.38, -0.58], [-1.38, 0.58], [1.38, 0.58]])
        {
            const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.88, 0.1), frameMat)
            leg.position.set(lx, 0.48, lz)
            stationGroup.add(leg)
        }
        const backBrace = new THREE.Mesh(new THREE.BoxGeometry(2.76, 0.08, 0.06), frameMat)
        backBrace.position.set(0, 0.36, -0.58)
        stationGroup.add(backBrace)

        // Desk tabletop
        const tabletop = new THREE.Mesh(new THREE.BoxGeometry(3.05, 0.12, 1.44), timberMat)
        tabletop.position.set(0, 0.94, 0)
        stationGroup.add(tabletop)

        // Under-desk CPU workstation tower (left side)
        const towerBody = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.72, 0.62), frameMat)
        towerBody.position.set(-1.12, 0.44, -0.1)
        stationGroup.add(towerBody)

        const towerStrip = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.48, 0.04), cyanGlowMat)
        towerStrip.position.set(-1.12, 0.44, 0.215)
        stationGroup.add(towerStrip)

        // Desk mat
        const deskMat = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.02, 0.74), matPadMat)
        deskMat.position.set(-0.08, 1.01, 0.15)
        stationGroup.add(deskMat)

        // Keyboard + keycap cluster + mouse
        const keyboard = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.04, 0.31), keycapMat)
        keyboard.position.set(-0.20, 1.04, 0.18)
        stationGroup.add(keyboard)

        const keyAccent = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.045, 0.06), accentMat)
        keyAccent.position.set(-0.52, 1.045, 0.08)
        stationGroup.add(keyAccent)

        const mouse = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.22), keycapMat)
        mouse.position.set(0.46, 1.04, 0.18)
        stationGroup.add(mouse)

        // Ultrawide Center Monitor + Side Display Wing
        const monitorBase = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.04, 0.36), frameMat)
        monitorBase.position.set(0, 1.02, -0.34)
        stationGroup.add(monitorBase)

        const monitorNeck = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.50, 0.10), frameMat)
        monitorNeck.position.set(0, 1.26, -0.43)
        stationGroup.add(monitorNeck)

        const monitorBezel = new THREE.Mesh(new THREE.BoxGeometry(1.86, 1.00, 0.08), frameMat)
        monitorBezel.position.set(0, 1.65, -0.36)
        stationGroup.add(monitorBezel)

        // High-contrast code editor + waveform shader screen
        const screenMat = new THREE.MeshBasicNodeMaterial({ transparent: true })
        screenMat.outputNode = Fn(() =>
        {
            const screenUv = uv()
            const scrollSpeed = this.game.quality.reducedMotion ? 0.0 : 1.6
            const row = fract(screenUv.y.mul(9.0).add(this.localTime.mul(scrollSpeed)))
            const lineBar = step(0.52, row)
            const indent = step(0.14, screenUv.x).mul(step(screenUv.x, 0.86))
            const wave = sin(screenUv.x.mul(16.0).add(this.localTime.mul(6.0))).mul(0.5).add(0.5)
            const splitSidebar = step(screenUv.x, 0.24)
            const col = mix(color('#121022'), color('#7f5af0'), lineBar.mul(indent).mul(0.6))
            const sidebarCol = mix(col, color('#252040'), splitSidebar.mul(0.8))
            const glowCol = mix(sidebarCol, color('#58d5c9'), wave.mul(lineBar).mul(indent).mul(0.65)).mul(1.55)
            const out = vec4(glowCol, 1).toVar()
            out.assign(MeshDefaultMaterial.revealDiscardNodeBuilder(this.game, out))
            return out
        })()
        screenMat.fog = false

        const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.72, 0.86), screenMat)
        screenMesh.position.set(0, 1.65, -0.315)
        stationGroup.add(screenMesh)

        // Angled secondary terminal display on left
        const sideBezel = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.86, 0.06), frameMat)
        sideBezel.position.set(-1.12, 1.56, -0.14)
        sideBezel.rotation.y = 0.45
        stationGroup.add(sideBezel)

        const sideScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.76), screenMat)
        sideScreen.position.set(-1.10, 1.56, -0.105)
        sideScreen.rotation.y = 0.45
        stationGroup.add(sideScreen)

        // Desk lamp on back-left
        const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.05, 10), frameMat)
        lampBase.position.set(-1.26, 1.025, -0.46)
        stationGroup.add(lampBase)

        const lampArm = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.56, 0.05), frameMat)
        lampArm.position.set(-1.26, 1.30, -0.46)
        lampArm.rotation.z = -0.22
        stationGroup.add(lampArm)

        const lampHead = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.22, 10), accentMat)
        lampHead.position.set(-1.16, 1.56, -0.38)
        lampHead.rotation.x = 0.55
        lampHead.rotation.z = -0.45
        stationGroup.add(lampHead)

        // IoT microcontroller prototype board on right
        const iotBoard = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.03, 0.32), iotBoardMat)
        iotBoard.position.set(1.12, 1.015, 0.16)
        stationGroup.add(iotBoard)

        const iotChip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.035, 0.14), frameMat)
        iotChip.position.set(1.08, 1.035, 0.14)
        stationGroup.add(iotChip)

        const iotLed = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.06), cyanGlowMat)
        iotLed.position.set(1.22, 1.045, 0.22)
        stationGroup.add(iotLed)

        // Mobile dev phone dock
        const phoneStand = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.32, 0.04), frameMat)
        phoneStand.position.set(1.12, 1.18, -0.26)
        phoneStand.rotation.x = -0.3
        phoneStand.rotation.y = -0.28
        stationGroup.add(phoneStand)

        const phoneScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.26), accentMat)
        phoneScreen.position.set(1.113, 1.185, -0.235)
        phoneScreen.rotation.x = -0.3
        phoneScreen.rotation.y = -0.28
        stationGroup.add(phoneScreen)

        // Ergonomic desk chair slightly angled in front of desk
        const chairStem = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.42, 8), frameMat)
        chairStem.position.set(-0.08, 0.29, 0.72)
        stationGroup.add(chairStem)

        const chairBase = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.06, 5), frameMat)
        chairBase.position.set(-0.08, 0.10, 0.72)
        stationGroup.add(chairBase)

        const chairSeat = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.10, 0.58), chairCushionMat)
        chairSeat.position.set(-0.08, 0.52, 0.72)
        chairSeat.rotation.y = 0.18
        stationGroup.add(chairSeat)

        const chairBack = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.68, 0.10), chairCushionMat)
        chairBack.position.set(-0.03, 0.90, 0.98)
        chairBack.rotation.y = 0.18
        chairBack.rotation.x = 0.10
        stationGroup.add(chairBack)

        this.game.objects.add(
            {
                model: stationGroup,
                updateMaterials: false,
                castShadow: true,
                receiveShadow: true,
                parent: this.game.scene
            },
            {
                type: 'fixed',
                position: stationPosition,
                rotation: stationRotation,
                colliders: [
                    {
                        shape: 'cuboid',
                        position: new THREE.Vector3(0, 1.05, 0),
                        parameters: [ 1.72, 1.05, 1.05 ],
                        category: 'object'
                    }
                ]
            }
        )

        // Interactive trigger opening Home / Workspace Overview & marking discovery
        const triggerPosition = stationPosition.clone()
        triggerPosition.y = 2.08

        const interactivePoint = this.game.interactivePoints.create(
            triggerPosition,
            'About Sanjaya',
            InteractivePoints.ALIGN_RIGHT,
            InteractivePoints.STATE_CONCEALED,
            () =>
            {
                this.game.inputs.interactiveButtons.clearItems()
                this.game.achievements?.setProgress('workstationVisited', 1)
                this.game.portfolioUI?.recordDiscovery('workstation')
                this.game.menu.open('home')
                interactivePoint.hide()
            },
            () =>
            {
                this.game.inputs.interactiveButtons.addItems(['interact'])
            },
            () =>
            {
                this.game.inputs.interactiveButtons.removeItems(['interact'])
            },
            () =>
            {
                this.game.inputs.interactiveButtons.removeItems(['interact'])
            }
        )

        const homeMenu = this.game.menu.items.get('home')
        if(homeMenu)
        {
            homeMenu.events.on('close', () =>
            {
                interactivePoint.show()
            })
        }
    }

    setKiosk()
    {
        // Interactive point
        const interactivePoint = this.game.interactivePoints.create(
            this.references.items.get('kioskInteractivePoint')[0].position,
            'Map',
            InteractivePoints.ALIGN_RIGHT,
            InteractivePoints.STATE_CONCEALED,
            () =>
            {
                this.game.inputs.interactiveButtons.clearItems()
                this.game.modals.open('map')
                // interactivePoint.hide()
            },
            () =>
            {
                this.game.inputs.interactiveButtons.addItems(['interact'])
            },
            () =>
            {
                this.game.inputs.interactiveButtons.removeItems(['interact'])
            },
            () =>
            {
                this.game.inputs.interactiveButtons.removeItems(['interact'])
            }
        )

        // this.game.map.items.get('map').events.on('close', () =>
        // {
        //     interactivePoint.show()
        // })
    }

    setControls()
    {
        // Interactive point
        const interactivePoint = this.game.interactivePoints.create(
            this.references.items.get('controlsInteractivePoint')[0].position,
            'Controls',
            InteractivePoints.ALIGN_RIGHT,
            InteractivePoints.STATE_CONCEALED,
            () =>
            {
                this.game.inputs.interactiveButtons.clearItems()
                this.game.menu.open('controls')
                interactivePoint.hide()
            },
            () =>
            {
                this.game.inputs.interactiveButtons.addItems(['interact'])
            },
            () =>
            {
                this.game.inputs.interactiveButtons.removeItems(['interact'])
            },
            () =>
            {
                this.game.inputs.interactiveButtons.removeItems(['interact'])
            }
        )

        // Menu instance
        const menuInstance = this.game.menu.items.get('controls')

        menuInstance.events.on('close', () =>
        {
            interactivePoint.show()
        })

        menuInstance.events.on('open', () =>
        {
            if(this.game.inputs.mode === Inputs.MODE_GAMEPAD)
                menuInstance.tabs.goTo('gamepad')
            else if(this.game.inputs.mode === Inputs.MODE_MOUSEKEYBOARD)
                menuInstance.tabs.goTo('mouse-keyboard')
            else if(this.game.inputs.mode === Inputs.MODE_TOUCH)
                menuInstance.tabs.goTo('touch')
        })
    }

    setBonfire()
    {
        const position = this.references.items.get('bonfireHashes')[0].position

        // Particles
        let particles = null
        {
            const emissiveMaterial = this.game.materials.getFromName('emissiveOrangeRadialGradient')
    
            const count = 30
            const elevation = uniform(5)
            const positions = new Float32Array(count * 3)
            const scales = new Float32Array(count)
    
    
            for(let i = 0; i < count; i++)
            {
                const i3 = i * 3
    
                const angle = Math.PI * 2 * Math.random()
                const radius = Math.pow(Math.random(), 1.5) * 1
                positions[i3 + 0] = Math.cos(angle) * radius
                positions[i3 + 1] = Math.random()
                positions[i3 + 2] = Math.sin(angle) * radius
    
                scales[i] = 0.02 + Math.random() * 0.06
            }
            
            const positionAttribute = instancedArray(positions, 'vec3').toAttribute()
            const scaleAttribute = instancedArray(scales, 'float').toAttribute()
    
            const material = new THREE.SpriteNodeMaterial()
            material.outputNode = emissiveMaterial.outputNode
    
            const progress = float(0).toVar()
    
            material.positionNode = Fn(() =>
            {
                const newPosition = positionAttribute.toVar()
                progress.assign(newPosition.y.add(this.localTime.mul(newPosition.y)).fract())
    
                newPosition.y.assign(progress.mul(elevation))
                newPosition.xz.addAssign(this.game.wind.direction.mul(progress))
    
                const progressHide = step(0.8, progress).mul(100)
                newPosition.y.addAssign(progressHide)
                
                return newPosition
            })()
            material.scaleNode = Fn(() =>
            {
                const progressScale = progress.remapClamp(0.5, 1, 1, 0)
                return scaleAttribute.mul(progressScale)
            })()
    
            const geometry = new THREE.CircleGeometry(0.5, 8)
    
            particles = new THREE.Mesh(geometry, material)
            particles.visible = false
            particles.position.copy(position)
            particles.count = count
            this.game.scene.add(particles)
        }

        // Hashes
        {
            const alphaNode = Fn(() =>
            {
                const baseUv = uv(1)
                const distanceToCenter = baseUv.sub(0.5).length()
    
                const voronoi = texture(
                    this.game.noises.voronoi,
                    baseUv
                ).g
    
                voronoi.subAssign(distanceToCenter.remap(0, 0.5, 0.3, 0))
    
                return voronoi
            })()
    
            const material = new MeshDefaultMaterial({
                colorNode: color(0x6F6A87),
                alphaNode: alphaNode,
                hasWater: false,
                hasLightBounce: false
            })
    
            const mesh = this.references.items.get('bonfireHashes')[0]
            mesh.material = material
        }

        // Burn
        const burn = this.references.items.get('bonfireBurn')[0]
        burn.visible = false

        // Interactive point
        this.game.interactivePoints.create(
            this.references.items.get('bonfireInteractivePoint')[0].position,
            'Res(e)t',
            InteractivePoints.ALIGN_RIGHT,
            InteractivePoints.STATE_CONCEALED,
            () =>
            {
                this.game.reset()

                gsap.delayedCall(2, () =>
                {
                    // Bonfire
                    particles.visible = true
                    burn.visible = true
                    this.game.ticker.wait(2, () =>
                    {
                        if(!particles.geometry.boundingSphere)
                            particles.geometry.computeBoundingSphere()
                        particles.geometry.boundingSphere.center.y = 2
                        particles.geometry.boundingSphere.radius = 2
                    })

                    // Sound
                    this.game.audio.groups.get('campfire').items[0].positions.push(position)
                })
            },
            () =>
            {
                this.game.inputs.interactiveButtons.addItems(['interact'])
            },
            () =>
            {
                this.game.inputs.interactiveButtons.removeItems(['interact'])
            },
            () =>
            {
                this.game.inputs.interactiveButtons.removeItems(['interact'])
            }
        )
    }

    setAchievement()
    {
        this.events.on('boundingIn', () =>
        {
            this.game.achievements.setProgress('areas', 'landing')
        })
        this.events.on('boundingOut', () =>
        {
            this.game.achievements.setProgress('landingLeave', 1)
        })
    }

    update()
    {
        this.localTime.value += this.game.ticker.deltaScaled * 0.1
    }
}