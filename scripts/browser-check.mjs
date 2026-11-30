import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { chromium } from '/usr/local/share/bun-global/node_modules/playwright/index.mjs'

const PREVIEW_PORT = 4173
const PREVIEW_URL = `http://127.0.0.1:${PREVIEW_PORT}/`

function startPreviewServer()
{
    const child = spawn(
        'npx',
        [ 'vite', 'preview', '--host', '127.0.0.1', '--port', String(PREVIEW_PORT), '--strictPort' ],
        {
            cwd: process.cwd(),
            stdio: [ 'ignore', 'pipe', 'pipe' ]
        }
    )

    return new Promise((resolve, reject) =>
    {
        const timeout = setTimeout(() =>
        {
            child.kill('SIGTERM')
            reject(new Error('Timed out waiting for Vite preview server'))
        }, 15000)

        const onData = (chunk) =>
        {
            const text = chunk.toString()
            if(text.includes(String(PREVIEW_PORT)))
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
            reject(new Error(`Vite preview exited prematurely with code ${code}`))
        })
    })
}

async function runDesktopAndMobileChecks()
{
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
        // --- 1. DESKTOP (1440x900) ---
        const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
        const page = await context.newPage()
        page.setDefaultTimeout(20000)

        const pageErrors = []
        const consoleErrors = []
        page.on('pageerror', err => pageErrors.push(err.message))
        page.on('console', msg =>
        {
            if(msg.type() === 'error')
                consoleErrors.push(msg.text())
        })

        // Support deterministic Gamepad R3 input testing
        await page.addInitScript(() =>
        {
            window.__mockGamepad = null
            const origGetGamepads = navigator.getGamepads?.bind(navigator)
            navigator.getGamepads = () => (window.__mockGamepad ? [ window.__mockGamepad ] : (origGetGamepads ? origGetGamepads() : []))
        })

        await page.goto(PREVIEW_URL, { waitUntil: 'domcontentloaded' })
        await page.waitForFunction(() => Boolean(window.game && window.game.portfolioUI && window.game.world?.areas?.landing && window.game.world?.visualVehicle?.parts?.chassis && window.game.physicalVehicle), { timeout: 30000 })
        await page.waitForTimeout(800)

        // Check Canvas & 3D Scene / Workstation / Reveal readiness
        const canvasRect = await page.locator('.js-canvas').boundingBox()
        assert.ok(canvasRect && canvasRect.width >= 1400 && canvasRect.height >= 800, 'Canvas must fill desktop viewport')

        const sceneCheck = await page.evaluate(() =>
        {
            const game = window.game
            const isFallback = document.documentElement.classList.contains('is-webgl-fallback')
            const station = game.scene?.getObjectByName('sanjayaWorkspaceStation')
            const letter = game.scene?.getObjectByName('sanjayaLetter_S_0')
            return {
                isFallback,
                hasRenderer: Boolean(game.rendering?.renderer),
                hasWorkspaceStation: Boolean(station),
                stationMeshes: station ? station.children.length : 0,
                hasSanLetters: Boolean(letter),
                revealReady: Boolean(game.reveal && game.reveal.distance !== undefined),
                dpr: game.viewport?.pixelRatio || 1
            }
        })

        console.log('Desktop 3D diagnostics:', sceneCheck)
        assert.equal(sceneCheck.hasRenderer, true, 'WebGL/WebGPU renderer should initialize on SwiftShader')
        assert.equal(sceneCheck.isFallback, false, 'WebGL mode should not fall back when SwiftShader is enabled')
        assert.equal(sceneCheck.hasWorkspaceStation, true, '3D sanjayaWorkspaceStation should exist in Three.js scene')
        assert.ok(sceneCheck.stationMeshes >= 15, '3D sanjayaWorkspaceStation should contain full workstation meshes')
        assert.equal(sceneCheck.hasSanLetters, true, '3D SANJAYA letters should exist in Three.js scene')
        assert.equal(sceneCheck.revealReady, true, 'Reveal controller should be initialized')

        // Check restored Bruno Simon vehicle GLB hierarchy & camera default mode
        const vehicleCheck = await page.evaluate(() =>
        {
            const vv = window.game.world.visualVehicle
            const pv = window.game.physicalVehicle
            const parts = vv?.parts || {}
            return {
                hasChassis: Boolean(parts.chassis),
                hasBodyPainted: Boolean(parts.bodyPainted),
                hasBlinkerLeft: Boolean(parts.blinkerLeft),
                hasBlinkerRight: Boolean(parts.blinkerRight),
                hasStopLights: Boolean(parts.stopLights),
                hasBackLights: Boolean(parts.backLights),
                wheelCount: vv?.wheels?.items?.length || 0,
                hasCells: Boolean(parts.cell1 && parts.cell2 && parts.cell3),
                hasEnergy: Boolean(parts.energy),
                hasPhysics: Boolean(pv?.chassis?.physical?.body),
                defaultCameraMode: window.game.view.mode
            }
        })
        console.log('Vehicle & camera audit:', vehicleCheck)
        assert.equal(vehicleCheck.hasChassis, true, 'Vehicle chassis part required')
        assert.equal(vehicleCheck.hasBodyPainted, true, 'Vehicle bodyPainted part required')
        assert.equal(vehicleCheck.hasBlinkerLeft, true, 'Vehicle blinkerLeft part required')
        assert.equal(vehicleCheck.hasBlinkerRight, true, 'Vehicle blinkerRight part required')
        assert.equal(vehicleCheck.hasStopLights, true, 'Vehicle stopLights part required')
        assert.equal(vehicleCheck.hasBackLights, true, 'Vehicle backLights part required')
        assert.equal(vehicleCheck.wheelCount, 4, 'Vehicle must have 4 wheel instances')
        assert.equal(vehicleCheck.hasCells, true, 'Vehicle battery cells required')
        assert.equal(vehicleCheck.hasEnergy, true, 'Vehicle energy indicator required')
        assert.equal(vehicleCheck.hasPhysics, true, 'Rapier vehicle body required')
        assert.equal(vehicleCheck.defaultCameraMode, 1, 'Default camera mode must be CHASE (1)')

        // Verify C key cycles through CHASE(1) -> FIRST PERSON(2) -> EAGLE EYE(3) -> FREE ORBIT(4) -> CHASE(1)
        for(const expectedMode of [ 2, 3, 4, 1 ])
        {
            await page.keyboard.press('c')
            await page.waitForTimeout(200)
            const mode = await page.evaluate(() => window.game.view.mode)
            assert.equal(mode, expectedMode, `C key must cycle camera to mode ${expectedMode}`)
        }

        const modeEntries = [
            { id: 1, key: 'chase' },
            { id: 2, key: 'firstPerson' },
            { id: 3, key: 'eagleEye' },
            { id: 4, key: 'free' }
        ]

        // Verify HUD camera selector buttons
        for(const entry of [ modeEntries[1], modeEntries[2], modeEntries[3], modeEntries[0] ])
        {
            await page.locator(`.js-camera-mode-btn[data-camera-mode="${entry.key}"]`).click()
            await page.waitForTimeout(200)
            const mode = await page.evaluate(() => window.game.view.mode)
            assert.equal(mode, entry.id, `HUD button must switch camera to mode ${entry.key}`)
        }

        // Verify Gamepad R3 switches camera
        await page.evaluate(() =>
        {
            const buttons = Array.from({ length: 16 }, () => ({ pressed: false, touched: false, value: 0 }))
            buttons[11] = { pressed: true, touched: true, value: 1 }
            window.__mockGamepad = { id: 'Mock Pad', index: 0, connected: true, mapping: 'standard', axes: [ 0, 0, 0, 0 ], buttons }
        })
        await page.waitForTimeout(200)
        const modeAfterR3 = await page.evaluate(() =>
        {
            window.__mockGamepad = null
            return window.game.view.mode
        })
        assert.equal(modeAfterR3, 2, 'Gamepad R3 must cycle camera mode')

        // Enter active driving mode ('wandering') via real user input once introStart is bound
        await page.waitForFunction(() => window.game.inputs.actions.has('introStart') || window.game.inputs.filters.has('wandering'), { timeout: 10000 })
        if(!await page.evaluate(() => window.game.inputs.filters.has('wandering')))
        {
            await page.keyboard.press('Enter')
            await page.waitForFunction(() => window.game.inputs.filters.has('wandering'), { timeout: 10000 })
        }

        // Test live driving (forward, steering, brake, reverse, jump) in all 4 camera modes
        const drivingStats = []
        for(const entry of modeEntries)
        {
            const modeId = entry.id
            await page.locator(`.js-camera-mode-btn[data-camera-mode="${entry.key}"]`).click()
            await page.waitForTimeout(700)

            const startState = await page.evaluate(() =>
            {
                const pv = window.game.physicalVehicle
                return { vx: pv.position.x, vy: pv.position.y, vz: pv.position.z }
            })

            await page.keyboard.down('KeyW')
            await page.waitForTimeout(500)
            await page.keyboard.down('KeyA')
            await page.waitForTimeout(350)
            await page.keyboard.up('KeyA')
            await page.keyboard.up('KeyW')

            const midState = await page.evaluate(() =>
            {
                const pv = window.game.physicalVehicle
                const cam = window.game.view.camera
                const floorH = window.game.world.floor.getHeightAt(cam.position.x, cam.position.z)
                return {
                    vx: pv.position.x,
                    vy: pv.position.y,
                    vz: pv.position.z,
                    cx: cam.position.x,
                    cy: cam.position.y,
                    cz: cam.position.z,
                    floorH,
                    nan: Number.isNaN(cam.position.x) || Number.isNaN(cam.position.y) || Number.isNaN(cam.position.z)
                }
            })

            await page.keyboard.down('Space')
            await page.waitForTimeout(180)
            await page.keyboard.up('Space')
            await page.keyboard.down('KeyS')
            await page.waitForTimeout(380)
            await page.keyboard.up('KeyS')
            await page.keyboard.press('KeyB')
            await page.waitForTimeout(300)

            const distMoved = Math.hypot(midState.vx - startState.vx, midState.vz - startState.vz)
            assert.equal(midState.nan, false, `Camera coordinates must stay valid in mode ${modeId}`)
            assert.ok(distMoved > 0.6, `Vehicle must drive forward in mode ${modeId} (moved ${distMoved.toFixed(2)})`)
            if(midState.floorH !== null)
                assert.ok(midState.cy >= midState.floorH + 0.15, `Camera must clear terrain height in mode ${modeId}`)
            if(modeId === 2)
                assert.ok(midState.cy >= midState.vy + 0.85, 'First-person camera must clear chassis roof')
            if(modeId === 3)
                assert.ok(midState.cy >= midState.vy + 20, 'Eagle-eye camera must remain elevated')

            drivingStats.push({ modeId, distMoved: Number(distMoved.toFixed(2)), camY: Number(midState.cy.toFixed(2)) })
        }
        console.log('4-mode driving telemetry:', drivingStats)

        // Test respawn / recovery (R key)
        await page.keyboard.press('r')
        await page.waitForTimeout(550)

        // Check HUD trigger & classic-nav layout (no overlap, no horizontal overflow)
        const layoutCheck = await page.evaluate(() =>
        {
            const overflow = document.documentElement.scrollWidth > window.innerWidth
            const nav = document.querySelector('.js-classic-nav')?.getBoundingClientRect()
            const menuBtn = document.querySelector('.js-menu-trigger')?.getBoundingClientRect()
            const mapBtn = document.querySelector('.js-map-trigger')?.getBoundingClientRect()
            return {
                overflow,
                navVisible: Boolean(nav && nav.height > 20),
                menuBelowNav: Boolean(nav && menuBtn && menuBtn.top >= nav.bottom - 2),
                mapBelowMenu: Boolean(menuBtn && mapBtn && mapBtn.top >= menuBtn.bottom - 2)
            }
        })
        assert.equal(layoutCheck.overflow, false, 'Desktop must have zero horizontal overflow')
        assert.equal(layoutCheck.navVisible, true, 'Classic nav must be visible')
        assert.equal(layoutCheck.menuBelowNav, true, 'Menu trigger must sit below Classic nav')
        assert.equal(layoutCheck.mapBelowMenu, true, 'Map trigger must stack cleanly below Menu trigger')

        // Regression test: verify Audio.update() never floods Howl._queue
        const maxQueueLength = await page.evaluate(() =>
        {
            const audio = window.game.audio
            if(!audio.initiated)
                audio.init()
            for(let i = 0; i < 200; i++)
                audio.update()
            let maxQ = 0
            audio.groups.forEach((group) =>
            {
                for(const item of group.items)
                {
                    if(item.howl?._queue?.length > maxQ)
                        maxQ = item.howl._queue.length
                }
            })
            return maxQ
        })
        assert.ok(maxQueueLength <= 2, `Howl._queue should stay bounded <= 2 (got ${maxQueueLength})`)

        // Pause software-emulated 3D rasterizer during rapid DOM UI interaction suite
        await page.evaluate(() => { window.game.rendering.paused = true })

        // Click through Classic Navigation -> Projects
        await page.locator('.js-classic-nav-btn[data-tab="projects"]').click()
        await page.waitForFunction(() => document.querySelector('.js-menu')?.classList.contains('is-displayed'))
        await page.waitForTimeout(200)

        // Check 11 projects and 5 category filters + search
        const allCardsCount = await page.locator('.js-portfolio-projects article.portfolio-card').count()
        assert.equal(allCardsCount, 11, 'Projects gallery must show all 11 verified projects')

        for(const category of [ 'Web', 'Mobile', 'Coursework', 'Client Work', 'Hardware' ])
        {
            await page.locator(`.js-portfolio-projects .js-project-filter[data-filter="${category}"]`).click({ force: true })
            const count = await page.locator('.js-portfolio-projects article.portfolio-card').count()
            assert.ok(count >= 1 && count <= 11, `Category ${category} must filter cleanly (got ${count})`)
        }
        await page.locator('.js-portfolio-projects .js-project-filter[data-filter="all"]').click({ force: true })
        await page.locator('.js-portfolio-projects .js-project-status-filter[data-status="In Development"]').click({ force: true })
        const inDevCount = await page.locator('.js-portfolio-projects article.portfolio-card').count()
        assert.ok(inDevCount >= 1 && inDevCount < 11, 'Status filter must narrow project cards cleanly')
        await page.locator('.js-portfolio-projects .js-project-status-filter[data-status="all"]').click({ force: true })
        await page.locator('.js-portfolio-projects .js-project-search').fill('Granbell')
        const searchCount = await page.locator('.js-portfolio-projects article.portfolio-card').count()
        assert.equal(searchCount, 1, 'Search for Granbell should match 1 project')
        await page.locator('.js-portfolio-projects .js-project-search').fill('')

        // Open Project Detail modal, test Next/Prev navigation & close it
        await page.locator('.js-portfolio-projects .js-open-project').first().click({ force: true })
        await page.waitForFunction(() => document.querySelector('.js-modal[data-name="project-detail"]')?.classList.contains('is-displayed'))
        const modalTitle = await page.locator('.js-portfolio-project-modal .title').textContent()
        assert.ok(modalTitle && modalTitle.trim().length > 3, 'Project detail modal must render project title')
        await page.locator('.js-portfolio-project-modal .js-modal-next').click({ force: true })
        const nextTitle = await page.locator('.js-portfolio-project-modal .title').textContent()
        assert.notEqual(nextTitle, modalTitle, 'Modal Next button must navigate to the next project')
        await page.locator('.js-portfolio-project-modal .js-modal-prev').click({ force: true })
        assert.equal(await page.locator('.js-portfolio-project-modal .title').textContent(), modalTitle, 'Modal Prev button must return to previous project')
        await page.locator('.js-modal[data-name="project-detail"] .js-close').click({ force: true })
        await page.waitForTimeout(350)

        // Reopen menu & check Skills Explorer (5 categories, 24 skills, zero % bars)
        await page.evaluate(() => window.game.menu.open('skills'))
        await page.waitForFunction(() => document.querySelector('.js-menu')?.classList.contains('is-displayed'))
        await page.waitForTimeout(250)
        const skillText = await page.locator('.js-portfolio-skills').textContent()
        assert.equal(skillText.includes('%'), false, 'Skills Explorer must contain zero fabricated % ratings')
        const catButtons = await page.locator('.js-portfolio-skills .js-skill-cat-btn').count()
        assert.equal(catButtons, 6, 'Skills Explorer must have All + 5 categories (6 buttons)')
        await page.locator('.js-portfolio-skills .js-skill-cat-btn[data-category="backend-databases"]').click({ force: true })
        await page.locator('.js-portfolio-skills .js-skill-card').first().click({ force: true })
        const inspectorText = await page.locator('.js-portfolio-skills .skill-inspector-box').textContent()
        assert.ok(inspectorText && inspectorText.includes('Selected Technology:'), 'Clicking a skill card must populate cross-referenced inspector')

        // Journey Timeline (5 milestones)
        await page.locator('.js-menu .js-navigation-item[data-name="journey"]').click({ force: true })
        await page.waitForTimeout(200)
        const milestoneCount = await page.locator('.js-portfolio-journey .portfolio-milestone').count()
        assert.equal(milestoneCount, 5, 'Journey Timeline must display 5 verified milestones')

        // Services & Contact
        await page.locator('.js-menu .js-navigation-item[data-name="services"]').click({ force: true })
        await page.waitForTimeout(200)
        const serviceCount = await page.locator('.js-portfolio-services .portfolio-card').count()
        assert.equal(serviceCount, 6, 'Services view must display 6 services')

        await page.locator('.js-menu .js-navigation-item[data-name="contact"]').click({ force: true })
        await page.waitForTimeout(200)
        const mailtoHref = await page.locator('.js-portfolio-contact a[href^="mailto:"]').first().getAttribute('href')
        const telHref = await page.locator('.js-portfolio-contact a[href^="tel:"]').first().getAttribute('href')
        assert.equal(mailtoHref, 'mailto:sanjayalasnan327@gmail.com')
        assert.equal(telHref, 'tel:+94711814100')

        // Portfolio Quick Guide (10 offline Q&As)
        await page.locator('.js-menu .js-navigation-item[data-name="guide"]').click({ force: true })
        await page.waitForTimeout(200)
        const qaCount = await page.locator('.js-portfolio-guide .portfolio-faq-item').count()
        assert.equal(qaCount, 10, 'Portfolio Quick Guide must display all 10 fixed offline Q&As')
        await page.locator('.js-portfolio-guide .js-guide-toggle').nth(2).click({ force: true })
        await page.locator('.js-portfolio-guide .js-guide-action').first().click({ force: true })
        await page.waitForTimeout(250)

        // Home Discovery + Easter Egg
        await page.locator('.js-menu .js-navigation-item[data-name="home"]').click({ force: true })
        await page.waitForTimeout(200)
        await page.locator('.js-portfolio-home .js-easter-egg-btn').click({ force: true })
        const discoveryText = await page.locator('.js-portfolio-home .js-discovery-slot').textContent()
        assert.ok(discoveryText && discoveryText.includes('Portfolio Discovery'), 'Discovery box must render progress')

        // Close Menu -> Toggle Reader View -> Check synchronized reader -> Toggle back to 3D World
        await page.locator('.js-menu .js-close').click({ force: true })
        await page.waitForTimeout(300)
        await page.locator('.js-reader-toggle').click({ force: true })
        await page.waitForFunction(() => document.documentElement.classList.contains('is-portfolio-reader'))
        const readerProjects = await page.locator('#accessible-portfolio article.portfolio-card').count()
        assert.equal(readerProjects, 11, 'Reader View must render all 11 projects')
        await page.locator('#accessible-portfolio .js-copy-email').first().click({ force: true })
        const copyFeedback = await page.locator('#accessible-portfolio .js-copy-status').first().textContent()
        assert.ok(copyFeedback && copyFeedback.toLowerCase().includes('copied'), 'Copy Email button must confirm action')
        await page.locator('.js-reader-toggle').click({ force: true })
        await page.waitForFunction(() => !document.documentElement.classList.contains('is-portfolio-reader'))

        assert.equal(pageErrors.length, 0, `Unexpected desktop pageerrors: ${pageErrors.join(' | ')}`)
        const fatalConsole = consoleErrors.filter(err => !err.includes('WebSocket') && !err.includes('favicon'))
        assert.equal(fatalConsole.length, 0, `Unexpected desktop console errors: ${fatalConsole.join(' | ')}`)
        await context.close()

        // --- 2. MOBILE RESPONSIVE (390x844) ---
        const mobileCtx = await browser.newContext({
            viewport: { width: 390, height: 844 },
            deviceScaleFactor: 3,
            isMobile: true,
            hasTouch: true
        })
        const mobilePage = await mobileCtx.newPage()
        mobilePage.setDefaultTimeout(20000)
        const mobileErrors = []
        mobilePage.on('pageerror', err => mobileErrors.push(err.message))

        await mobilePage.goto(PREVIEW_URL, { waitUntil: 'domcontentloaded' })
        await mobilePage.waitForFunction(() => Boolean(window.game && window.game.portfolioUI), { timeout: 25000 })
        await mobilePage.waitForTimeout(1000)

        const mobileCheck = await mobilePage.evaluate(() => ({
            overflow: document.documentElement.scrollWidth > window.innerWidth,
            dpr: window.game.viewport.pixelRatio
        }))
        assert.equal(mobileCheck.overflow, false, 'Mobile layout must have zero horizontal overflow')
        assert.ok(mobileCheck.dpr <= 1.5, `Mobile DPR must be capped <= 1.5 (got ${mobileCheck.dpr})`)

        // Mobile camera button toggle
        assert.equal(await mobilePage.locator('.js-camera-mobile-btn').isVisible(), true, 'Mobile camera button must be visible on touch viewports')
        const mobileModeBefore = await mobilePage.evaluate(() => window.game.view.mode)
        await mobilePage.locator('.js-camera-mobile-btn').click({ force: true })
        await mobilePage.waitForTimeout(200)
        assert.notEqual(await mobilePage.evaluate(() => window.game.view.mode), mobileModeBefore, 'Mobile camera button must cycle camera mode')

        await mobilePage.evaluate(() => { window.game.rendering.paused = true })
        const mobileNavToggle = mobilePage.locator('.js-classic-mobile-toggle')
        if(await mobileNavToggle.isVisible())
        {
            await mobileNavToggle.click({ force: true })
            await mobilePage.waitForFunction(() => document.querySelector('.js-classic-nav-links')?.classList.contains('is-mobile-open'))
        }
        await mobilePage.locator('.js-classic-nav-btn[data-tab="projects"]').click({ force: true })
        await mobilePage.waitForFunction(() => document.querySelector('.js-menu')?.classList.contains('is-displayed'))
        assert.equal(await mobilePage.locator('.js-portfolio-projects article.portfolio-card').count(), 11)
        assert.equal(mobileErrors.length, 0, `Unexpected mobile pageerrors: ${mobileErrors.join(' | ')}`)
        await mobileCtx.close()
    }
    finally
    {
        await browser.close()
    }
}

async function runWebGLFallbackCheck()
{
    const browser = await chromium.launch({
        headless: true,
        args: [ '--disable-webgl', '--disable-webgl2', '--no-sandbox' ]
    })

    try
    {
        const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
        const page = await context.newPage()
        const pageErrors = []
        page.on('pageerror', err => pageErrors.push(err.message))

        await page.goto(PREVIEW_URL, { waitUntil: 'domcontentloaded' })
        await page.waitForFunction(() => document.documentElement.classList.contains('is-webgl-fallback'), { timeout: 15000 })
        await page.waitForTimeout(400)

        const readerVisible = await page.locator('#accessible-portfolio').isVisible()
        const projectCount = await page.locator('#accessible-portfolio article.portfolio-card').count()
        assert.equal(readerVisible, true, 'WebGL fallback must expose #accessible-portfolio automatically')
        assert.equal(projectCount, 11, 'WebGL fallback must render all 11 projects')
        assert.equal(pageErrors.length, 0, `WebGL fallback should not throw uncaught pageerror: ${pageErrors.join(' | ')}`)

        await context.close()
    }
    finally
    {
        await browser.close()
    }
}

const server = await startPreviewServer()
try
{
    await runDesktopAndMobileChecks()
    await runWebGLFallbackCheck()
    console.log('Playwright headless Chromium E2E checks passed (Desktop 1440x900, Mobile 390x844, and WebGL Fallback Mode).')
}
finally
{
    server.kill('SIGTERM')
}
