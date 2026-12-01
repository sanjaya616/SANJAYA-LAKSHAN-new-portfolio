function clamp(value, min, max)
{
    return Math.min(Math.max(value, min), max)
}

function lerp(start, end, t)
{
    return (1 - t) * start + t * end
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
 * Controlled arcade drift physics computation.
 * Lowers rear lateral grip progressively during handbrake, adds controlled yaw rotation,
 * prevents uncontrolled spinouts, and smoothly restores grip on release.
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
    dt = 0.016
})
{
    const driftRequested = handbrake > 0.25 && isGrounded && xzSpeed > 2.2
    const targetSlipFactor = driftRequested ? 0.38 : 1.0
    const slipRate = driftRequested ? 14 : 7.5
    const lateralGripFactor = dampExp(currentSlipFactor, targetSlipFactor, slipRate, dt)

    const sideFrictionStiffness = lerp(1.35, 3.0, clamp((lateralGripFactor - 0.38) / 0.62, 0, 1))
    const speedScale = clamp((xzSpeed - 2.0) / 14.0, 0, 1)

    let yawTorqueImpulse = 0
    if (driftRequested)
    {
        // Responsive initiation into corner proportional to steer & speed
        yawTorqueImpulse = steering * speedScale * 4.4

        // Gentle stabilization when steering is centered during a slide
        if (Math.abs(steerInput) < 0.08)
            yawTorqueImpulse -= angularVelY * 1.4
    }

    // Clamp yaw rate to prevent uncontrolled spinouts
    const maxYawRate = driftRequested ? 2.55 : 3.2
    const angularYClamp = clamp(angularVelY, -maxYawRate, maxYawRate)

    // Lateral damping factor to keep sideways momentum controllable rather than icy
    const lateralDampFactor = driftRequested ? 0.96 : 1.0

    const slipRatio = clamp(Math.abs(sideSpeed) / Math.max(xzSpeed, 2.5), 0, 1)
    const gripReleaseAmount = clamp((1 - lateralGripFactor) / 0.62, 0, 1)
    const driftIntensity = isGrounded && xzSpeed > 2.2
        ? clamp(Math.max(gripReleaseAmount * (0.45 + 0.55 * speedScale), slipRatio * speedScale), 0, 1)
        : 0

    return {
        isDrifting: driftRequested || (gripReleaseAmount > 0.18 && slipRatio > 0.22),
        lateralGripFactor,
        sideFrictionStiffness,
        yawTorqueImpulse,
        lateralDampFactor,
        angularYClamp,
        driftIntensity
    }
}

/**
 * True heading-following Chase Camera pose behind -vehForward.
 * Smoothly tracks heading turns without jarring reverse flips, adjusts distance for speed/zoom,
 * and keeps car + road ahead clearly framed.
 */
export function computeChaseCameraPose({
    vehPos = { x: 0, y: 0, z: 0 },
    vehForward = { x: 1, y: 0, z: 0 },
    prevAzimuth = 0,
    forwardSpeed = 0,
    speed = 0,
    isBoosting = false,
    steering = 0,
    zoomRatio = 0.6,
    pitchAngle = 0.36,
    minDist = 11.5,
    maxDist = 22.5,
    heightOffset = 1.65,
    dt = 0.016
})
{
    const horizLen = Math.hypot(vehForward.x, vehForward.z)
    const fx = horizLen > 0.001 ? vehForward.x / horizLen : 1
    const fz = horizLen > 0.001 ? vehForward.z / horizLen : 0

    // Azimuth behind vehicle (-vehForward)
    const baseAzimuth = Math.atan2(-fx, -fz)
    const steerSwing = -clamp(steering, -1, 1) * 0.11
    const targetAzimuth = baseAzimuth + steerSwing

    const isReversing = forwardSpeed < -1.8
    const followRate = isReversing ? 2.4 : 6.2
    const deltaAngle = smallestAngle(prevAzimuth, targetAzimuth)
    const safeDt = clamp(dt || 0, 0, 0.25)
    const alpha = 1 - Math.exp(-followRate * safeDt)
    const azimuth = prevAzimuth + deltaAngle * alpha

    const speedNorm = clamp(speed / 32, 0, 1)
    const baseDist = lerp(maxDist, minDist, clamp(zoomRatio, 0, 1))
    const dist = baseDist + speedNorm * 2.4 + (isBoosting ? 1.8 : 0)

    const horizDist = dist * Math.cos(pitchAngle)
    const vertDist = dist * Math.sin(pitchAngle) + heightOffset

    const lookAhead = isReversing
        ? clamp(forwardSpeed * 0.12, -1.2, 0)
        : clamp(1.35 + forwardSpeed * 0.09, 1.0, 3.2)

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

    const fov = 26 + speedNorm * 3.5 + (isBoosting ? 2.5 : 0)

    return {
        azimuth,
        cameraPos,
        lookTarget,
        fov
    }
}
