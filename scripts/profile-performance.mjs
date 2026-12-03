import { spawn } from 'node:child_process'
import { chromium } from '/usr/local/share/bun-global/node_modules/playwright/index.mjs'

const TEST_PORT = 4176
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`

function startServer()
{
    const child = spawn(
        'node',
        [ 'server.ts' ],
        {
            cwd: process.cwd(),
            env: {
                ...process.env,
                NODE_ENV: 'production',
                PORT: String(TEST_PORT)
            },
            stdio: [ 'ignore', 'pipe', 'pipe' ]
        }
    )

    return new Promise((resolve, reject) =>
    {
        const timeout = setTimeout(() =>
        {
            child.kill('SIGTERM')
            reject(new Error('Timed out waiting for server'))
        }, 25000)

        const onData = (chunk) =>
        {
            const text = chunk.toString()
            if(text.includes(String(TEST_PORT)) || text.toLowerCase().includes('listening'))
            {
                clearTimeout(timeout)
                resolve(child)
            }
        }

        child.stdout.on('data', onData)
        child.stderr.on('data', onData)
        child.on('exit', (code) =>
        {
            clearTimeout(timeout)
            reject(new Error(`Server exited with code ${code}`))
        })
    })
}

async function sampleFrames(page, framesCount = 12)
{
    return await page.evaluate(async (targetFrames) =>
    {
        const g = window.__SANJAYA_GAME_INSTANCE__
        const frameDeltas = []
        const physicsTimes = []
        let last = performance.now()

        // Hook physics.update timing temporarily if available
        let origPhysicsUpdate = null
        if(g?.physics?.update && !g.physics.__profileHooked)
        {
            origPhysicsUpdate = g.physics.update.bind(g.physics)
            g.physics.update = () =>
            {
                const t0 = performance.now()
                origPhysicsUpdate()
                physicsTimes.push(performance.now() - t0)
            }
        }

        await new Promise((resolve) =>
        {
            let count = 0
            const step = () =>
            {
                const now = performance.now()
                if(count > 0)
                    frameDeltas.push(now - last)
                last = now
                count++
                if(count > targetFrames)
                    resolve()
                else
                    requestAnimationFrame(step)
            }
            requestAnimationFrame(step)
        })

        if(origPhysicsUpdate && g?.physics)
            g.physics.update = origPhysicsUpdate

        const sorted = [ ...frameDeltas ].sort((a, b) => a - b)
        const total = frameDeltas.reduce((acc, v) => acc + v, 0)
        const avgMs = frameDeltas.length ? total / frameDeltas.length : 0
        const medianMs = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0
        const p95Ms = sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] : 0
        const worstMs = sorted.length ? sorted[sorted.length - 1] : 0
        const fps = avgMs > 0 ? 1000 / avgMs : 0

        const physAvgMs = physicsTimes.length ? physicsTimes.reduce((a, b) => a + b, 0) / physicsTimes.length : 0
        const physWorstMs = physicsTimes.length ? Math.max(...physicsTimes) : 0

        const info = g?.rendering?.renderer?.info
        const mem = performance?.memory
            ? {
                usedMB: Number((performance.memory.usedJSHeapSize / (1024 * 1024)).toFixed(2)),
                totalMB: Number((performance.memory.totalJSHeapSize / (1024 * 1024)).toFixed(2))
            }
            : null

        return {
            samples: frameDeltas.length,
            fps: Number(fps.toFixed(2)),
            avgMs: Number(avgMs.toFixed(2)),
            medianMs: Number(medianMs.toFixed(2)),
            p95Ms: Number(p95Ms.toFixed(2)),
            worstMs: Number(worstMs.toFixed(2)),
            drawCalls: info?.render?.drawCalls ?? null,
            triangles: info?.render?.triangles ?? null,
            geometries: info?.memory?.geometries ?? null,
            textures: info?.memory?.textures ?? null,
            physicsTicks: physicsTimes.length,
            physicsAvgMs: Number(physAvgMs.toFixed(3)),
            physicsWorstMs: Number(physWorstMs.toFixed(3)),
            totalBodies: g?.physics?.world?.bodies?.len?.() ?? g?.physics?.physicals?.length ?? null,
            speed: Number((g?.physicalVehicle?.xzSpeed || 0).toFixed(2)),
            dpr: g?.viewport?.pixelRatio ?? null,
            qualityLevel: g?.quality?.level ?? null,
            mem
        }
    }, framesCount)
}

const label = process.argv.includes('--label')
    ? process.argv[process.argv.indexOf('--label') + 1]
    : 'snapshot'

const server = await startServer()
const browser = await chromium.launch({
    headless: true,
    args: [
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-webgl',
        '--enable-unsafe-swiftshader',
        '--ignore-gpu-blocklist',
        '--no-sandbox'
    ]
})

try
{
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const page = await context.newPage()
    page.setDefaultTimeout(45000)

    const tStart = performance.now()
    await page.goto(`${BASE_URL}/#skip`, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() =>
    {
        const g = window.__SANJAYA_GAME_INSTANCE__
        return Boolean(g && g.physicalVehicle && g.reveal && g.reveal.step >= 2 && g.world?.areas?.landing)
    }, { timeout: 45000 })
    const bootToStep2Ms = Number((performance.now() - tStart).toFixed(0))

    // Wait a moment for shaders/warmup
    await page.waitForTimeout(800)

    const idle = await sampleFrames(page, 12)

    // Test Bloom / DOF isolation when postProcessing nodes exist
    const postFxBreakdown = {}
    const hasPostNodes = await page.evaluate(() => Boolean(window.__SANJAYA_GAME_INSTANCE__?.rendering?.postProcessing))
    if(hasPostNodes)
    {
        // Current (Bloom + DOF if active)
        postFxBreakdown.defaultConfig = await sampleFrames(page, 8)

        // Disable DOF strength
        await page.evaluate(() =>
        {
            const r = window.__SANJAYA_GAME_INSTANCE__?.rendering
            if(r?.cheapDOFPass?.strength)
                r.cheapDOFPass.strength.value = 0
        })
        postFxBreakdown.dofZero = await sampleFrames(page, 8)

        // Disable Bloom strength
        await page.evaluate(() =>
        {
            const r = window.__SANJAYA_GAME_INSTANCE__?.rendering
            if(r?.bloomPass?.strength)
                r.bloomPass.strength.value = 0
        })
        postFxBreakdown.dofAndBloomZero = await sampleFrames(page, 8)

        // Restore
        await page.evaluate(() =>
        {
            const r = window.__SANJAYA_GAME_INSTANCE__?.rendering
            if(r?.cheapDOFPass?.strength)
                r.cheapDOFPass.strength.value = 1.5
            if(r?.bloomPass?.strength)
                r.bloomPass.strength.value = 0.25
        })
    }

    // Shadow map isolation
    const shadowIsolation = {}
    for(const size of [ 2048, 1024, 512 ])
    {
        await page.evaluate((s) =>
        {
            const l = window.__SANJAYA_GAME_INSTANCE__?.lighting
            if(l?.light?.shadow)
            {
                l.light.shadow.mapSize.set(s, s)
                l.light.shadow.needsUpdate = true
            }
        }, size)
        await page.waitForTimeout(150)
        shadowIsolation[`shadow_${size}`] = await sampleFrames(page, 8)
    }

    // Driving test (accelerate + turn + handbrake)
    await page.keyboard.down('KeyW')
    await page.waitForTimeout(600)
    await page.keyboard.down('KeyD')
    await page.keyboard.down('Space')
    const driving = await sampleFrames(page, 10)
    await page.keyboard.up('Space')
    await page.keyboard.up('KeyD')
    await page.keyboard.up('KeyW')

    // Classic mode pause check: measure how many ticker frames/physics ticks fire while Classic mode is active!
    await page.locator('.js-reader-toggle').click({ force: true })
    await page.waitForFunction(() => document.documentElement.classList.contains('is-portfolio-reader'))
    await page.waitForTimeout(250)
    const classicModeBgTicks = await page.evaluate(async () =>
    {
        const g = window.__SANJAYA_GAME_INSTANCE__
        let ticks = 0
        let physTicks = 0
        const onTick = () => { ticks++ }
        const origPhys = g?.physics?.update?.bind(g.physics)
        if(origPhys)
        {
            g.physics.update = () =>
            {
                physTicks++
                origPhys()
            }
        }
        g?.ticker?.events?.on?.('tick', onTick, 999)
        await new Promise(r => setTimeout(r, 700))
        g?.ticker?.events?.off?.('tick', onTick)
        if(origPhys && g?.physics)
            g.physics.update = origPhys
        return { ticksIn700ms: ticks, physicsTicksIn700ms: physTicks, renderingPaused: Boolean(g?.rendering?.paused), isReaderMode: Boolean(g?.portfolioUI?.isReaderMode) }
    })

    // Switch back to Game mode & measure 10 repeated Classic <-> Game switches
    await page.locator('.js-reader-toggle').click({ force: true })
    await page.waitForFunction(() => !document.documentElement.classList.contains('is-portfolio-reader'))
    const heapBeforeSwitches = await page.evaluate(() => performance?.memory ? Number((performance.memory.usedJSHeapSize / (1024 * 1024)).toFixed(2)) : null)

    for(let i = 0; i < 10; i++)
    {
        await page.locator('.js-reader-toggle').click({ force: true })
        await page.waitForTimeout(80)
        await page.locator('.js-reader-toggle').click({ force: true })
        await page.waitForTimeout(80)
    }

    const postSwitch = await sampleFrames(page, 10)
    const heapAfterSwitches = await page.evaluate(() => performance?.memory ? Number((performance.memory.usedJSHeapSize / (1024 * 1024)).toFixed(2)) : null)

    console.log(JSON.stringify({
        label,
        environment: 'Headless Chromium SwiftShader WebGL2 1440x900',
        bootToStep2Ms,
        idle,
        driving,
        postFxBreakdown,
        shadowIsolation,
        classicModeBgTicks,
        switchStress10x: {
            heapBeforeMB: heapBeforeSwitches,
            heapAfterMB: heapAfterSwitches,
            postSwitch
        }
    }, null, 2))
}
finally
{
    await browser.close()
    server.kill('SIGTERM')
}
