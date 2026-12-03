import * as THREE from 'three/webgpu'
import { Game } from '../Game.js'
import { Track } from '../Tracks.js'
import { Trails } from '../Trails.js'
import { remapClamp } from '../utilities/maths.js'
import { cameraPosition, color, Fn, min, mix, normalWorld, positionViewDirection, positionWorld, screenCoordinate, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl'
import { clamp } from 'three/src/math/MathUtils.js'
import gsap from 'gsap'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'

export class VisualVehicle
{
    constructor(model)
    {
        this.game = Game.getInstance()
        
        this.model = model
        this.isFirstPerson = false
        this._tiltQuat = new THREE.Quaternion()
        this._tiltEuler = new THREE.Euler(0, 0, 0, 'YXZ')
        this._screenVec = new THREE.Vector3()
        this._smokeMatrix = new THREE.Matrix4()
        this._smokePos = new THREE.Vector3()
        this._smokeQuat = new THREE.Quaternion()
        this._smokeScale = new THREE.Vector3()

        this.setParts()
        this.setMainGroundTrack()
        this.setWheels()
        this.setBlinkers()
        this.setBackLights()
        this.setAntenna()
        this.setBoostTrails()
        this.setBoostAnimation()
        this.setDriftSmoke()
        this.setScreenPosition()
        this.setPaints()

        this.tickCallback = () =>
        {
            this.update()
        }
        this.game.ticker.events.on('tick', this.tickCallback, 8)
    }

    setFirstPersonVisibility(isFirstPerson)
    {
        this.isFirstPerson = Boolean(isFirstPerson)
        const showOuterParts = !this.isFirstPerson

        if(this.parts.bodyPainted)
            this.parts.bodyPainted.visible = showOuterParts
        if(this.parts.antenna)
            this.parts.antenna.visible = showOuterParts
        if(this.antenna?.head)
            this.antenna.head.visible = showOuterParts
        if(this.parts.energy)
            this.parts.energy.visible = showOuterParts
        for(const cellKey of [ 'cell1', 'cell2', 'cell3' ])
        {
            if(this.parts[cellKey])
                this.parts[cellKey].visible = showOuterParts
        }
    }

    destroy()
    {
        this.game.ticker.events.off('tick', this.tickCallback)

        if(this.blinkers)
        {
            this.game.inputs.events.off('left', this.blinkers.leftCallback)
            this.game.inputs.events.off('right', this.blinkers.rightCallback)
        }

        if(this.antenna?.head)
            this.antenna.head.removeFromParent()

        for(let partName in this.parts)
        {
            const part = this.parts[partName]
            part.removeFromParent()
        }

        this.game.tracks.remove(this.mainGroundTrack)

        for(const wheel of this.wheels.items)
        {
            this.game.tracks.remove(wheel.groundTrack)
        }

        if(this.driftSmoke)
        {
            this.driftSmoke.mesh?.removeFromParent()
            this.driftSmoke.geometry?.dispose?.()
            this.driftSmoke.material?.dispose?.()
        }

        this.boostTrails?.trails?.destroy?.()
    }

    setParts()
    {
        this.parts = {}

        const searchList = [
            'bodyPainted',
            'chassis',
            'blinkerLeft',
            'blinkerRight',
            'stopLights',
            'backLights',
            'wheelContainer',
            'antenna',
            'cell1',
            'cell2',
            'cell3',
            'energy',
        ]
        for(let i = 0; i < searchList.length; i++)
        {
            searchList[i] = new RegExp(`^(${searchList[i]})`, 'i')
        }

        this.model.traverse((child) =>
        {
            if(child.isMesh)
            {
                child.receiveShadow = true
                child.castShadow = true
                child.material.shadowSide = THREE.BackSide
            }

            for(const search of searchList)
            {
                const match = child.name.match(search)

                if(match)
                {
                    const key = match[0]
                    const isExact = child.name.toLowerCase() === key.toLowerCase()
                    if(isExact || !this.parts[key])
                        this.parts[key] = child
                }
            }
        })

        // Chassis
        this.parts.chassis.rotation.reorder('YXZ')
        this.game.materials.updateObject(this.parts.chassis)
        this.game.scene.add(this.parts.chassis)

        // Blinker left
        if(this.parts.blinkerLeft)
            this.parts.blinkerLeft.visible = false

        // Blinker right
        if(this.parts.blinkerRight)
            this.parts.blinkerRight.visible = false

        // Stop lights
        if(this.parts.stopLights)
            this.parts.stopLights.visible = false

        // Back lights
        if(this.parts.backLights)
            this.parts.backLights.visible = false

        // Wheel
        this.game.materials.updateObject(this.parts.wheelContainer)
    }

    setPaints()
    {
        this.paints = {}

        this.paints.choices = {}
        this.paints.choices.red = this.game.materials.getFromName('redGradient')
        this.paints.choices.orange = this.game.materials.createGradient('orangeGradient', '#ff940d', '#af0071', this.game.materials.debugPanel?.addFolder({ title: 'orangeGradient' }))
        this.paints.choices.white = this.game.materials.createGradient('whiteGradient', '#ffffff', '#b5b5b5', this.game.materials.debugPanel?.addFolder({ title: 'whiteGradient' }))
        this.paints.choices.black = this.game.materials.createGradient('blackGradient', '#626262', '#262526', this.game.materials.debugPanel?.addFolder({ title: 'blackGradient' }))
        
        // Flames
        {
            const material = this.paints.choices.red.clone()
            const baseOutput = material.outputNode
            const colorA = uniform(color('#ff9c20'))
            const colorB = uniform(color('#ff0000'))
            const emissiveStrength = uniform(7.75)

            material.outputNode = Fn(() =>
            {
                // Flames
                {
                    const newUv = uv(1).toVar()
                    const uv3 = newUv.sub(vec2(0, this.game.ticker.elapsedScaledUniform.mul(-0.075))).mul(vec2(0.96 * 1.3, 0.35 * 1.3))
                    const noise3 = texture(this.game.noises.voronoi, uv3).r

                    const uv4 = newUv.sub(vec2(0, this.game.ticker.elapsedScaledUniform.mul(-0.041))).mul(vec2(1.28 * 1.3, 0.75 * 1.3))
                    const noise4 = texture(this.game.noises.voronoi, uv4).r

                    const noiseFinal = min(noise3, noise4)
                    const stepTreshold = newUv.y.oneMinus()
                    const flameMix = noiseFinal.step(stepTreshold)

                    const flameColor = mix(colorA, colorB, newUv.y).mul(emissiveStrength)

                    baseOutput.rgb.assign(mix(baseOutput.rgb, flameColor, flameMix))
                }


                return baseOutput
            })()

            this.paints.choices.flames = material

            // Debug
            if(this.game.debug.active && this.game.materials.debugPanel)
            {
                const debugPanel = this.game.materials.debugPanel.addFolder({
                    title: 'flames',
                    expanded: true,
                })
                this.game.debug.addThreeColorBinding(debugPanel, colorA.value, 'flamesColorA')
                this.game.debug.addThreeColorBinding(debugPanel, colorB.value, 'flamesColorB')
                debugPanel.addBinding(emissiveStrength, 'value', { label: 'emissiveStrength', min: 1, max: 10, step: 0.001 })
            }
        }
        
        // Abyssal
        {
            const material = new THREE.MeshBasicMaterial({ wireframe: false })
            const fresnelColor = uniform(color('#6053ff'))
            const fresnelIntensity = uniform(30)
            const starsIntensity = uniform(10)

            material.outputNode = Fn(() =>
            {
                const starsUv = screenCoordinate.div(256).fract()
                const starsColor = texture(this.game.resources.behindTheSceneStarsTexture, starsUv).rgb.pow(2).mul(starsIntensity)
				
                const viewDirection = positionWorld.sub( cameraPosition ).normalize();
                const fresnel = viewDirection.dot(normalWorld).remapClamp(-0.2, -0.4, 1, 0)
                
                const fresnelFinalColor = fresnelColor.mul(fresnelIntensity)
                const finalColor = mix(starsColor, fresnelFinalColor, fresnel)

                finalColor.assign(MeshDefaultMaterial.revealDiscardNodeBuilder(this.game, finalColor))

                return vec4(finalColor, 1)
            })()

            this.paints.choices.abyssal = material

            // Debug
            if(this.game.debug.active && this.game.materials.debugPanel)
            {
                const debugPanel = this.game.materials.debugPanel.addFolder({
                    title: 'abyssal',
                    expanded: true,
                })
                this.game.debug.addThreeColorBinding(debugPanel, fresnelColor.value, 'fresnelColor')
                debugPanel.addBinding(fresnelIntensity, 'value', { label: 'fresnelIntensity', min: 1, max: 40, step: 0.001 })
                debugPanel.addBinding(starsIntensity, 'value', { label: 'starsIntensity', min: 1, max: 40, step: 0.001 })
            }
        }

        this.paints.changeTo = (name = 'red') =>
        {
            const material = this.paints.choices[name]

            if(!material)
                return false

            this.parts.bodyPainted.material = material

            for(const wheel of this.wheels.items)
            {
                if(wheel.painted)
                    wheel.painted.material = material
            }
        }
        
        // From achievemnts
        this.paints.changeTo(this.game.achievements.rewards.current.name)

        this.game.achievements.events.on('rewardActiveChange', (reward) =>
        {
            this.paints.changeTo(reward.name)
        })
    }

    setMainGroundTrack()
    {
        this.mainGroundTrack = this.game.tracks.add(new Track(1.5, 'g'))
    }

    setWheels()
    {
        // Setup
        this.wheels = {}
        this.wheels.items = []
        this.wheels.steering = 0

        // Create wheels
        for(let i = 0; i < 4; i++)
        {
            const wheel = {}

            // Clone group
            wheel.container = this.parts.wheelContainer.clone(true)
            this.parts.chassis.add(wheel.container)

            wheel.container.traverse((child) =>
            {
                if(child.name.match(/^wheelSuspension/))
                    wheel.suspension = child
                if(child.name.match(/^wheelCylinder/))
                    wheel.cylinder = child
                if(child.name.match(/^wheelPainted/))
                    wheel.painted = child
            })
            
            // Cylinder (actual wheel)
            wheel.cylinder.position.set(0, 0, 0)
            
            if(i === 0 || i === 2)
                wheel.container.rotation.y = Math.PI

            // Add new track
            wheel.groundTrack = this.game.tracks.add(new Track(0.5, 'r'))

            this.wheels.items.push(wheel)
        }
    }

    setBlinkers()
    {
        if(!this.parts.blinkerLeft)
            return
            
        this.blinkers = {}

        let running = false
        let on = false

        const start = () =>
        {
            if(running)
                return

            running = true
            on = true

            this.parts.blinkerLeft.visible = this.game.inputs.actions.get('left').active ? on : false
            this.parts.blinkerRight.visible = this.game.inputs.actions.get('right').active ? on : false

            gsap.delayedCall(0.8, blink)
        }

        const blink = () =>
        {
            on = !on

            this.parts.blinkerLeft.visible = this.game.inputs.actions.get('left').active ? on : false
            this.parts.blinkerRight.visible = this.game.inputs.actions.get('right').active ? on : false

            if(!this.game.inputs.actions.get('left').active && !this.game.inputs.actions.get('right').active && !on)
            {
                running = false
            }
            else
            {
                gsap.delayedCall(0.8, blink)
            }
        }

        this.blinkers.leftCallback = (active) =>
        {
            if(active.active)
                start()
        }
        
        this.blinkers.rightCallback = (active) =>
        {
            if(active.active)
                start()
        }

        this.game.inputs.events.on('left', this.blinkers.leftCallback)
        this.game.inputs.events.on('right', this.blinkers.rightCallback)
    }

    setBackLights()
    {
        this.backLights = {}
        this.backLights.material = new THREE.MeshBasicNodeMaterial({ colorNode: vec3(2.2) })
    }

    setAntenna()
    {
        if(!this.parts.antenna)
            return

        this.antenna = {}
        this.antenna.target = new THREE.Vector3(0, 2, 0)
        this.antenna.object = this.parts.antenna
        this.antenna.head = this.game.resources.vehicle.scene.getObjectByName('antennaHead')
        this.antenna.headAxle = this.antenna.head?.children[0]
        this.antenna.headReference = this.antenna.object.getObjectByName('antennaHeadReference')

        if(!this.antenna.head || !this.antenna.headAxle || !this.antenna.headReference)
        {
            this.antenna = null
            return
        }

        this.game.materials.updateObject(this.antenna.head)
        this.game.scene.add(this.antenna.head)
    }

    setBoostTrails()
    {
        this.boostTrails = {}
        this.boostTrails.instance = new Trails()

        this.boostTrails.leftReference = new THREE.Object3D()
        this.boostTrails.leftReference.position.set(-1.28, 0.1, -0.55)
        this.parts.chassis.add(this.boostTrails.leftReference)

        this.boostTrails.left = this.boostTrails.instance.create()
        this.boostTrails.leftReference.getWorldPosition(this.boostTrails.left.position)
    
        this.boostTrails.rightReference = new THREE.Object3D()
        this.boostTrails.rightReference.position.set(-1.28, 0.1, 0.55)
        this.parts.chassis.add(this.boostTrails.rightReference)

        this.boostTrails.right = this.boostTrails.instance.create()
        this.boostTrails.rightReference.getWorldPosition(this.boostTrails.right.position)
    }

    setBoostAnimation()
    {
        this.boostAnimation = {}
        this.boostAnimation.mix = 0
        this.boostAnimation.speed = 1.2
        this.boostAnimation.mixUniform = uniform(0)

        // Energy
        if(this.parts.energy)
        {
            const emissiveOuput = this.game.materials.getFromName('emissivePurpleRadialGradient').outputNode
            const defaultOutput = this.parts.energy.material.outputNode

            const material = new THREE.MeshLambertNodeMaterial()
            material.outputNode = mix(defaultOutput, emissiveOuput, this.boostAnimation.mixUniform)

            this.parts.energy.material = material
        }
    }

    setDriftSmoke()
    {
        this.driftSmoke = {}
        this.driftSmoke.maxCount = 24
        this.driftSmoke.activeCount = 0
        this.driftSmoke.pool = []
        this.driftSmoke.cursor = 0
        this.driftSmoke.timer = 0
        this.driftSmoke.geometry = new THREE.SphereGeometry(0.32, 6, 5)
        this.driftSmoke.material = new THREE.MeshBasicNodeMaterial({
            color: '#F5E9D4',
            transparent: true,
            opacity: 0.42,
            depthWrite: false
        })

        this.driftSmoke.mesh = new THREE.InstancedMesh(this.driftSmoke.geometry, this.driftSmoke.material, this.driftSmoke.maxCount)
        this.driftSmoke.mesh.count = 0
        this.driftSmoke.mesh.visible = false
        this.driftSmoke.mesh.frustumCulled = false
        this.driftSmoke.mesh.userData.preventPreRender = true
        this.game.scene.add(this.driftSmoke.mesh)

        for(let i = 0; i < this.driftSmoke.maxCount; i++)
        {
            this.driftSmoke.pool.push({
                active: false,
                age: 0,
                life: 0.65,
                x: 0,
                y: 0,
                z: 0,
                vx: 0,
                vy: 0,
                vz: 0,
                startScale: 0.55
            })
        }
    }

    getActiveParticleCount()
    {
        return this.driftSmoke?.activeCount || 0
    }

    spawnDriftPuff(x, y, z, vx, vy, vz, intensity)
    {
        const limit = this.game.quality.level === 1 ? 10 : this.game.quality.level === 2 ? 16 : this.driftSmoke.maxCount
        const puff = this.driftSmoke.pool[this.driftSmoke.cursor % limit]
        this.driftSmoke.cursor = (this.driftSmoke.cursor + 1) % limit
        puff.active = true
        puff.age = 0
        puff.life = 0.45 + Math.random() * 0.3
        puff.x = x
        puff.y = y
        puff.z = z
        puff.vx = vx
        puff.vy = vy
        puff.vz = vz
        puff.startScale = 0.45 + intensity * 0.45
    }

    updateDriftSmoke(dt, physicalVehicle)
    {
        if(!this.driftSmoke)
            return

        const intensity = physicalVehicle.driftIntensity || 0
        if(intensity > 0.22 && physicalVehicle.wheels.inContactCount >= 2)
        {
            this.driftSmoke.timer += dt
            if(this.driftSmoke.timer >= 0.045)
            {
                this.driftSmoke.timer = 0
                for(let i = 2; i < 4; i++)
                {
                    const pw = physicalVehicle.wheels.items[i]
                    if(pw.inContact && pw.contactPoint)
                    {
                        this.spawnDriftPuff(
                            pw.contactPoint.x + (Math.random() - 0.5) * 0.25,
                            pw.contactPoint.y + 0.22,
                            pw.contactPoint.z + (Math.random() - 0.5) * 0.25,
                            -physicalVehicle.forward.x * 1.4 + (Math.random() - 0.5) * 1.2,
                            0.8 + Math.random() * 0.8,
                            -physicalVehicle.forward.z * 1.4 + (Math.random() - 0.5) * 1.2,
                            intensity
                        )
                    }
                }
            }
        }

        let activeIdx = 0
        for(let i = 0; i < this.driftSmoke.pool.length; i++)
        {
            const puff = this.driftSmoke.pool[i]
            if(!puff.active)
                continue
            puff.age += dt
            if(puff.age >= puff.life)
            {
                puff.active = false
                continue
            }
            const t = puff.age / puff.life
            puff.x += puff.vx * dt
            puff.y += puff.vy * dt
            puff.z += puff.vz * dt
            const s = (puff.startScale + t * 1.35) * (1 - t * 0.35)
            this._smokePos.set(puff.x, puff.y, puff.z)
            this._smokeScale.setScalar(s)
            this._smokeMatrix.compose(this._smokePos, this._smokeQuat, this._smokeScale)
            this.driftSmoke.mesh.setMatrixAt(activeIdx, this._smokeMatrix)
            activeIdx++
        }

        this.driftSmoke.activeCount = activeIdx
        this.driftSmoke.mesh.count = activeIdx
        this.driftSmoke.mesh.visible = activeIdx > 0
        if(activeIdx > 0)
            this.driftSmoke.mesh.instanceMatrix.needsUpdate = true
    }

    setScreenPosition()
    {
        this.screenPosition = new THREE.Vector2(0, 0)
    }

    update()
    {
        const physicalVehicle = this.game.physicalVehicle
        const dt = Math.min(this.game.ticker.deltaScaled || 0.016, 0.05)
        
        // Chassis + subtle visual cornering lean / pitch
        this.parts.chassis.position.copy(physicalVehicle.position)
        this.parts.chassis.quaternion.copy(physicalVehicle.quaternion)

        if(!this.game.quality?.reducedMotion && physicalVehicle.wheels.inContactCount >= 2)
        {
            const speedWeight = clamp(physicalVehicle.xzSpeed / 18, 0, 1)
            const targetRoll = (this.game.player.steering || 0) * speedWeight * 0.048
            const targetPitch = (this.game.player.braking ? 0.022 : 0) - (this.game.player.accelerating || 0) * 0.014
            this._tiltEuler.x += (targetRoll - this._tiltEuler.x) * Math.min(1, dt * 10)
            this._tiltEuler.z += (targetPitch - this._tiltEuler.z) * Math.min(1, dt * 10)
            this._tiltQuat.setFromEuler(this._tiltEuler)
            this.parts.chassis.quaternion.multiply(this._tiltQuat)
        }
        
        // Wheels
        const targetVisualSteer = physicalVehicle.currentSteer ?? (this.game.player.steering * physicalVehicle.steeringAmplitude)
        this.wheels.steering += (targetVisualSteer - this.wheels.steering) * dt * 18

        const wheelsRotation = (physicalVehicle.forwardSpeed) / physicalVehicle.wheels.settings.radius * 0.006
        const rearDriftIntensity = physicalVehicle.isDrifting ? (1 + (physicalVehicle.driftIntensity || 0) * 1.1) : 1

        for(let i = 0; i < 4; i++)
        {
            const visualWheel = this.wheels.items[i]
            const physicalWheel = physicalVehicle.wheels.items[i]

            if(!this.game.inputs.actions.get('brake').active || this.game.inputs.actions.get('forward').active || this.game.inputs.actions.get('backward').active)
            {
                if(i === 0 || i === 2)
                    visualWheel.cylinder.rotation.z += wheelsRotation
                else
                    visualWheel.cylinder.rotation.z -= wheelsRotation
            }

            if(i === 0)
                visualWheel.container.rotation.y = Math.PI + this.wheels.steering

            if(i === 1)
                visualWheel.container.rotation.y = this.wheels.steering
  
            const suspensionLength = physicalWheel.suspensionLength
            let wheelY = physicalWheel.basePosition.y - suspensionLength
            wheelY = Math.min(wheelY, -0.5)

            visualWheel.container.position.x = physicalWheel.basePosition.x
            visualWheel.container.position.y += (wheelY - visualWheel.container.position.y) * 25 * dt
            visualWheel.container.position.z = physicalWheel.basePosition.z

            if(visualWheel.suspension)
            {
                const suspensionScale = Math.abs(visualWheel.container.position.y) - 0.5
                visualWheel.suspension.scale.y = suspensionScale
            }

            // Ground tracks (boosted rear marks during drift)
            visualWheel.groundTrack.update(
                physicalWheel.contactPoint,
                physicalWheel.inContact,
                i >= 2 ? rearDriftIntensity : 1
            )
        }

        // Main ground track & drift smoke
        this.mainGroundTrack.update(physicalVehicle.position, physicalVehicle.position.y < 1.5)
        this.updateDriftSmoke(dt, physicalVehicle)

        // Antenna
        if(this.antenna)
        {
            const angle = Math.atan2(this.antenna.target.x - physicalVehicle.position.x, this.antenna.target.z - physicalVehicle.position.z)
            this.antenna.object.rotation.y = angle - this.parts.chassis.rotation.y
            this.antenna.headReference.getWorldPosition(this.antenna.head.position)
            this.antenna.head.lookAt(this.antenna.target)

            const antennaTargetDistance = this.antenna.target.distanceTo(physicalVehicle.position)
            
            const antennaRotationSpeed = remapClamp(antennaTargetDistance, 50, 5, 1, 10)
            this.antenna.headAxle.rotation.z += dt * antennaRotationSpeed
        }

        // Stop/back lights (lit for brake OR handbrake)
        if(this.game.player.braking || this.game.player.handbraking)
        {
            if(this.parts.stopLights)
                this.parts.stopLights.visible = true

            if(this.parts.backLights)
            {
                this.parts.backLights.visible = true
                this.parts.backLights.material = this.game.materials.getFromName('emissiveOrangeRadialGradient')
            }
        }
        else
        {
            if(this.parts.stopLights)
                this.parts.stopLights.visible = false

            if(this.parts.backLights)
            {
                // Backward
                if(this.game.player.accelerating < 0)
                {
                    this.parts.backLights.visible = true
                    this.parts.backLights.material = this.backLights.material
                }
                // Backward
                else
                {
                    this.parts.backLights.visible = false
                }
            }
        }

        // Boost trails
        const trailAlpha = physicalVehicle.goingForward && this.game.player.boosting && this.game.player.accelerating > 0 ? 1 : 0
        this.boostTrails.leftReference.getWorldPosition(this.boostTrails.left.position)
        this.boostTrails.left.alpha = trailAlpha
        this.boostTrails.rightReference.getWorldPosition(this.boostTrails.right.position)
        this.boostTrails.right.alpha = trailAlpha

        // Boost animation
        this.boostAnimation.mix += (this.game.player.boosting ? 1 : - 1) * this.game.ticker.deltaScaled * this.boostAnimation.speed
        this.boostAnimation.mix = clamp(this.boostAnimation.mix, 0, 1)
        // this.boostAnimation.mixUniform.value = remapClamp(this.boostAnimation.mix, 0, 0.2, 0, 1)
        this.boostAnimation.mixUniform.value = 1 - Math.pow(1 - this.boostAnimation.mix, 7)
        if(this.parts.energy)
        {
            this.parts.cell1.position.y = remapClamp(this.boostAnimation.mix, 0, 0.6, 0.2, 0)
            this.parts.cell3.position.y = remapClamp(this.boostAnimation.mix, 0.2, 0.8, 0.2, 0)
            this.parts.cell2.position.y = remapClamp(this.boostAnimation.mix, 0.4, 1, 0.2, 0)
        }

        // Screen position
        const vector = this._screenVec
        vector.setFromMatrixPosition(this.parts.chassis.matrixWorld)
        vector.project(this.game.view.camera)

        this.screenPosition.x = (vector.x * 0.5 + 0.5)
        this.screenPosition.y = (vector.y * -0.5 + 0.5)
    }
}