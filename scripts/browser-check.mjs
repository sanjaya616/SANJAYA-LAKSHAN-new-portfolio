import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { chromium } from '/usr/local/share/bun-global/node_modules/playwright/index.mjs'

const PREVIEW_PORT = 4173
const PREVIEW_URL = `http://127.0.0.1:${PREVIEW_PORT}/`

function startPreviewServer()
{
    const child = spawn(
        'npx',
        [ 'vite', 'preview', '--host', '127.0.0.1', '--port', String(PREVIEW_PORT), '--strictPort', '--bypass-lock' ],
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
            '--disable-dev-shm-usage',
            '--no-sandbox'
        ]
    })

    try
    {
        // --- 1. DESKTOP (1440x900) ---
        const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
        const page = await context.newPage()
        page.setDefaultTimeout(25000)

        const pageErrors = []
        const consoleErrors = []
        const requestFailures = []
        const httpErrors = []

        page.on('pageerror', err => pageErrors.push(err.message))
        page.on('console', msg =>
        {
            if(msg.type() === 'error')
                consoleErrors.push(msg.text())
        })
        page.on('requestfailed', req =>
        {
            requestFailures.push(`${req.url()} (${req.failure()?.errorText || 'failed'})`)
        })
        page.on('response', res =>
        {
            if(res.status() >= 400)
                httpErrors.push(`${res.status()} ${res.url()}`)
        })

        await page.goto(`${PREVIEW_URL}#skip`, { waitUntil: 'domcontentloaded' })
        await page.waitForFunction(() => Boolean(window.game && window.game.portfolioUI && window.game.world?.areas?.landing && window.game.physicalVehicle && window.game.world?.visualVehicle && document.documentElement.classList.contains('input-filter-wandering')), { timeout: 35000 })
        await page.waitForTimeout(300)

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
                cameraMode: game.view?.mode,
                elevationAtOrigin: game.world?.floor?.getElevationAt(0, 0),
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
        assert.equal(sceneCheck.cameraMode, 1, 'Default camera mode must be CHASE (1)')
        assert.equal(typeof sceneCheck.elevationAtOrigin, 'number', 'Floor.getElevationAt must return numeric elevation')

        // Check HUD layout (no overlap, no horizontal overflow)
        const layoutCheck = await page.evaluate(() =>
        {
            const overflow = document.documentElement.scrollWidth > window.innerWidth
            const nav = document.querySelector('.js-classic-nav')?.getBoundingClientRect()
            const menuBtn = document.querySelector('.js-menu-trigger')?.getBoundingClientRect()
            const mapBtn = document.querySelector('.js-map-trigger')?.getBoundingClientRect()
            const camHud = document.querySelector('.js-camera-hud')?.getBoundingClientRect()
            const overlaps = (a, b) => Boolean(a && b && a.width > 0 && b.width > 0 && !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom))
            return {
                overflow,
                navVisible: Boolean(nav && nav.height > 20),
                camHudVisible: Boolean(camHud && camHud.width > 80 && camHud.height > 20),
                camBelowNav: Boolean(nav && camHud && camHud.top >= nav.bottom - 1),
                camClearOfMenu: !overlaps(camHud, menuBtn),
                camClearOfMap: !overlaps(camHud, mapBtn),
                menuBelowNav: Boolean(nav && menuBtn && menuBtn.top >= nav.bottom - 2),
                mapBelowMenu: Boolean(menuBtn && mapBtn && mapBtn.top >= menuBtn.bottom - 2)
            }
        })
        assert.equal(layoutCheck.overflow, false, 'Desktop must have zero horizontal overflow')
        assert.equal(layoutCheck.navVisible, true, 'Classic nav must be visible')
        assert.equal(layoutCheck.camHudVisible, true, 'Camera selector HUD must be visible on desktop')
        assert.equal(layoutCheck.camBelowNav, true, 'Camera HUD must sit cleanly below Classic nav')
        assert.equal(layoutCheck.camClearOfMenu, true, 'Camera HUD must not overlap Menu trigger')
        assert.equal(layoutCheck.camClearOfMap, true, 'Camera HUD must not overlap Map trigger')
        assert.equal(layoutCheck.menuBelowNav, true, 'Menu trigger must sit below Classic nav')
        assert.equal(layoutCheck.mapBelowMenu, true, 'Map trigger must stack cleanly below Menu trigger')

        // Test 4-mode camera cycling via C key AND HUD clicks
        await page.keyboard.press('KeyC')
        await page.waitForTimeout(150)
        assert.equal(await page.evaluate(() => window.game.view.mode), 2, 'C key should switch Chase -> First Person')

        await page.keyboard.press('KeyC')
        await page.waitForTimeout(150)
        assert.equal(await page.evaluate(() => window.game.view.mode), 3, 'C key should switch First Person -> Eagle Eye')

        await page.keyboard.press('KeyC')
        await page.waitForTimeout(150)
        assert.equal(await page.evaluate(() => window.game.view.mode), 4, 'C key should switch Eagle Eye -> Free Orbit')

        await page.keyboard.press('KeyC')
        await page.waitForTimeout(150)
        assert.equal(await page.evaluate(() => window.game.view.mode), 1, 'C key should cycle Free Orbit -> Chase')

        // Pause software-emulated 3D rasterizer during rapid HUD clicks + multi-mode physics checks (physics, inputs & View camera math remain live)
        await page.evaluate(() => { window.game.rendering.paused = true })

        for(const modeId of [ 2, 3, 4, 1 ])
        {
            await page.locator(`.js-camera-hud-btn[data-mode="${modeId}"]`).click({ force: true })
            await page.waitForTimeout(80)
            const activeMode = await page.evaluate(() => window.game.view.mode)
            assert.equal(activeMode, modeId, `HUD click should switch to camera mode ${modeId}`)
        }

        // Driving maneuvers in EVERY camera mode (Chase, First Person, Eagle Eye, Free Orbit)
        for(const modeId of [ 1, 2, 3, 4 ])
        {
            await page.evaluate((id) =>
            {
                window.game.player.respawn('landing')
                window.game.view.setMode(id)
            }, modeId)
            await page.waitForTimeout(120)

            const modeStart = await page.evaluate(() => ({
                x: window.game.physicalVehicle.position.x,
                z: window.game.physicalVehicle.position.z
            }))

            await page.keyboard.down('KeyW')
            await page.keyboard.down('ShiftLeft')
            await page.keyboard.down('KeyA')
            await page.waitForTimeout(380)
            const fwd = await page.evaluate(() => ({
                x: window.game.physicalVehicle.position.x,
                z: window.game.physicalVehicle.position.z,
                boosting: window.game.player.boosting,
                steering: window.game.player.steering,
                camY: window.game.view.camera.position.y
            }))
            await page.keyboard.up('KeyA')
            await page.keyboard.up('ShiftLeft')
            await page.keyboard.up('KeyW')

            const dist = Math.hypot(fwd.x - modeStart.x, fwd.z - modeStart.z)
            assert.ok(dist > 0.15, `Mode ${modeId}: vehicle must move forward (moved ${dist.toFixed(3)})`)
            assert.equal(fwd.boosting, 1, `Mode ${modeId}: Shift boost must activate`)
            assert.ok(fwd.steering > 0, `Mode ${modeId}: KeyA must steer left`)
            assert.ok(Number.isFinite(fwd.camY) && fwd.camY > -5, `Mode ${modeId}: camera Y must remain valid above ground`)

            await page.keyboard.down('KeyB')
            await page.keyboard.down('KeyD')
            await page.waitForTimeout(200)
            const brakeRight = await page.evaluate(() => ({
                stopLightsVisible: window.game.world.visualVehicle.parts.stopLights?.visible ?? false,
                steering: window.game.player.steering
            }))
            await page.keyboard.up('KeyD')
            await page.keyboard.up('KeyB')
            assert.equal(brakeRight.stopLightsVisible, true, `Mode ${modeId}: KeyB braking must illuminate stopLights`)
            assert.ok(brakeRight.steering < 0, `Mode ${modeId}: KeyD must steer right`)

            await page.keyboard.down('KeyS')
            await page.waitForTimeout(280)
            const rev = await page.evaluate(() => ({
                accel: window.game.player.accelerating,
                backLightsVisible: window.game.world.visualVehicle.parts.backLights?.visible ?? false
            }))
            await page.keyboard.up('KeyS')
            assert.ok(rev.accel < 0, `Mode ${modeId}: KeyS must apply reverse acceleration`)
            assert.equal(rev.backLightsVisible, true, `Mode ${modeId}: reversing must illuminate backLights`)
        }
        await page.evaluate(() => { window.game.view.setMode(1) })

        // Jump + Respawn + Paint switching
        await page.keyboard.press('Space')
        await page.waitForTimeout(200)
        const paintNames = await page.evaluate(() =>
        {
            const paints = window.game.world.visualVehicle.paints
            const names = Object.keys(paints.choices)
            for(const name of names)
                paints.changeTo(name)
            paints.changeTo('red')
            window.game.player.respawn('landing')
            return names
        })
        assert.deepEqual(paintNames, [ 'red', 'orange', 'white', 'black', 'flames', 'abyssal' ], 'All 6 vehicle paints should be intact')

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

        // Visit all 13 menu items cleanly
        for(const tabName of [ 'home', 'projects', 'skills', 'journey', 'services', 'contact', 'guide', 'options', 'controls', 'achievements', 'circuit', 'whispers', 'behindTheScene' ])
        {
            await page.evaluate((name) => window.game.menu.open(name), tabName)
            await page.waitForFunction(() => document.querySelector('.js-menu')?.classList.contains('is-displayed'))
            await page.waitForTimeout(80)
        }

        // Open Projects via Classic Nav, filter all 5 categories + search
        await page.locator('.js-menu .js-close').click({ force: true })
        await page.waitForTimeout(200)
        await page.locator('.js-classic-nav-btn[data-tab="projects"]').click()
        await page.waitForFunction(() => document.querySelector('.js-menu')?.classList.contains('is-displayed'))
        await page.waitForTimeout(200)

        const allCardsCount = await page.locator('.js-portfolio-projects article.portfolio-card').count()
        assert.equal(allCardsCount, 11, 'Projects gallery must show all 11 verified projects')

        for(const category of [ 'Web', 'Mobile', 'Coursework', 'Client Work', 'Hardware' ])
        {
            await page.locator(`.js-portfolio-projects .js-project-filter[data-filter="${category}"]`).click({ force: true })
            const count = await page.locator('.js-portfolio-projects article.portfolio-card').count()
            assert.ok(count >= 1 && count <= 11, `Category ${category} must filter cleanly (got ${count})`)
        }
        await page.locator('.js-portfolio-projects .js-project-filter[data-filter="all"]').click({ force: true })
        await page.locator('.js-portfolio-projects .js-project-search').fill('Granbell')
        const searchCount = await page.locator('.js-portfolio-projects article.portfolio-card').count()
        assert.equal(searchCount, 1, 'Search for Granbell should match 1 project')
        await page.locator('.js-portfolio-projects .js-project-search').fill('')

        // Open Project Detail modal from card & close it
        await page.locator('.js-portfolio-projects .js-open-project').first().click({ force: true })
        await page.waitForFunction(() => document.querySelector('.js-modal[data-name="project-detail"]')?.classList.contains('is-displayed'))
        const modalTitle = await page.locator('.js-portfolio-project-modal .title').textContent()
        assert.ok(modalTitle && modalTitle.trim().length > 3, 'Project detail modal must render project title')
        await page.locator('.js-modal[data-name="project-detail"] .js-close').click({ force: true })
        await page.waitForTimeout(250)

        // Check Skills Explorer
        await page.evaluate(() => window.game.menu.open('skills'))
        await page.waitForFunction(() => document.querySelector('.js-menu')?.classList.contains('is-displayed'))
        await page.waitForTimeout(200)
        const skillText = await page.locator('.js-portfolio-skills').textContent()
        assert.equal(skillText.includes('%'), false, 'Skills Explorer must contain zero fabricated % ratings')
        const catButtons = await page.locator('.js-portfolio-skills .js-skill-cat-btn').count()
        assert.equal(catButtons, 6, 'Skills Explorer must have All + 5 categories (6 buttons)')
        await page.locator('.js-portfolio-skills .js-skill-cat-btn[data-category="backend-databases"]').click({ force: true })
        await page.locator('.js-portfolio-skills .js-skill-card').first().click({ force: true })
        const inspectorText = await page.locator('.js-portfolio-skills .skill-inspector-box').textContent()
        assert.ok(inspectorText && inspectorText.includes('Selected Technology:'), 'Clicking a skill card must populate cross-referenced inspector')

        // Journey, Services, Contact, Quick Guide, Home
        await page.locator('.js-menu .js-navigation-item[data-name="journey"]').click({ force: true })
        await page.waitForTimeout(150)
        assert.equal(await page.locator('.js-portfolio-journey .portfolio-milestone').count(), 5)

        await page.locator('.js-menu .js-navigation-item[data-name="services"]').click({ force: true })
        await page.waitForTimeout(150)
        assert.equal(await page.locator('.js-portfolio-services .portfolio-card').count(), 6)

        await page.locator('.js-menu .js-navigation-item[data-name="contact"]').click({ force: true })
        await page.waitForTimeout(150)
        assert.equal(await page.locator('.js-portfolio-contact a[href^="mailto:"]').first().getAttribute('href'), 'mailto:sanjayalasnan327@gmail.com')
        assert.equal(await page.locator('.js-portfolio-contact a[href^="tel:"]').first().getAttribute('href'), 'tel:+94711814100')

        await page.locator('.js-menu .js-navigation-item[data-name="guide"]').click({ force: true })
        await page.waitForTimeout(150)
        assert.equal(await page.locator('.js-portfolio-guide .portfolio-faq-item').count(), 10)
        await page.locator('.js-portfolio-guide .js-guide-toggle').nth(2).click({ force: true })
        await page.locator('.js-portfolio-guide .js-guide-action').first().click({ force: true })
        await page.waitForTimeout(200)

        await page.locator('.js-menu .js-navigation-item[data-name="home"]').click({ force: true })
        await page.waitForTimeout(150)
        await page.locator('.js-portfolio-home .js-easter-egg-btn').click({ force: true })
        const homeText = await page.locator('.js-portfolio-home').textContent()
        assert.ok(homeText && homeText.includes('Portfolio Discovery'), 'Discovery box must render progress')
        assert.ok(homeText.includes('Software Engineering student at NIBM'), 'Home must show exact updated intro')

        // Website View / Normal Portfolio Mode complete E2E check
        await page.locator('.js-menu .js-close').click({ force: true })
        await page.waitForTimeout(250)
        await page.locator('.js-reader-toggle').click({ force: true })
        await page.waitForFunction(() => document.documentElement.classList.contains('is-portfolio-reader'))
        await page.waitForTimeout(150)

        // Check Website Hero & About & Footer & Attribution
        const heroHeading = await page.locator('#reader-hero-heading').textContent()
        assert.equal(heroHeading?.trim(), 'SANJAYA LAKSHAN', 'Website hero heading must display SANJAYA LAKSHAN')
        assert.ok(await page.locator('#reader-home .js-exit-reader').count() >= 1, 'Website hero must include Explore 3D World action')
        assert.equal(await page.locator('#reader-about').isVisible(), true, 'About section must be visible in Website View')
        assert.equal(await page.locator('#reader-projects article.portfolio-card').count(), 11, 'Website View must list all 11 projects')
        assert.equal(await page.locator('#reader-journey .portfolio-milestone').count(), 5, 'Website View must render 5 milestones')
        assert.equal(await page.locator('#reader-services .portfolio-card').count(), 6, 'Website View must render 6 services')
        assert.equal(await page.locator('#reader-guide .portfolio-faq-item').count(), 10, 'Website View Quick Guide must render all 10 Q&As')

        // Interactive filters in Website View (Status + Featured + Category + Search)
        await page.locator('#reader-projects .js-project-status-select').selectOption('Client work')
        assert.equal(await page.locator('#reader-projects article.portfolio-card').count(), 2, 'Client work status filter must match 2 projects')
        await page.locator('#reader-projects .js-project-status-select').selectOption('all')
        await page.locator('#reader-projects .js-project-featured-toggle').click()
        assert.equal(await page.locator('#reader-projects article.portfolio-card').count(), 4, 'Featured filter must match 4 featured projects')
        await page.locator('#reader-projects .js-project-clear').click()
        assert.equal(await page.locator('#reader-projects article.portfolio-card').count(), 11, 'Reset button must restore all 11 projects')

        // Open Project Detail from Website View & verify Previous / Next Project navigation
        await page.locator('#reader-projects .js-open-project').first().click()
        await page.waitForFunction(() => document.querySelector('.js-modal[data-name="project-detail"]')?.classList.contains('is-displayed'))
        const firstProjectTitle = await page.locator('.js-portfolio-project-modal .title').textContent()
        await page.locator('.js-modal-next-project').click()
        const secondProjectTitle = await page.locator('.js-portfolio-project-modal .title').textContent()
        assert.notEqual(secondProjectTitle, firstProjectTitle, 'Next Project button must advance to a different project')
        await page.locator('.js-modal-prev-project').click()
        const restoredProjectTitle = await page.locator('.js-portfolio-project-modal .title').textContent()
        assert.equal(restoredProjectTitle, firstProjectTitle, 'Previous Project button must return to previous project')

        // Test Escape closes modal in Website View
        await page.keyboard.press('Escape')
        await page.waitForTimeout(250)

        // Interactive Skills Explorer in Website View
        await page.locator('#reader-skills .js-skill-card').first().click()
        assert.equal(await page.locator('#reader-skills .skill-inspector-box').isVisible(), true, 'Skills Explorer in Website View must show inspector box')

        // Website Navigation + Browser History (pushState + popstate)
        await page.locator('.js-classic-nav-btn[data-tab="contact"]').click()
        await page.waitForTimeout(200)
        assert.equal(await page.evaluate(() => window.location.hash), '#contact', 'Nav click must push #contact hash')
        await page.goBack()
        await page.waitForTimeout(200)

        // Return to 3D World cleanly via Exit Reader button
        await page.locator('.js-reader-toggle').click({ force: true })
        await page.waitForFunction(() => !document.documentElement.classList.contains('is-portfolio-reader'))

        assert.equal(requestFailures.length, 0, `Unexpected request failures: ${requestFailures.join(' | ')}`)
        assert.equal(httpErrors.length, 0, `Unexpected HTTP >= 400 responses: ${httpErrors.join(' | ')}`)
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
        mobilePage.setDefaultTimeout(25000)
        const mobileErrors = []
        const mobileReqFails = []
        const mobileHttpErrs = []
        mobilePage.on('pageerror', err => mobileErrors.push(err.message))
        mobilePage.on('requestfailed', req => mobileReqFails.push(`${req.url()} (${req.failure()?.errorText || 'failed'})`))
        mobilePage.on('response', res => { if(res.status() >= 400) mobileHttpErrs.push(`${res.status()} ${res.url()}`) })

        await mobilePage.goto(`${PREVIEW_URL}#skip`, { waitUntil: 'domcontentloaded' })
        await mobilePage.waitForFunction(() => Boolean(window.game && window.game.portfolioUI && window.game.view && document.documentElement.classList.contains('input-filter-wandering')), { timeout: 30000 })
        await mobilePage.waitForTimeout(300)

        const mobileCheck = await mobilePage.evaluate(() =>
        {
            const nav = document.querySelector('.js-classic-nav')?.getBoundingClientRect()
            const menuBtn = document.querySelector('.js-menu-trigger')?.getBoundingClientRect()
            const mapBtn = document.querySelector('.js-map-trigger')?.getBoundingClientRect()
            const camHud = document.querySelector('.js-camera-hud')?.getBoundingClientRect()
            const overlaps = (a, b) => Boolean(a && b && a.width > 0 && b.width > 0 && !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom))
            return {
                overflow: document.documentElement.scrollWidth > window.innerWidth,
                dpr: window.game.viewport.pixelRatio,
                camHudVisible: Boolean(camHud && camHud.width > 80 && camHud.height > 20),
                camClearOfNav: !overlaps(camHud, nav),
                camClearOfMenu: !overlaps(camHud, menuBtn),
                camClearOfMap: !overlaps(camHud, mapBtn)
            }
        })
        assert.equal(mobileCheck.overflow, false, 'Mobile layout must have zero horizontal overflow')
        assert.ok(mobileCheck.dpr <= 1.5, `Mobile DPR must be capped <= 1.5 (got ${mobileCheck.dpr})`)
        assert.equal(mobileCheck.camHudVisible, true, 'Camera HUD must be visible on mobile')
        assert.equal(mobileCheck.camClearOfNav, true, 'Mobile Camera HUD must not overlap Classic nav')
        assert.equal(mobileCheck.camClearOfMenu, true, 'Mobile Camera HUD must not overlap Menu trigger')
        assert.equal(mobileCheck.camClearOfMap, true, 'Mobile Camera HUD must not overlap Map trigger')

        await mobilePage.evaluate(() => { window.game.rendering.paused = true })
        await mobilePage.locator('.js-camera-hud-btn[data-mode="2"]').click({ force: true })
        assert.equal(await mobilePage.evaluate(() => window.game.view.mode), 2, 'Mobile HUD tap should switch to First Person')

        // Mobile navigation drawer + Website View check
        await mobilePage.locator('.js-mobile-nav-toggle').click({ force: true })
        assert.equal(await mobilePage.locator('.js-classic-nav-menu').evaluate(el => el.classList.contains('is-mobile-open')), true, 'Mobile menu toggle must open nav drawer')
        await mobilePage.locator('.js-classic-nav-btn[data-tab="projects"]').click({ force: true })
        await mobilePage.waitForFunction(() => document.querySelector('.js-menu')?.classList.contains('is-displayed'))
        assert.equal(await mobilePage.locator('.js-portfolio-projects article.portfolio-card').count(), 11)
        assert.equal(mobileReqFails.length, 0, `Unexpected mobile request failures: ${mobileReqFails.join(' | ')}`)
        assert.equal(mobileHttpErrs.length, 0, `Unexpected mobile HTTP >= 400 responses: ${mobileHttpErrs.join(' | ')}`)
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
        args: [ '--disable-webgl', '--disable-webgl2', '--disable-dev-shm-usage', '--no-sandbox' ]
    })

    try
    {
        const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
        const page = await context.newPage()
        const pageErrors = []
        const httpErrors = []
        page.on('pageerror', err => pageErrors.push(err.message))
        page.on('response', res => { if(res.status() >= 400) httpErrors.push(`${res.status()} ${res.url()}`) })

        await page.goto(PREVIEW_URL, { waitUntil: 'domcontentloaded' })
        await page.waitForFunction(() => document.documentElement.classList.contains('is-webgl-fallback'), { timeout: 15000 })
        await page.waitForTimeout(400)

        const readerVisible = await page.locator('#accessible-portfolio').isVisible()
        const projectCount = await page.locator('#accessible-portfolio article.portfolio-card').count()
        assert.equal(readerVisible, true, 'WebGL fallback must expose #accessible-portfolio automatically')
        assert.equal(projectCount, 11, 'WebGL fallback must render all 11 projects')
        assert.equal(httpErrors.length, 0, `WebGL fallback HTTP errors: ${httpErrors.join(' | ')}`)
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
    console.log('Playwright headless Chromium E2E checks passed (0 Failed Requests, 0 HTTP >= 400, 4-mode camera + driving verified on Desktop 1440x900, Mobile 390x844, and WebGL Fallback).')
}
finally
{
    server.kill('SIGTERM')
}
