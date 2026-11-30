import * as THREE from 'three/webgpu'
import { Game } from '../Game.js'
import { Events } from '../Events.js'
import { clamp, lerp, remapClamp, smallestAngle } from '../utilities/maths.js'

export class PhysicsVehicle
{
    constructor()
    {
        this.game = Game.getInstance()

        this.events = new Events()

        this.steeringAmplitude = 0.52
        this.engineForceAmplitude = 320
        this.boostMultiplier = 2.0
        this.topSpeed = 14
        this.topSpeedBoost = 38
        this.brakeAmplitude = 38
        this.idleBrake = 0.08
        this.reverseBrake = 0.48

        this.isDrifting = false
        this.driftIntensity = 0
        this.driftSlipRatio = 0

        this.sideward = new THREE.Vector3(0, 0, 1)
        this.upward = new THREE.Vector3(0, 1, 0)
        this.forward = new THREE.Vector3(1, 0, 0)
        this.position = new THREE.Vector3(0, 4, 0)
        this.quaternion = new THREE.Quaternion()
        this.velocity = new THREE.Vector3()
        this.direction = this.forward.clone()
        this.speed = 0
        this.xzSpeed = 0
        this.forwardRatio = 1
        this.goingForward = true
        this.forwardSpeed = 0

        this._tmpPosition = new THREE.Vector3()
        this._tmpEuler = new THREE.Euler()
        this._tmpTorque = new THREE.Vector3()
        this._worldUp = new THREE.Vector3(0, 1, 0)

        this.suspensionsHeights = {
            low: 0.88,
            mid: 1.23,
            high: 1.63
        }
        this.suspensionsStiffness = {
            low: 20,
            mid: 30,
            high: 40
        }

        if(this.game.debug.active)
        {
            this.debugPanel = this.game.physics.debugPanel.addFolder({
                title: 'Vehicle',
                expanded: true,
            })

            this.debugPanel.addBinding(this, 'steeringAmplitude', { min: 0, max: Math.PI * 0.5, step: 0.01 })
            this.debugPanel.addBinding(this, 'engineForceAmplitude', { min: 50, max: 600, step: 5 })
            this.debugPanel.addBinding(this, 'boostMultiplier', { min: 1, max: 5, step: 0.01 })
            this.debugPanel.addBinding(this, 'topSpeed', { min: 0, max: 40, step: 0.5 })
            this.debugPanel.addBinding(this, 'topSpeedBoost', { min: 0, max: 60, step: 0.5 })
            this.debugPanel.addBinding(this, 'brakeAmplitude', { min: 0, max: 200, step: 0.5 })
            this.debugPanel.addBinding(this, 'idleBrake', { min: 0, max: 1, step: 0.005 })
            this.debugPanel.addBinding(this, 'reverseBrake', { min: 0, max: 1, step: 0.005 })
        }

        this.setChassis()
        this.controller = this.game.physics.world.createVehicleController(this.chassis.physical.body)
        this.setWheels()
        this.setStop()
        this.setUpsideDown()
        this.setStuck()
        this.setFlip()

        this.game.ticker.events.on('tick', () =>
        {
            this.updatePrePhysics()
        }, 2)
        this.game.ticker.events.on('tick', () =>
        {
            this.updatePostPhysics()
        }, 5)
    }

    setChassis()
    {
        this.chassis = {}
        const object = this.game.objects.add(null, {
            type: 'dynamic',
            position: this.position,
            friction: 0.4,
            rotation: new THREE.Quaternion().setFromAxisAngle(new THREE.Euler(0, 1, 0), 0),
            colliders: [
                { shape: 'cuboid', mass: 2.5, parameters: [ 1.3, 0.4, 0.85 ], position: { x: 0, y: -0.1, z: 0 }, centerOfMass: { x: 0, y: -0.5, z: 0 } },
                { shape: 'cuboid', mass: 0, parameters: [ 0.5, 0.15, 0.65 ], position: { x: 0, y: 0.4, z: 0 } },
                { shape: 'cuboid', mass: 0, parameters: [ 1.5, 0.5, 0.9 ], position: { x: 0.1, y: -0.2, z: 0 }, category: 'bumper' },
            ],
            canSleep: false,
            waterGravityMultiplier: 0,
            onCollision: (force, position) =>
            {
                this.game.audio.groups.get('hitDefault').playRandomNext(force, position)
            }
        })
        this.chassis.physical = object.physical
        this.chassis.mass = this.chassis.physical.body.mass()
    }

    setWheels()
    {
        this.wheels = {}
        this.wheels.inContactCount = 0
        this.wheels.justTouchedCount = 0
        this.wheels.items = []

        for(let i = 0; i < 4; i++)
        {
            const wheel = {}

            wheel.inContact = false
            wheel.contactPoint = null
            wheel.suspensionLength = null
            wheel.suspensionState = 'low'
            wheel.lastTouchTime = this.game.ticker.elapsed

            this.controller.addWheel(new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), 1, 1)

            wheel.basePosition = new THREE.Vector3()
            this.wheels.items.push(wheel)
        }

        this.wheels.settings = {
            offset: { x: 0.90, y: 0, z: 0.75 },
            radius: 0.4,
            directionCs: { x: 0, y: -1, z: 0 },
            axleCs: { x: 0, y: 0, z: 1 },
            frictionSlip: 0.94,
            maxSuspensionForce: 150,
            maxSuspensionTravel: 2,
            sideFrictionStiffness: 3.1,
            suspensionCompression: 10,
            suspensionRelaxation: 2.7,
            suspensionStiffness: 25,
        }

        this.wheels.updateSettings = () =>
        {
            this.wheels.perimeter = this.wheels.settings.radius * Math.PI * 2

            const wheelsPositions = [
                new THREE.Vector3(  this.wheels.settings.offset.x, this.wheels.settings.offset.y,   this.wheels.settings.offset.z),
                new THREE.Vector3(  this.wheels.settings.offset.x, this.wheels.settings.offset.y, - this.wheels.settings.offset.z),
                new THREE.Vector3(- this.wheels.settings.offset.x, this.wheels.settings.offset.y,   this.wheels.settings.offset.z),
                new THREE.Vector3(- this.wheels.settings.offset.x, this.wheels.settings.offset.y, - this.wheels.settings.offset.z),
            ]

            let i = 0
            for(const wheel of this.wheels.items)
            {
                wheel.basePosition.copy(wheelsPositions[i])

                this.controller.setWheelDirectionCs(i, this.wheels.settings.directionCs)
                this.controller.setWheelAxleCs(i, this.wheels.settings.axleCs)
                this.controller.setWheelRadius(i, this.wheels.settings.radius)
                this.controller.setWheelChassisConnectionPointCs(i, wheel.basePosition)
                this.controller.setWheelFrictionSlip(i, this.wheels.settings.frictionSlip)
                this.controller.setWheelMaxSuspensionForce(i, this.wheels.settings.maxSuspensionForce)
                this.controller.setWheelMaxSuspensionTravel(i, this.wheels.settings.maxSuspensionTravel)
                this.controller.setWheelSideFrictionStiffness(i, this.wheels.settings.sideFrictionStiffness)
                this.controller.setWheelSuspensionCompression(i, this.wheels.settings.suspensionCompression)
                this.controller.setWheelSuspensionRelaxation(i, this.wheels.settings.suspensionRelaxation)

                i++
            }
        }

        this.wheels.updateSettings()
    }

    setStop()
    {
        this.stop = {}
        this.stop.active = true
        this.stop.lowThreshold = 0.04
        this.stop.highThreshold = 0.7

        this.stop.test = () =>
        {
            if(this.speed < this.stop.lowThreshold)
            {
                if(!this.stop.active)
                {
                    this.stop.active = true
                    this.events.trigger('stop')
                }
            }
            else if(this.speed > this.stop.highThreshold)
            {
                if(this.stop.active)
                {
                    this.stop.active = false
                    this.events.trigger('start')
                }
            }
        }
    }

    setUpsideDown()
    {
        this.upsideDown = {}
        this.upsideDown.active = false
        this.upsideDown.ratio = 0
        this.upsideDown.threshold = 0.3

        this.upsideDown.test = () =>
        {
            this.upsideDown.ratio = this.upward.dot(this._worldUp) * -0.5 + 0.5

            if(this.upsideDown.ratio > this.upsideDown.threshold)
            {
                if(!this.upsideDown.active)
                {
                    this.upsideDown.active = true
                    this.events.trigger('upsideDown', [ this.upsideDown.ratio ])
                }
            }
            else
            {
                if(this.upsideDown.active)
                {
                    this.upsideDown.active = false
                    this.events.trigger('rightSideUp')
                }
            }
        }
    }

    setStuck()
    {
        this.stuck = {}
        this.stuck.durationTest = 3
        this.stuck.durationSaved = 0
        this.stuck.savedItems = []
        this.stuck.distance = 0
        this.stuck.distanceThreshold = 0.5
        this.stuck.active = false

        this.stuck.accumulate = (traveled, time) =>
        {
            this.stuck.savedItems.unshift([traveled, time])
            this.stuck.distance = 0
            this.stuck.durationSaved = 0

            for(let i = 0; i < this.stuck.savedItems.length; i++)
            {
                const item = this.stuck.savedItems[i]

                if(this.stuck.durationSaved >= this.stuck.durationTest)
                {
                    this.stuck.savedItems.splice(i)
                    break
                }
                else
                {
                    this.stuck.distance += item[0]
                    this.stuck.durationSaved += item[1]
                }
            }
        }

        this.stuck.test = () =>
        {
            if(this.stuck.durationSaved >= this.stuck.durationTest && this.stuck.distance < this.stuck.distanceThreshold)
            {
                if(!this.stuck.active)
                {
                    this.stuck.active = true
                    this.events.trigger('stuck')
                }
            }
            else
            {
                if(this.stuck.active)
                {
                    this.stuck.active = false
                    this.events.trigger('unstuck')
                }
            }
        }
    }

    setFlip()
    {
        this.flip = {}
        this.flip.force = 5
        let inAir = false
        let previousXAngle = 0
        let accumulatedXAngle = 0
        let previousZAngle = 0
        let accumulatedZAngle = 0

        this.flip.test = () =>
        {
            if(this.wheels.inContactCount === 0)
            {
                if(!inAir)
                {
                    inAir = true
                    previousXAngle = this.xRotation
                    accumulatedXAngle = 0
                    previousZAngle = this.zRotation
                    accumulatedZAngle = 0
                }
            }

            if(this.wheels.inContactCount >= 4)
            {
                if(inAir)
                {
                    inAir = false
                    if(Math.abs(accumulatedXAngle) < 1 && Math.abs(accumulatedZAngle) > 5)
                        this.events.trigger('flip', [ Math.sign(accumulatedZAngle) ])
                }
            }
            else if(inAir)
            {
                accumulatedXAngle += smallestAngle(previousXAngle, this.xRotation)
                previousXAngle = this.xRotation
                accumulatedZAngle += smallestAngle(previousZAngle, this.zRotation)
                previousZAngle = this.zRotation
            }
        }

        this.flip.jump = () =>
        {
            accumulatedXAngle = 0
            accumulatedZAngle = 0

            const up = this._worldUp
            const sidewardDot = up.dot(this.sideward)
            const forwardDot = up.dot(this.forward)
            const upwardDot = up.dot(this.upward)

            const sidewardAbsolute = Math.abs(sidewardDot)
            const forwardAbsolute = Math.abs(forwardDot)
            const upwardAbsolute = Math.abs(upwardDot)

            const impulse = { x: 0, y: this.flip.force * this.chassis.mass, z: 0 }
            this.chassis.physical.body.applyImpulse(impulse)

            if(upwardAbsolute > sidewardAbsolute && upwardAbsolute > forwardAbsolute)
            {
                this._tmpTorque.set(0.8 * this.chassis.mass, 0, 0)
            }
            else
            {
                this._tmpTorque.set(sidewardDot * 0.4 * this.chassis.mass, 0, -forwardDot * 0.8 * this.chassis.mass)
            }
            this._tmpTorque.applyQuaternion(this.chassis.physical.body.rotation())
            this.chassis.physical.body.applyTorqueImpulse(this._tmpTorque)
        }
    }

    moveTo(position, rotation = 0)
    {
        const quaternion = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotation)
        this.chassis.physical.body.setTranslation(position)
        this.chassis.physical.body.setRotation(quaternion)
        this.chassis.physical.body.setLinvel({ x: 0, y: 0, z: 0 })
        this.chassis.physical.body.setAngvel({ x: 0, y: 0, z: 0 })

        this.position.copy(position)
        this.isDrifting = false
        this.driftIntensity = 0
        this.driftSlipRatio = 0
    }

    updatePrePhysics()
    {
        const dt = Math.min(this.game.ticker.deltaScaled || 0.016, 0.08)
        const player = this.game.player
        const accelerating = player.accelerating
        const steeringInput = player.steering
        const boosting = player.boosting
        const braking = player.braking
        const handbrakeRequested = Boolean(player.drifting)

        const canDrift = handbrakeRequested && this.xzSpeed > 3.5 && this.wheels.inContactCount >= 2
        this.isDrifting = canDrift
        this.driftIntensity = lerp(this.driftIntensity, canDrift ? 1 : 0, clamp(dt * (canDrift ? 12 : 5), 0, 1))

        // Progressive engine torque curve with controlled drift momentum maintenance
        const topSpeed = lerp(this.topSpeed, this.topSpeedBoost, boosting)
        const overflowSpeed = Math.max(0, this.speed - topSpeed)
        const lowSpeedTorqueBoost = remapClamp(this.xzSpeed, 0, 6, 1.18, 1.0)
        let engineForce =
            accelerating *
            (1 + boosting * this.boostMultiplier) *
            lowSpeedTorqueBoost *
            this.engineForceAmplitude /
            (1 + overflowSpeed * 0.85) *
            dt

        // Brake & Reverse modulation
        let frontBrake = braking
        let rearBrake = braking

        if(canDrift)
        {
            // Handbrake bites rear wheels slightly when straight, lighter during steered drift slide
            const steerMag = Math.abs(steeringInput)
            frontBrake = Math.max(braking, 0.04)
            rearBrake = Math.max(braking, lerp(0.75, 0.28, steerMag))
            if(Math.abs(accelerating) > 0.1)
                engineForce *= lerp(1.0, 0.86, steerMag)
        }
        else if(!braking && Math.abs(accelerating) < 0.08)
        {
            frontBrake = this.idleBrake
            rearBrake = this.idleBrake
        }

        if(
            this.speed > 0.6 &&
            (
                (accelerating > 0.1 && !this.goingForward) ||
                (accelerating < -0.1 && this.goingForward)
            )
        )
        {
            frontBrake = this.reverseBrake
            rearBrake = this.reverseBrake
            engineForce = 0
        }

        frontBrake *= this.brakeAmplitude * dt
        rearBrake *= this.brakeAmplitude * dt

        // Speed-sensitive steering (sharper low speed + subtle boost during drift)
        const baseSteerMax = lerp(this.steeringAmplitude, 0.28, clamp(this.xzSpeed / 28, 0, 1))
        const driftSteerBonus = this.driftIntensity * 0.12
        const steer = steeringInput * (baseSteerMax + driftSteerBonus)

        this.controller.setWheelSteering(0, steer)
        this.controller.setWheelSteering(1, steer)

        for(let i = 0; i < 4; i++)
        {
            const isFront = i < 2
            this.controller.setWheelBrake(i, isFront ? frontBrake : rearBrake)
            this.controller.setWheelEngineForce(i, engineForce)
            this.controller.setWheelSuspensionRestLength(i, this.suspensionsHeights[player.suspensions[i]])
            this.controller.setWheelSuspensionStiffness(i, this.suspensionsStiffness[player.suspensions[i]])

            // Surface friction & handbrake rear lateral slip modulation
            const groundObject = this.controller.wheelGroundObject(i)
            let onIce = false
            let iceRatio = 0
            if(groundObject && this.game.world.waterSurface)
            {
                onIce = groundObject.parent() === this.game.world.waterSurface.ice.physical.body
                iceRatio = this.game.world.waterSurface.iceRatio.value
            }

            const baseSlip = onIce ? lerp(this.wheels.settings.frictionSlip, 0.06, iceRatio) : this.wheels.settings.frictionSlip
            const driftSlip = isFront ? baseSlip : lerp(baseSlip, 0.56, this.driftIntensity)
            this.controller.setWheelFrictionSlip(i, driftSlip)

            const baseSideStiff = this.wheels.settings.sideFrictionStiffness
            const sideStiff = isFront
                ? lerp(baseSideStiff, baseSideStiff * 0.88, this.driftIntensity)
                : lerp(baseSideStiff, 1.05, this.driftIntensity)
            this.controller.setWheelSideFrictionStiffness(i, sideStiff)
        }

        // Controlled oversteer yaw assist while drifting + spinout guard
        const body = this.chassis.physical.body
        if(this.driftIntensity > 0.08 && Math.abs(steeringInput) > 0.05 && this.wheels.inContactCount >= 2)
        {
            const speedScale = clamp(this.xzSpeed / 14, 0.2, 1.15)
            const yawAssist = steeringInput * this.driftIntensity * speedScale * 0.92 * this.chassis.mass * dt
            this._tmpTorque.set(0, yawAssist, 0)
            body.applyTorqueImpulse(this._tmpTorque, true)
        }

        // Damp excessive angular spin when sliding or recovering traction
        const angVel = body.angvel()
        const maxYawRate = canDrift ? 2.85 : 2.35
        if(Math.abs(angVel.y) > maxYawRate)
        {
            body.setAngvel({
                x: angVel.x,
                y: clamp(angVel.y, -maxYawRate, maxYawRate),
                z: angVel.z
            }, true)
        }

        const delta = this.game.quality.level === 1 ? 1 / 60 : Math.min(1 / 60, this.game.ticker.deltaAverage)
        this.controller.updateVehicle(delta)
    }

    updatePostPhysics()
    {
        const dt = Math.max(0.0001, this.game.ticker.deltaScaled)
        const trans = this.chassis.physical.body.translation()
        this._tmpPosition.set(trans.x, trans.y, trans.z)

        this.velocity.subVectors(this._tmpPosition, this.position)
        if(this.velocity.lengthSq() > 1e-8)
            this.direction.copy(this.velocity).normalize()
        else
            this.direction.copy(this.forward)

        this.position.copy(this._tmpPosition)
        this.quaternion.copy(this.chassis.physical.body.rotation())
        this.sideward.set(0, 0, 1).applyQuaternion(this.quaternion)
        this.upward.set(0, 1, 0).applyQuaternion(this.quaternion)
        this.forward.set(1, 0, 0).applyQuaternion(this.quaternion)

        this.speed = this.velocity.length() / dt
        this.xzSpeed = Math.hypot(this.velocity.x, this.velocity.z) / dt
        this.forwardRatio = this.direction.dot(this.forward)
        this.goingForward = this.forwardRatio > 0.5
        this.forwardSpeed = this.speed * this.forwardRatio

        // Compute true lateral slip ratio for smoke/tracks/camera cues
        const lateralAlignment = Math.abs(this.direction.dot(this.sideward))
        const targetSlip = clamp(
            (this.driftIntensity * 0.72 + lateralAlignment * 0.85) * clamp(this.xzSpeed / 8, 0, 1),
            0,
            1
        )
        this.driftSlipRatio = lerp(this.driftSlipRatio, this.wheels.inContactCount >= 2 ? targetSlip : 0, clamp(dt * 12, 0, 1))

        this._tmpEuler.setFromQuaternion(this.quaternion, 'XYZ')
        this.xRotation = this._tmpEuler.x
        this._tmpEuler.setFromQuaternion(this.quaternion, 'YXZ')
        this.yRotation = this._tmpEuler.y
        this._tmpEuler.setFromQuaternion(this.quaternion, 'ZYX')
        this.zRotation = this._tmpEuler.z

        if(Math.abs(this.game.player.accelerating) > 0.5)
            this.stuck.accumulate(this.velocity.length(), dt)

        let inContactCount = 0
        for(let i = 0; i < 4; i++)
        {
            const wheel = this.wheels.items[i]
            const inContact = this.controller.wheelIsInContact(i)

            if(inContact && !wheel.inContact)
                wheel.lastTouchTime = this.game.ticker.elapsed

            wheel.inContact = inContact
            wheel.contactPoint = this.controller.wheelContactPoint(i)
            wheel.suspensionLength = this.controller.wheelSuspensionLength(i)

            if(wheel.inContact)
                inContactCount++
        }

        let justTouchedCount = 0
        if(inContactCount > this.wheels.inContactCount)
        {
            for(const wheel of this.wheels.items)
            {
                if(wheel.lastTouchTime > this.game.ticker.elapsed - 0.2)
                    justTouchedCount++
            }
        }

        this.wheels.inContactCount = inContactCount
        this.wheels.justTouchedCount = justTouchedCount

        this.stop.test()
        this.upsideDown.test()
        this.stuck.test()
        this.flip.test()
    }

    activate()
    {
        this.chassis.physical.body.setLinvel({ x: 0, y: 0, z: 0 })
        this.chassis.physical.body.setAngvel({ x: 0, y: 0, z: 0 })
        this.chassis.physical.body.setEnabled(true)
    }

    deactivate()
    {
        this.chassis.physical.body.setEnabled(false)
    }
}