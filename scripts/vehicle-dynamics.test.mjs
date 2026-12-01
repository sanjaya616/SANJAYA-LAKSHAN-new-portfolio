import test from 'node:test'
import assert from 'node:assert/strict'

import {
    smallestAngle,
    dampExp,
    computeProgressiveSteering,
    computeDriftDynamics,
    computeChaseCameraPose
} from '../sources/Game/utilities/vehicleDynamics.js'

test('smallestAngle handles -PI / +PI wraparound cleanly', () =>
{
    const delta = smallestAngle(Math.PI - 0.1, -Math.PI + 0.1)
    assert.ok(Math.abs(delta - 0.2) < 1e-6, `Expected ~0.2 rad, got ${delta}`)

    const reverseDelta = smallestAngle(-Math.PI + 0.15, Math.PI - 0.15)
    assert.ok(Math.abs(reverseDelta + 0.3) < 1e-6, `Expected ~-0.3 rad, got ${reverseDelta}`)
})

test('dampExp is frame-rate independent across split time steps', () =>
{
    const rate = 8
    const singleStep = dampExp(0, 10, rate, 0.032)
    const halfA = dampExp(0, 10, rate, 0.016)
    const twoSteps = dampExp(halfA, 10, rate, 0.016)

    assert.ok(Math.abs(singleStep - twoSteps) < 1e-9, `Expected ${singleStep} ≈ ${twoSteps}`)
    assert.ok(twoSteps > 0 && twoSteps < 10)
})

test('computeProgressiveSteering lowers max lock at high speed and centers quickly', () =>
{
    let lowSpeedSteer = 0
    let highSpeedSteer = 0
    for(let i = 0; i < 60; i++)
    {
        lowSpeedSteer = computeProgressiveSteering({
            currentSteer: lowSpeedSteer,
            steerInput: 1,
            forwardSpeed: 4,
            dt: 0.016
        })
        highSpeedSteer = computeProgressiveSteering({
            currentSteer: highSpeedSteer,
            steerInput: 1,
            forwardSpeed: 30,
            dt: 0.016
        })
    }

    assert.ok(lowSpeedSteer > highSpeedSteer + 0.12, `Expected low-speed lock (${lowSpeedSteer}) > high-speed lock (${highSpeedSteer})`)
    assert.ok(highSpeedSteer <= 0.31, `Expected high-speed steer <= 0.31, got ${highSpeedSteer}`)

    // Releasing steering returns cleanly toward zero faster than initial turn-in
    const released = computeProgressiveSteering({
        currentSteer: lowSpeedSteer,
        steerInput: 0,
        forwardSpeed: 10,
        dt: 0.05
    })
    assert.ok(released < lowSpeedSteer * 0.65 && released >= 0)
})

test('computeDriftDynamics lowers rear lateral grip, adds yaw turn-in, clamps spinouts, and recovers smoothly', () =>
{
    const drift = computeDriftDynamics({
        handbrake: 1,
        currentSlipFactor: 1.0,
        xzSpeed: 16,
        sideSpeed: 5.5,
        steerInput: 1,
        steering: 0.35,
        isGrounded: true,
        angularVelY: 6.0, // overshoot angular velocity
        dt: 0.05
    })

    assert.equal(drift.isDrifting, true)
    assert.ok(drift.lateralGripFactor < 0.9, `Expected reduced grip factor < 0.9, got ${drift.lateralGripFactor}`)
    assert.ok(drift.sideFrictionStiffness < 2.8, `Expected lower rear friction stiffness, got ${drift.sideFrictionStiffness}`)
    assert.ok(drift.yawTorqueImpulse > 0, 'Expected positive yaw turn-in torque while drifting with steer > 0')
    assert.ok(Math.abs(drift.angularYClamp) <= 2.55, `Expected angular velocity clamp <= 2.55, got ${drift.angularYClamp}`)
    assert.ok(drift.driftIntensity > 0.25 && drift.driftIntensity <= 1)

    // Smooth recovery after releasing handbrake (no instant snap to 1.0)
    const recoveredStep1 = computeDriftDynamics({
        handbrake: 0,
        currentSlipFactor: drift.lateralGripFactor,
        xzSpeed: 14,
        sideSpeed: 1.2,
        steerInput: 0,
        steering: 0,
        isGrounded: true,
        angularVelY: 0.3,
        dt: 0.032
    })
    assert.ok(recoveredStep1.lateralGripFactor > drift.lateralGripFactor)
    assert.ok(recoveredStep1.lateralGripFactor < 1.0, 'Expected progressive grip recovery without instant snap')
})

test('computeChaseCameraPose positions camera strictly behind vehicle forward vector without reversing flips', () =>
{
    const pose = computeChaseCameraPose({
        vehPos: { x: 10, y: 0, z: 20 },
        vehForward: { x: 1, y: 0, z: 0 }, // facing +X
        prevAzimuth: Math.atan2(-1, 0),
        forwardSpeed: 12,
        speed: 12,
        isBoosting: false,
        steering: 0,
        zoomRatio: 0.6,
        dt: 0.016
    })

    // Camera should sit behind (-X direction relative to car) and above
    assert.ok(pose.cameraPos.x < 10, `Expected camera behind +X car (x < 10), got ${pose.cameraPos.x}`)
    assert.ok(pose.cameraPos.y > 3, `Expected elevated camera height, got ${pose.cameraPos.y}`)
    assert.ok(pose.lookTarget.x > 10, `Expected forward look-ahead > 10, got ${pose.lookTarget.x}`)

    // Reversing should maintain stable trailing azimuth rather than snapping 180 degrees
    const reversePose = computeChaseCameraPose({
        vehPos: { x: 10, y: 0, z: 20 },
        vehForward: { x: 1, y: 0, z: 0 },
        prevAzimuth: pose.azimuth,
        forwardSpeed: -6,
        speed: 6,
        isBoosting: false,
        steering: 0,
        zoomRatio: 0.6,
        dt: 0.016
    })
    assert.ok(Math.abs(smallestAngle(pose.azimuth, reversePose.azimuth)) < 0.05)
})
