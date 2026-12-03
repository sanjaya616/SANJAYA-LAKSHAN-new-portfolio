import test from 'node:test'
import assert from 'node:assert/strict'

import {
    DRIFT_CONFIG,
    CAMERA_CONFIG,
    smallestAngle,
    dampExp,
    computeProgressiveSteering,
    computeDriftDynamics,
    computeDriftMetrics,
    computeCameraFov,
    computeChaseCameraPose
} from '../sources/Game/utilities/vehicleDynamics.js'

test('DRIFT_CONFIG and CAMERA_CONFIG expose sane driving constants', () =>
{
    assert.ok(DRIFT_CONFIG.frontSlipBoost > 1)
    assert.ok(DRIFT_CONFIG.rearSlipMin < 0.6)
    assert.ok(DRIFT_CONFIG.nitroGainPerSec > 0)
    assert.ok(CAMERA_CONFIG.chaseMinDist < CAMERA_CONFIG.chaseMaxDist)
    assert.ok(CAMERA_CONFIG.fpFovBase > CAMERA_CONFIG.chaseFovBase)
})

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

test('computeDriftDynamics lowers rear lateral grip while keeping front bite, prevents spinouts, and recovers smoothly', () =>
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
    assert.ok(drift.frontGripFactor > 1.0, `Expected front bite > 1.0, got ${drift.frontGripFactor}`)
    assert.ok(drift.lateralGripFactor < 0.9, `Expected reduced rear grip factor < 0.9, got ${drift.lateralGripFactor}`)
    assert.ok(drift.sideFrictionStiffness < 2.8, `Expected lower rear friction stiffness, got ${drift.sideFrictionStiffness}`)
    assert.ok(drift.yawTorqueImpulse > 0, 'Expected positive yaw turn-in torque while drifting with steer > 0')
    assert.ok(Math.abs(drift.angularYClamp) <= DRIFT_CONFIG.maxYawRate, `Expected angular velocity clamp <= ${DRIFT_CONFIG.maxYawRate}, got ${drift.angularYClamp}`)
    assert.ok(drift.driftIntensity > 0.25 && drift.driftIntensity <= 1)
    assert.ok(drift.nitroGain > 0, 'Expected active drift to accrue nitro energy')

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

test('computeDriftMetrics computes drift angle, escalating combo multiplier, and score points', () =>
{
    const m1 = computeDriftMetrics({
        sideSpeed: 7,
        forwardSpeed: 14,
        driftIntensity: 0.8,
        isDrifting: true,
        currentCombo: 1,
        activeComboTime: 0.5,
        dt: 0.1
    })
    assert.ok(Math.abs(m1.driftAngleDeg - 26.565) < 0.2)
    assert.equal(m1.nextCombo, 1)
    assert.ok(m1.pointsEarned > 0)
    assert.ok(m1.nitroGain > 0)

    const mHighCombo = computeDriftMetrics({
        sideSpeed: 7,
        forwardSpeed: 14,
        driftIntensity: 0.8,
        isDrifting: true,
        currentCombo: 3,
        activeComboTime: 4.5,
        dt: 0.1
    })
    assert.ok(mHighCombo.nextCombo >= 4 && mHighCombo.nextCombo <= 5)
    assert.ok(mHighCombo.pointsEarned > m1.pointsEarned * 2)
})

test('computeChaseCameraPose positions camera strictly behind vehicle forward vector, supports lookBack, and avoids reverse flips', () =>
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

    // Holding Look Back orbits ahead (+X) of vehicle facing +X
    let backPose = pose
    for(let i = 0; i < 30; i++)
    {
        backPose = computeChaseCameraPose({
            vehPos: { x: 10, y: 0, z: 20 },
            vehForward: { x: 1, y: 0, z: 0 },
            prevAzimuth: backPose.azimuth,
            forwardSpeed: 10,
            speed: 10,
            lookBack: true,
            zoomRatio: 0.6,
            dt: 0.05
        })
    }
    assert.ok(backPose.cameraPos.x > 10, `Expected lookBack camera ahead (+X) of car, got ${backPose.cameraPos.x}`)
})

test('computeCameraFov scales with speed and boost across camera modes', () =>
{
    const baseChase = computeCameraFov({ mode: 'chase', speed: 0, isBoosting: false })
    const boostChase = computeCameraFov({ mode: 'chase', speed: 28, isBoosting: true })
    const baseFp = computeCameraFov({ mode: 'firstPerson', speed: 0, isBoosting: false })

    assert.ok(boostChase > baseChase + 3)
    assert.ok(baseFp > baseChase + 20)
})

test('computeDriftDynamics sustains hysteresis above exitAngleDeg and awards completionNitroBurst on clean exit', () =>
{
    // Above exitAngleDeg (8 deg) -> stays drifting even without handbrake
    const held = computeDriftDynamics({
        handbrake: 0,
        currentSlipFactor: 0.55,
        xzSpeed: 12,
        sideSpeed: 2.6, // atan2(2.6, 12) = 12.2 deg >= 8 deg
        wasDrifting: true,
        lowSlipTimer: 0,
        dt: 0.05
    })
    assert.equal(held.isDrifting, true)
    assert.equal(held.completedNitroBurst, 0)

    // Below exitAngleDeg (8 deg) -> holds briefly then exits cleanly with Nitro burst
    const holdGrace = computeDriftDynamics({
        handbrake: 0,
        currentSlipFactor: 0.92,
        xzSpeed: 12,
        sideSpeed: 0.4, // ~1.9 deg < 8 deg
        wasDrifting: true,
        lowSlipTimer: 0.1,
        dt: 0.05
    })
    assert.equal(holdGrace.isDrifting, true)
    assert.ok(holdGrace.nextLowSlipTimer > 0.1)

    const cleanExit = computeDriftDynamics({
        handbrake: 0,
        currentSlipFactor: 0.96,
        xzSpeed: 12,
        sideSpeed: 0.3,
        wasDrifting: true,
        lowSlipTimer: 0.28,
        dt: 0.05
    })
    assert.equal(cleanExit.isDrifting, false)
    assert.equal(cleanExit.completedNitroBurst, DRIFT_CONFIG.completionNitroBurst)
})

test('computeChaseCameraPose blends azimuth partially toward velocity direction during active drift', () =>
{
    const basePose = computeChaseCameraPose({
        vehPos: { x: 0, y: 0, z: 0 },
        vehForward: { x: 1, y: 0, z: 0 },
        velDir: { x: 1, y: 0, z: 0 },
        prevAzimuth: Math.atan2(-1, 0),
        forwardSpeed: 14,
        speed: 14,
        driftIntensity: 0.85,
        dt: 0.5
    })
    const slidePose = computeChaseCameraPose({
        vehPos: { x: 0, y: 0, z: 0 },
        vehForward: { x: 1, y: 0, z: 0 },
        velDir: { x: 0.707, y: 0, z: 0.707 },
        prevAzimuth: Math.atan2(-1, 0),
        forwardSpeed: 14,
        speed: 14,
        driftIntensity: 0.85,
        dt: 0.5
    })
    const shift = Math.abs(smallestAngle(basePose.azimuth, slidePose.azimuth))
    assert.ok(shift > 0.08 && shift < 0.35, `Expected partial drift framing shift, got ${shift}`)
})

test('computeDriftMetrics supports HUD forward/velocityDir signature cleanly', () =>
{
    const hudMetrics = computeDriftMetrics({
        isDrifting: true,
        xzSpeed: 16,
        forward: { x: 1, y: 0, z: 0 },
        velocityDir: { x: 0.866, y: 0, z: 0.5 },
        driftDuration: 2.9
    })
    assert.ok(Math.abs(hudMetrics.driftAngleDeg - 30) < 0.5)
    assert.ok(hudMetrics.combo >= 3)
    assert.ok(hudMetrics.driftScoreRate > 200)
})

