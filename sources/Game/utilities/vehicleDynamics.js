function clamp(value, min, max)
{
    return Math.min(Math.max(value, min), max)
}

function lerp(start, end, t)
{
    return (1 - t) * start + t * end
}

export const DRIFT_CONFIG = {
    minSpeed: 2.2,
    entryAngleDeg: 15,
    entrySpeed: 8,
    exitAngleDeg: 8,
    exitHoldTime: 0.3,
    frontSlipBoost: 1.05,
    rearSlipMin: 0.38,
    rearSlipBase: 1.0,
    dropRate: 15,
    recoveryRate: 5.5,
    maxYawRate: 2.55,
    normalYawRate: 3.2,
    yawTorqueGain: 4.4,
    counterSteerAssist: 1.4,
    nitroGainPerSec: 22,
    nitroDrainPerSec: 32,
    completionNitroBurst: 10
}

export const CAMERA_CONFIG = {
    chaseMinDist: 6.2,
    chaseMaxDist: 7.4,
    chasePitch: 0.28,
    chaseHeightOffset: 2.5,
    chaseFovBase: 42,
    fpFovBase: 64,
    fpFovBoostAdd: 8
}

export function smallestAngle(angle1, angle2)
{
    const a = ((angle2 - angle1) + Math.PI) % (Math.PI * 2)
    return (a < 0 ? a + Math.PI * 2 : a) - Math.PI
}

/**
 * Frame-rate-independent exponential smoothing.
 */
export function dampExp(current, target, rate, dt)
{
    const safeDt = clamp(dt || 0, 0, 0.25)
    const alpha = 1 - Math.exp(-Math.max(0, rate) * safeDt)
    return current + (target - current) * alpha
}

/**
 * Speed-sensitive progressive steering with snappy smooth return-to-center.
 */
export function computeProgressiveSteering({
    currentSteer = 0,
    steerInput = 0,
    forwardSpeed = 0,
    dt = 0.016,
    maxSteerLow = 0.56,
    maxSteerHigh = 0.30,
    speedThreshold = 26,
    steerRate = 11,
    returnRate = 14
})
{
    const speedRatio = clamp(Math.abs(forwardSpeed) / Math.max(1, speedThreshold), 0, 1)
    const maxSteer = lerp(maxSteerLow, maxSteerHigh, speedRatio)
    const targetSteer = clamp(steerInput, -1, 1) * maxSteer

    const isReturning = Math.abs(targetSteer) < 0.01 || Math.sign(targetSteer) !== Math.sign(currentSteer)
    const rate = isReturning ? returnRate : steerRate
    return dampExp(currentSteer, targetSteer, rate, dt)
}

/**
 * Computes live drift angle, combo multiplier, points accrued, and nitro recharge.
 * Supports both physics-axis inputs (sideSpeed, forwardSpeed, driftIntensity) and HUD inputs (xzSpeed, forward, velocityDir, driftDuration).
 */
export function computeDriftMetrics({
    sideSpeed,
    forwardSpeed,
    xzSpeed = 0,
    forward = null,
    velocityDir = null,
    driftIntensity,
    isDrifting = false,
    currentCombo = 1,
    activeComboTime,
    driftDuration,
    dt = 0.016
})
{
    const safeDt = clamp(dt || 0, 0, 0.25)

    let driftAngleRad = 0
    if(typeof sideSpeed === 'number')
    {
        driftAngleRad = Math.atan2(sideSpeed, Math.max(Math.abs(forwardSpeed ?? xzSpeed ?? 0), 0.75))
    }
    else if(forward && velocityDir && xzSpeed > 0.2)
    {
        const fLen = Math.hypot(forward.x, forward.z) || 1
        const vLen = Math.hypot(velocityDir.x, velocityDir.z) || 1
        const fx = forward.x / fLen
        const fz = forward.z / fLen
        const vx = velocityDir.x / vLen
        const vz = velocityDir.z / vLen
        const dotXZ = fx * vx + fz * vz
        const crossY = fx * vz - fz * vx
        driftAngleRad = Math.atan2(crossY, dotXZ)
    }

    const driftAngleDeg = (driftAngleRad * 180) / Math.PI
    const effectiveIntensity = typeof driftIntensity === 'number'
        ? driftIntensity
        : clamp(Math.abs(driftAngleDeg) / 34, 0.25, 1)

    if(!isDrifting || effectiveIntensity < 0.12)
    {
        return {
            driftAngleRad,
            driftAngleDeg,
            nextCombo: 1,
            combo: 1,
            nextComboTime: 0,
            pointsEarned: 0,
            driftScoreRate: 0,
            nitroGain: 0
        }
    }

    const baseTime = typeof activeComboTime === 'number' ? activeComboTime : (driftDuration || 0)
    const nextComboTime = baseTime + safeDt
    const nextCombo = clamp(Math.max(currentCombo, 1 + Math.floor(nextComboTime / 1.4)), 1, 5)
    const angleWeight = clamp(Math.abs(driftAngleDeg) / 28, 0.35, 1.5)
    const driftScoreRate = Math.round(effectiveIntensity * angleWeight * nextCombo * 180)
    const pointsEarned = Math.round(driftScoreRate * safeDt)
    const nitroGain = effectiveIntensity * DRIFT_CONFIG.nitroGainPerSec * safeDt

    return {
        driftAngleRad,
        driftAngleDeg,
        nextCombo,
        combo: nextCombo,
        nextComboTime,
        pointsEarned,
        driftScoreRate,
        nitroGain
    }
}

/**
 * Controlled arcade drift physics computation.
 * Separates front bite from rear slip during handbrake, adds hysteresis + counter-steer assist,
 * prevents uncontrolled spinouts, smoothly restores grip on release, and grants a Nitro burst on clean exit.
 */
export function computeDriftDynamics({
    handbrake = 0,
    currentSlipFactor = 1,
    xzSpeed = 0,
    sideSpeed = 0,
    steerInput = 0,
    steering = 0,
    isGrounded = true,
    angularVelY = 0,
    wasDrifting = false,
    lowSlipTimer = 0,
    dt = 0.016
})
{
    const safeDt = clamp(dt || 0, 0, 0.25)
    const driftRequested = handbrake > 0.25 && isGrounded && xzSpeed > DRIFT_CONFIG.minSpeed
    const targetSlipFactor = driftRequested ? DRIFT_CONFIG.rearSlipMin : DRIFT_CONFIG.rearSlipBase
    const slipRate = driftRequested ? DRIFT_CONFIG.dropRate : DRIFT_CONFIG.recoveryRate
    const lateralGripFactor = dampExp(currentSlipFactor, targetSlipFactor, slipRate, safeDt)

    const frontGripFactor = driftRequested ? DRIFT_CONFIG.frontSlipBoost : 1.0
    const slipSpan = DRIFT_CONFIG.rearSlipBase - DRIFT_CONFIG.rearSlipMin
    const sideFrictionStiffness = lerp(1.35, 3.0, clamp((lateralGripFactor - DRIFT_CONFIG.rearSlipMin) / slipSpan, 0, 1))
    const speedScale = clamp((xzSpeed - 2.0) / 14.0, 0, 1)

    let yawTorqueImpulse = 0
    if(driftRequested)
    {
        // Responsive initiation into corner proportional to steer & speed
        yawTorqueImpulse = steering * speedScale * DRIFT_CONFIG.yawTorqueGain

        // Counter-steer stabilization when steering opposite to yaw velocity or centered
        if(Math.abs(steerInput) < 0.08)
            yawTorqueImpulse -= angularVelY * DRIFT_CONFIG.counterSteerAssist
        else if(Math.sign(steerInput) !== Math.sign(angularVelY) && Math.abs(angularVelY) > 0.25)
            yawTorqueImpulse += steerInput * DRIFT_CONFIG.counterSteerAssist
    }

    // Clamp yaw rate to prevent uncontrolled spinouts
    const maxYawRate = driftRequested ? DRIFT_CONFIG.maxYawRate : DRIFT_CONFIG.normalYawRate
    const angularYClamp = clamp(angularVelY, -maxYawRate, maxYawRate)

    // Lateral damping factor to keep sideways momentum controllable rather than icy
    const lateralDampFactor = driftRequested ? 0.96 : 1.0

    const slipRatio = clamp(Math.abs(sideSpeed) / Math.max(xzSpeed, 2.5), 0, 1)
    const gripReleaseAmount = clamp((1 - lateralGripFactor) / slipSpan, 0, 1)
    const driftIntensity = isGrounded && xzSpeed > DRIFT_CONFIG.minSpeed
        ? clamp(Math.max(gripReleaseAmount * (0.45 + 0.55 * speedScale), slipRatio * speedScale), 0, 1)
        : 0

    const driftAngleDeg = (Math.atan2(sideSpeed, Math.max(xzSpeed, 0.75)) * 180) / Math.PI
    const absAngleDeg = Math.abs(driftAngleDeg)

    const sustainedEntry = isGrounded && xzSpeed >= DRIFT_CONFIG.entrySpeed && absAngleDeg >= DRIFT_CONFIG.entryAngleDeg && gripReleaseAmount > 0.15
    let isDrifting = driftRequested || sustainedEntry || (gripReleaseAmount > 0.18 && slipRatio > 0.22)
    let nextLowSlipTimer = 0

    if(!isDrifting && wasDrifting && isGrounded && xzSpeed >= DRIFT_CONFIG.minSpeed)
    {
        if(absAngleDeg >= DRIFT_CONFIG.exitAngleDeg)
        {
            isDrifting = true
            nextLowSlipTimer = 0
        }
        else if(lowSlipTimer + safeDt < DRIFT_CONFIG.exitHoldTime)
        {
            isDrifting = true
            nextLowSlipTimer = lowSlipTimer + safeDt
        }
    }

    const completedNitroBurst = (wasDrifting && !isDrifting && !driftRequested && xzSpeed >= DRIFT_CONFIG.minSpeed)
        ? DRIFT_CONFIG.completionNitroBurst
        : 0
    const nitroGain = isDrifting ? driftIntensity * DRIFT_CONFIG.nitroGainPerSec * safeDt : 0

    return {
        isDrifting,
        frontGripFactor,
        lateralGripFactor,
        sideFrictionStiffness,
        yawTorqueImpulse,
        lateralDampFactor,
        angularYClamp,
        driftIntensity,
        driftAngleDeg,
        nitroGain,
        nextLowSlipTimer,
        completedNitroBurst
    }
}

/**
 * Dynamic camera FOV scaled cleanly by speed, boost, and drift state.
 */
export function computeCameraFov({
    mode = 'chase',
    speed = 0,
    isBoosting = false,
    driftIntensity = 0,
    reverseBlend = 0
})
{
    const speedNorm = clamp(speed / 32, 0, 1)
    if(mode === 'firstPerson')
    {
        return (
            CAMERA_CONFIG.fpFovBase
            + speedNorm * 5
            + (isBoosting ? CAMERA_CONFIG.fpFovBoostAdd * 0.75 : 0)
            + clamp(driftIntensity, 0, 1) * 1.5
            + clamp(reverseBlend, 0, 1) * 4
        )
    }
    return (
        CAMERA_CONFIG.chaseFovBase
        + speedNorm * 4.5
        + (isBoosting ? 2.5 : 0)
        + clamp(driftIntensity, 0, 1) * 1.5
    )
}

/**
 * True heading-following Chase Camera pose behind -vehForward (or in front when lookBack is active).
 * Smoothly tracks heading turns + partial drift velocity angle without jarring reverse flips.
 */
export function computeChaseCameraPose({
    vehPos = { x: 0, y: 0, z: 0 },
    vehForward = { x: 1, y: 0, z: 0 },
    velDir = null,
    prevAzimuth = 0,
    forwardSpeed = 0,
    speed = 0,
    isBoosting = false,
    driftIntensity = 0,
    lookBack = false,
    steering = 0,
    zoomRatio = 0.6,
    pitchAngle = CAMERA_CONFIG.chasePitch,
    minDist = CAMERA_CONFIG.chaseMinDist,
    maxDist = CAMERA_CONFIG.chaseMaxDist,
    heightOffset = CAMERA_CONFIG.chaseHeightOffset,
    dt = 0.016
})
{
    const horizLen = Math.hypot(vehForward.x, vehForward.z)
    const fx = horizLen > 0.001 ? vehForward.x / horizLen : 1
    const fz = horizLen > 0.001 ? vehForward.z / horizLen : 0

    // Azimuth behind vehicle (-vehForward), or ahead (+vehForward) when holding Look Back
    let baseAzimuth = lookBack ? Math.atan2(fx, fz) : Math.atan2(-fx, -fz)

    // Blend partially toward velocity direction during active drifts so corners stay nicely framed
    if(!lookBack && velDir && driftIntensity > 0.12 && forwardSpeed > 3)
    {
        const velLen = Math.hypot(velDir.x, velDir.z)
        if(velLen > 0.05)
        {
            const vx = velDir.x / velLen
            const vz = velDir.z / velLen
            const velAzimuth = Math.atan2(-vx, -vz)
            const blend = clamp(driftIntensity * 0.35, 0, 0.35)
            baseAzimuth += smallestAngle(baseAzimuth, velAzimuth) * blend
        }
    }

    const steerSwing = lookBack ? 0 : -clamp(steering, -1, 1) * 0.11
    const targetAzimuth = baseAzimuth + steerSwing

    const isReversing = !lookBack && forwardSpeed < -1.8
    const followRate = lookBack ? 18 : (isReversing ? 2.4 : 6.8)
    const deltaAngle = smallestAngle(prevAzimuth, targetAzimuth)
    const safeDt = clamp(dt || 0, 0, 0.25)
    const alpha = 1 - Math.exp(-followRate * safeDt)
    const azimuth = prevAzimuth + deltaAngle * alpha

    const speedNorm = clamp(speed / 32, 0, 1)
    const baseDist = lerp(maxDist, minDist, clamp(zoomRatio, 0, 1))
    const dist = baseDist + speedNorm * 1.4 + (isBoosting ? 1.2 : 0)

    const horizDist = dist * Math.cos(pitchAngle)
    const vertDist = dist * Math.sin(pitchAngle) + heightOffset

    const lookAhead = lookBack
        ? -2.2
        : (isReversing
            ? clamp(forwardSpeed * 0.12, -1.2, 0)
            : clamp(1.35 + forwardSpeed * 0.09, 1.0, 3.2))

    const lookTarget = {
        x: vehPos.x + fx * lookAhead,
        y: vehPos.y + 0.95,
        z: vehPos.z + fz * lookAhead
    }

    const cameraPos = {
        x: lookTarget.x + Math.sin(azimuth) * horizDist,
        y: lookTarget.y + vertDist,
        z: lookTarget.z + Math.cos(azimuth) * horizDist
    }

    const fov = computeCameraFov({
        mode: 'chase',
        speed,
        isBoosting,
        driftIntensity
    })

    return {
        azimuth,
        cameraPos,
        lookTarget,
        fov
    }
}
