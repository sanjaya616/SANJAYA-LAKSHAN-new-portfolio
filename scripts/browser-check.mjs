import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { chromium } from '/usr/local/share/bun-global/node_modules/playwright/index.mjs'

const TEST_PORT = 4174
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`

function startFullStackServer()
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
            reject(new Error('Timed out waiting for Express full-stack server'))
        }, 20000)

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
            reject(new Error(`Server exited prematurely with code ${code}`))
        })
    })
}

async function runApiAndSeoChecks()
{
    const healthRes = await fetch(`${BASE_URL}/api/health`)
    assert.equal(healthRes.status, 200, '/api/health must return 200')
    const healthJson = await healthRes.json()
    assert.equal(healthJson.ok, true, '/api/health must return { ok: true }')

    const portfolioRes = await fetch(`${BASE_URL}/api/portfolio`)
    assert.equal(portfolioRes.status, 200, '/api/portfolio must return 200')
    const portfolioJson = await portfolioRes.json()
    assert.equal(portfolioJson.profile.displayName, 'SANJAYA LAKSHAN')
    assert.ok(portfolioJson.projects.length >= 11, 'Cloud SQL must contain seeded projects')

    const firstSlug = portfolioJson.projects[0].slug
    const detailRes = await fetch(`${BASE_URL}/api/portfolio/projects/${encodeURIComponent(firstSlug)}`)
    assert.equal(detailRes.status, 200, '/api/portfolio/projects/:slug must return 200')
    const detailJson = await detailRes.json()
    assert.equal(detailJson.project.slug, firstSlug)

    // Unauthenticated admin request must fail closed (401/403)
    const adminUnauth = await fetch(`${BASE_URL}/api/admin/overview`)
    assert.ok(adminUnauth.status === 401 || adminUnauth.status === 403, 'Unauthenticated admin endpoint must reject')

    // Valid contact form POST persistence test
    const contactRes = await fetch(`${BASE_URL}/api/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            senderName: 'Playwright QA',
            senderEmail: 'qa-check@example.com',
            subject: 'Automated E2E Contact Verification',
            message: 'Verifying validated Cloud SQL contact message persistence during E2E test.'
        })
    })
    assert.equal(contactRes.status, 201, '/api/contact must accept valid submission with 201')

    // SEO & 404 routes
    const sitemapRes = await fetch(`${BASE_URL}/sitemap.xml`)
    assert.equal(sitemapRes.status, 200)
    const sitemapXml = await sitemapRes.text()
    assert.ok(sitemapXml.includes(`/projects/${firstSlug}`), 'sitemap.xml must include project case study URLs')

    const robotsRes = await fetch(`${BASE_URL}/robots.txt`)
    assert.equal(robotsRes.status, 200)
    assert.ok((await robotsRes.text()).includes('Sitemap:'))

    const guideRes = await fetch(`${BASE_URL}/guide`)
    assert.equal(guideRes.status, 200, '/guide must return 200')

    const notFoundRes = await fetch(`${BASE_URL}/this-route-does-not-exist-404`)
    assert.equal(notFoundRes.status, 404, 'Unknown SPA route must return HTTP 404')

    console.log('Full-stack API, auth fail-closed, contact DB persistence, sitemap/robots, and HTTP 404 checks passed.')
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
        const failedAssetRequests = []
        page.on('pageerror', err => pageErrors.push(err.stack || err.message))
        page.on('console', msg =>
        {
            if(msg.type() === 'error')
                consoleErrors.push(msg.text())
        })
        page.on('response', res =>
        {
            const url = res.url()
            if(res.status() >= 400 && !url.includes('this-route-does-not-exist') && !url.includes('/api/auth/me') && !url.includes('non-existent-case-study-check'))
                failedAssetRequests.push(`${res.status()} ${url}`)
        })

        // Support deterministic Gamepad R3 input testing
        await page.addInitScript(() =>
        {
            window.__mockGamepad = null
            const origGetGamepads = navigator.getGamepads?.bind(navigator)
            navigator.getGamepads = () => (window.__mockGamepad ? [ window.__mockGamepad ] : (origGetGamepads ? origGetGamepads() : []))
        })

        await page.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded' })
        await page.waitForFunction(() => Boolean(window.game && window.game.portfolioUI && window.game.world?.areas?.landing && window.game.world?.visualVehicle?.parts?.chassis && window.game.physicalVehicle), { timeout: 30000 })
        await page.waitForTimeout(800)

        // Check Canvas & 3D Scene / Workstation / Reveal readiness
        const canvasRect = await page.evaluate(() =>
        {
            const rect = document.querySelector('.js-canvas')?.getBoundingClientRect()
            return rect ? { width: rect.width, height: rect.height } : null
        })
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

        // Check restored Bruno Simon vehicle GLB hierarchy & strictly 2 camera modes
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
                defaultCameraMode: window.game.view.mode,
                camBtnCount: document.querySelectorAll('.js-camera-mode-btn').length
            }
        })
        console.log('Vehicle & 2-camera audit:', vehicleCheck)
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
        assert.equal(vehicleCheck.camBtnCount, 2, 'HUD camera selector must contain strictly 2 modes (CHASE, FIRST PERSON)')

        // Pause continuous CPU SwiftShader rasterization while keeping ticker/physics/camera/inputs at 60Hz
        await page.evaluate(() => { window.game.rendering.paused = true })

        // Verify C key cycles strictly through CHASE(1) <-> FIRST PERSON(2)
        for(const expectedMode of [ 2, 1, 2, 1 ])
        {
            await page.keyboard.press('c')
            await page.waitForTimeout(200)
            const mode = await page.evaluate(() => window.game.view.mode)
            assert.equal(mode, expectedMode, `C key must toggle strictly between CHASE(1) and FIRST PERSON(2), expected ${expectedMode}`)
        }

        const modeEntries = [
            { id: 1, key: 'chase' },
            { id: 2, key: 'firstPerson' }
        ]

        // Verify HUD camera selector buttons
        for(const entry of [ modeEntries[1], modeEntries[0] ])
        {
            await page.locator(`.js-camera-mode-btn[data-camera-mode="${entry.key}"]`).click({ force: true })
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
        await page.waitForFunction(() => window.game.view.mode === 2, { timeout: 4000 })
        const modeAfterR3 = await page.evaluate(() =>
        {
            window.__mockGamepad = null
            return window.game.view.mode
        })
        assert.equal(modeAfterR3, 2, 'Gamepad R3 must toggle between Chase and First Person')

        // Enter active driving mode ('wandering') via real user input once introStart is bound
        await page.waitForFunction(() => window.game.inputs.actions.has('introStart') || window.game.inputs.filters.has('wandering'), null, { timeout: 10000 })
        if(!await page.evaluate(() => window.game.inputs.filters.has('wandering')))
        {
            await page.keyboard.press('Enter')
            await page.waitForFunction(() => window.game.inputs.filters.has('wandering'), null, { timeout: 10000 })
        }

        // Verify GameHUD elements while actively driving: 12 Badges chip, Day/Night toggle, Help (H), Telemetry (F3)
        const badgesCountText = await page.locator('.js-hud-badges-count').textContent()
        assert.equal(badgesCountText?.trim(), '0 / 12', 'Badges counter must initialize at 0 / 12')
        const threeBadgeCount = await page.evaluate(() => window.game.gameHUD?.badgeItems?.length || 0)
        assert.equal(threeBadgeCount, 12, '12 3D Tech Badge collectibles must spawn in scene')

        await page.locator('.js-hud-daynight-btn').click()
        await page.waitForTimeout(250)
        const nightOverrideActive = await page.evaluate(() => Boolean(window.game.dayCycles?.override?.progress !== null))
        assert.equal(nightOverrideActive, true, 'Day/Night HUD toggle must activate DayCycles override')

        await page.keyboard.press('h')
        await page.waitForFunction(() => document.querySelector('.js-hud-help')?.classList.contains('is-visible'))
        await page.keyboard.press('h')
        await page.waitForFunction(() => !document.querySelector('.js-hud-help')?.classList.contains('is-visible'))

        await page.keyboard.press('F3')
        await page.waitForFunction(() => document.querySelector('.js-hud-telemetry')?.classList.contains('is-visible'))
        await page.waitForTimeout(160)
        const telemetryText = await page.locator('.js-hud-telemetry-body').textContent()
        assert.ok(telemetryText && telemetryText.includes('Draw Calls') && telemetryText.includes('Physics Bodies') && telemetryText.includes('Active Particles'), `F3 telemetry overlay must show rendering & physics stats (got: ${telemetryText})`)
        await page.keyboard.press('F3')
        await page.waitForFunction(() => !document.querySelector('.js-hud-telemetry')?.classList.contains('is-visible'))

        // Test live driving (forward, steering, handbrake drift Space, hydraulics jump KeyJ, reverse KeyS) in both camera modes
        const drivingStats = []
        for(const entry of modeEntries)
        {
            const modeId = entry.id
            if(modeId !== modeEntries[0].id)
            {
                await page.keyboard.press('r')
                await page.waitForTimeout(600)
            }
            await page.locator(`.js-camera-mode-btn[data-camera-mode="${entry.key}"]`).click({ force: true })
            await page.waitForTimeout(350)

            const startState = await page.evaluate(() =>
            {
                const pv = window.game.physicalVehicle
                return { vx: pv.position.x, vy: pv.position.y, vz: pv.position.z }
            })

            await page.keyboard.down('KeyW')
            await page.waitForFunction(
                (s) =>
                {
                    const pv = window.game.physicalVehicle
                    return Math.hypot(pv.position.x - s.vx, pv.position.z - s.vz) > 0.7
                },
                startState,
                { timeout: 3500 }
            )
            await page.keyboard.down('KeyA')
            await page.keyboard.down('Space') // Handbrake drift
            await page.waitForTimeout(140)
            await page.keyboard.press('c') // Mid-turn camera switch
            await page.waitForTimeout(140)
            await page.keyboard.press('c') // Switch back
            await page.keyboard.up('Space')
            await page.keyboard.up('KeyA')
            await page.keyboard.up('KeyW')

            // Verify window.blur cleanly releases held vehicle controls
            await page.keyboard.down('KeyW')
            await page.evaluate(() => window.dispatchEvent(new Event('blur')))
            await page.waitForTimeout(50)
            const stuckAccel = await page.evaluate(() => window.game.inputs.actions.get('forward')?.active)
            await page.keyboard.up('KeyW')
            assert.equal(stuckAccel, false, 'window.blur must release active driving controls')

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

            await page.keyboard.down('KeyJ') // Jump / hydraulics
            await page.waitForTimeout(160)
            await page.keyboard.up('KeyJ')
            await page.keyboard.down('KeyS')
            await page.waitForTimeout(260)
            await page.keyboard.up('KeyS')
            await page.keyboard.down('KeyB')
            await page.waitForTimeout(450)
            await page.keyboard.up('KeyB')

            const distMoved = Math.hypot(midState.vx - startState.vx, midState.vz - startState.vz)
            assert.equal(midState.nan, false, `Camera coordinates must stay valid in mode ${modeId}`)
            assert.ok(distMoved > 0.6, `Vehicle must drive forward in mode ${modeId} (moved ${distMoved.toFixed(2)})`)
            if(midState.floorH !== null)
                assert.ok(midState.cy >= midState.floorH + 0.15, `Camera must clear terrain height in mode ${modeId}`)
            if(modeId === 2)
            {
                assert.ok(midState.cy >= midState.vy + 0.85, 'First-person camera must clear chassis roof')
                await page.evaluate(() => { window.game.rendering.postProcessing.render() })
            }

            drivingStats.push({ modeId, distMoved: Number(distMoved.toFixed(2)), camY: Number(midState.cy.toFixed(2)) })
        }
        console.log('2-mode driving telemetry:', drivingStats)

        // Test respawn / recovery (R key) & Pause overlay (Escape)
        await page.keyboard.press('r')
        await page.waitForTimeout(550)

        await page.keyboard.press('Escape')
        await page.waitForFunction(() => document.querySelector('.js-hud-pause')?.classList.contains('is-visible'))
        await page.keyboard.press('Escape')
        await page.waitForFunction(() => !document.querySelector('.js-hud-pause')?.classList.contains('is-visible'))

        // Check HUD trigger & classic-nav layout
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
        await page.locator('.js-portfolio-projects .js-project-status-filter[data-status="in-development"]').click({ force: true })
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

        // Toggle Reader View -> Check Classic lifecycle pause, Website, Showcase Filters, Experience, Contact form, Dedicated Case Study /projects/:slug & /admin
        await page.locator('.js-reader-toggle').click({ force: true })
        await page.waitForFunction(() => document.documentElement.classList.contains('is-portfolio-reader'))
        const pausedInClassic = await page.evaluate(() => ({
            state: window.game.state,
            renderingPaused: window.game.rendering.paused
        }))
        assert.equal(pausedInClassic.state, 'Paused', 'GameState must transition to Paused when Classic mode opens')
        assert.equal(pausedInClassic.renderingPaused, true, 'Rendering must pause automatically in Classic mode')
        const readerProjects = await page.locator('#accessible-portfolio #reader-projects article.portfolio-card').count()
        assert.equal(readerProjects, 11, 'Reader View must render all 11 projects')

        // Technology filter dropdown + Clear reset in Reader Projects
        await page.locator('#accessible-portfolio #reader-projects .js-project-tech-filter').selectOption('PHP')
        const phpReaderCount = await page.locator('#accessible-portfolio #reader-projects article.portfolio-card').count()
        assert.ok(phpReaderCount >= 1 && phpReaderCount < 11, `PHP tech filter must narrow projects (got ${phpReaderCount})`)
        await page.locator('#accessible-portfolio #reader-projects .js-project-clear').click({ force: true })
        assert.equal(await page.locator('#accessible-portfolio #reader-projects article.portfolio-card').count(), 11, 'Clear button must restore all 11 projects')

        // Conditional Resume/Full CV absence when null in profile
        const downloadBtns = await page.locator('#accessible-portfolio #reader-home a:has-text("Download Resume"), #accessible-portfolio #reader-home a:has-text("Download Full CV")').count()
        assert.equal(downloadBtns, 0, 'Resume/CV buttons must be omitted when URLs are null')

        // Cross-project gallery lightbox with Prev/Next navigation on /projects
        assert.ok(await page.locator('#accessible-portfolio #reader-projects .js-open-showcase-lightbox').count() >= 11, 'Cross-project gallery must render')
        await page.locator('#accessible-portfolio #reader-projects .js-open-showcase-lightbox').first().click({ force: true })
        await page.waitForSelector('.js-lightbox-backdrop')
        const counterBefore = await page.locator('.js-lightbox-backdrop .lightbox-counter').textContent()
        await page.locator('.js-lightbox-backdrop .js-lightbox-next').click({ force: true })
        const counterAfter = await page.locator('.js-lightbox-backdrop .lightbox-counter').textContent()
        assert.notEqual(counterAfter, counterBefore, 'Lightbox Next button must advance image counter')
        await page.locator('.js-lightbox-backdrop .js-close-lightbox').click({ force: true })

        // Experience accordion toggle
        const secondExpToggle = page.locator('#accessible-portfolio #reader-experience .js-exp-toggle').nth(1)
        await secondExpToggle.click({ force: true })
        assert.equal(await secondExpToggle.getAttribute('aria-expanded'), 'true', 'Experience accordion item must expand cleanly')
        assert.ok(await page.locator('#accessible-portfolio #reader-highlights article, #accessible-portfolio #reader-highlights .portfolio-card').count() >= 4, 'Highlights section must render cards')
        assert.equal(await page.locator('#accessible-portfolio #reader-certifications').count(), 0, 'Empty certifications section must remain omitted on main reader view')
        assert.equal(await page.locator('.js-classic-nav-btn[data-tab="achievements"]').isHidden(), true, 'Achievements nav item must stay hidden when no credentials exist')

        // Copy Email check
        await page.locator('#accessible-portfolio .js-copy-email').first().click({ force: true })
        await page.waitForFunction(() => Boolean(document.querySelector('#accessible-portfolio .js-copy-status')?.textContent?.trim()))
        const copyFeedback = await page.locator('#accessible-portfolio .js-copy-status').first().textContent()
        assert.ok(copyFeedback && copyFeedback.toLowerCase().includes('copied'), `Copy Email button must confirm action (got: ${copyFeedback})`)

        // Navigate to dedicated /projects/:slug case study route via card link
        await page.locator('#accessible-portfolio #reader-projects .js-open-case-study').first().click({ force: true })
        await page.waitForFunction(() => window.location.pathname.startsWith('/projects/'))
        await page.waitForSelector('.case-study-page .case-study-title')
        const caseStudyHeading = await page.locator('.case-study-title').textContent()
        assert.ok(caseStudyHeading && caseStudyHeading.trim().length > 2, 'Dedicated /projects/:slug page must render title')
        const caseStudyBodyText = await page.locator('.case-study-page').textContent()
        assert.ok((caseStudyBodyText.includes('Problem Being Solved') || caseStudyBodyText.includes('The Problem')) && caseStudyBodyText.includes('Lessons Learned') && caseStudyBodyText.includes('Related Projects'), 'Case study must render full sections')

        // Open lightbox on case study gallery
        if(await page.locator('.js-open-lightbox').count() > 0)
        {
            await page.locator('.js-open-lightbox').first().click({ force: true })
            await page.waitForSelector('.js-lightbox-backdrop')
            await page.locator('.js-close-lightbox').click({ force: true })
        }

        // Navigate back to Projects, test Command Palette (Ctrl+K), Daylight/Dark theme toggle, /resume, & Footer /admin route
        await page.locator('.js-back-projects').first().click({ force: true })
        await page.waitForFunction(() => window.location.pathname === '/projects')

        // Command Palette check
        await page.locator('.js-cmd-palette-btn').click({ force: true })
        await page.waitForSelector('.js-cmd-input')
        await page.locator('.js-cmd-input').fill('Resume')
        assert.ok(await page.locator('.js-cmd-item').count() >= 1, 'Command Palette must filter matching routes')
        await page.locator('.js-cmd-close').click({ force: true })

        // Daylight / Dark Reader theme toggle check
        const lightBefore = await page.evaluate(() => document.documentElement.classList.contains('is-reader-light'))
        await page.locator('.js-theme-toggle-btn').click({ force: true })
        const lightAfter = await page.evaluate(() => document.documentElement.classList.contains('is-reader-light'))
        assert.notEqual(lightAfter, lightBefore, 'Theme toggle must switch is-reader-light state')
        await page.locator('.js-theme-toggle-btn').click({ force: true })

        // Verify /resume route
        await page.evaluate(() => window.game.portfolioUI.navigateToRoute('/resume'))
        await page.waitForFunction(() => window.location.pathname === '/resume')
        assert.ok((await page.locator('#accessible-portfolio').textContent()).includes('Sanjaya'), '/resume must render portfolio CV details')

        // Top nav Admin button must be hidden when unauthenticated, while footer /admin link navigates cleanly
        assert.equal(await page.locator('.js-classic-admin-btn').isHidden(), true, 'Top-bar Admin button must remain hidden before auth')
        await page.locator('#accessible-portfolio .reader-footer a[data-route="/admin"]').click({ force: true })
        await page.waitForFunction(() => window.location.pathname === '/admin')
        await page.waitForSelector('#admin-cms-root')

        // Invalid slug route check (SPA navigation -> 404 Not Found UI cleanly)
        await page.evaluate(() => window.game.portfolioUI.navigateToRoute('/projects/non-existent-case-study-check'))
        await page.waitForSelector('.not-found-section')
        assert.ok((await page.locator('.not-found-section').textContent()).includes('Page Not Found'), 'Invalid project slug must show clean 404 view')

        // Stress test: 10 repeated Classic <-> 3D transitions without console/page errors or leaked geometries
        // Resume once so any lazy post-Reveal Three.js geometries compile before measuring baseline
        await page.locator('.js-reader-toggle').click({ force: true })
        await page.waitForTimeout(250)
        const geoBeforeStress = await page.evaluate(() => window.game.rendering?.renderer?.info?.memory?.geometries || 0)
        for(let cycle = 0; cycle < 10; cycle++)
        {
            await page.locator('.js-reader-toggle').click({ force: true })
            await page.waitForTimeout(45)
        }
        // End back in Classic Reader and click Explore 3D World one final time
        if(!await page.evaluate(() => document.documentElement.classList.contains('is-portfolio-reader')))
            await page.locator('.js-reader-toggle').click({ force: true })
        await page.locator('.js-reader-toggle').click({ force: true })
        await page.waitForFunction(() => !document.documentElement.classList.contains('is-portfolio-reader'))
        const postStressState = await page.evaluate(() => ({
            state: window.game.state,
            paused: window.game.rendering.paused,
            geometries: window.game.rendering?.renderer?.info?.memory?.geometries || 0
        }))
        assert.equal(postStressState.paused, false, 'Rendering must resume cleanly after 10x Classic<->3D transitions')
        assert.ok(postStressState.geometries <= geoBeforeStress + 2, `Repeated mode switches must not leak geometries (${geoBeforeStress} -> ${postStressState.geometries})`)

        // Verify clean engine teardown via game.destroy()
        const destroyedCleanly = await page.evaluate(() =>
        {
            window.game.destroy()
            return Boolean(window.__SANJAYA_GAME_INSTANCE__ === null && !document.documentElement.classList.contains('is-started'))
        })
        assert.equal(destroyedCleanly, true, 'Game.destroy() must cleanly release singleton and state classes')

        assert.equal(failedAssetRequests.length, 0, `Unexpected HTTP >= 400 responses: ${failedAssetRequests.join(' | ')}`)
        assert.equal(pageErrors.length, 0, `Unexpected desktop pageerrors: ${pageErrors.join(' | ')}`)
        const fatalConsole = consoleErrors.filter(err => !err.includes('WebSocket') && !err.includes('favicon') && !err.includes('404'))
        assert.equal(fatalConsole.length, 0, `Unexpected desktop console errors: ${fatalConsole.join(' | ')}`)
        await context.close()

        // --- 2. DIRECT DEEP ROUTE LOAD CHECK (/projects/granbell-hotel-system) ---
        const deepCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
        const deepPage = await deepCtx.newPage()
        const deepFailed = []
        const deepPageErrors = []
        deepPage.on('pageerror', err => deepPageErrors.push(err.message))
        deepPage.on('response', res =>
        {
            if(res.status() >= 400 && !res.url().includes('/does-not-exist'))
                deepFailed.push(`${res.status()} ${res.url()}`)
        })
        await deepPage.goto(`${BASE_URL}/projects/granbell-hotel-system`, { waitUntil: 'domcontentloaded' })
        await deepPage.waitForSelector('.case-study-page .case-study-title')
        await deepPage.waitForTimeout(1000)
        assert.equal(deepFailed.length, 0, `Direct deep route must have zero 404 asset loads (got: ${deepFailed.join(' | ')})`)
        assert.equal(deepPageErrors.length, 0, `Direct deep route must have zero pageerrors (got: ${deepPageErrors.join(' | ')})`)
        await deepCtx.close()

        // --- 3. MOBILE RESPONSIVE (390x844) ---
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

        await mobilePage.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded' })
        await mobilePage.waitForFunction(() => Boolean(window.game && window.game.portfolioUI && window.game.view && window.game.rendering?.renderer), { timeout: 30000 })
        await mobilePage.waitForTimeout(400)

        const mobileCheck = await mobilePage.evaluate(() => ({
            overflow: document.documentElement.scrollWidth > window.innerWidth,
            dpr: window.game.viewport.pixelRatio
        }))
        assert.equal(mobileCheck.overflow, false, 'Mobile layout must have zero horizontal overflow')
        assert.ok(mobileCheck.dpr <= 1.5, `Mobile DPR must be capped <= 1.5 (got ${mobileCheck.dpr})`)
        await mobilePage.evaluate(() => { window.game.rendering.paused = true })

        // Mobile camera button toggle (CHASE <-> FIRST PERSON)
        assert.equal(await mobilePage.locator('.js-camera-mobile-btn').isVisible(), true, 'Mobile camera button must be visible on touch viewports')
        const mobileModeBefore = await mobilePage.evaluate(() => window.game.view.mode)
        await mobilePage.locator('.js-camera-mobile-btn').click({ force: true })
        await mobilePage.waitForTimeout(200)
        assert.notEqual(await mobilePage.evaluate(() => window.game.view.mode), mobileModeBefore, 'Mobile camera button must cycle camera mode')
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

        // Also check compact 375x812 mobile width for zero horizontal overflow
        await mobilePage.setViewportSize({ width: 375, height: 812 })
        await mobilePage.waitForTimeout(150)
        const overflow375 = await mobilePage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
        assert.equal(overflow375, false, '375x812 viewport must have zero horizontal overflow')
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

        await page.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded' })
        await page.waitForFunction(() => document.documentElement.classList.contains('is-webgl-fallback'), { timeout: 15000 })
        await page.waitForTimeout(400)

        const readerVisible = await page.locator('#accessible-portfolio').isVisible()
        const projectCount = await page.locator('#accessible-portfolio #reader-projects article.portfolio-card').count()
        const gameStateAttr = await page.evaluate(() => document.documentElement.dataset.gameState)
        assert.equal(readerVisible, true, 'WebGL fallback must expose #accessible-portfolio automatically')
        assert.equal(projectCount, 11, 'WebGL fallback must render all 11 projects')
        assert.equal(gameStateAttr, 'Error', 'WebGL fallback must enter GameState.ERROR explicitly')
        assert.equal(pageErrors.length, 0, `WebGL fallback should not throw uncaught pageerror: ${pageErrors.join(' | ')}`)

        await context.close()
    }
    finally
    {
        await browser.close()
    }
}

const server = await startFullStackServer()
try
{
    await runApiAndSeoChecks()
    await runDesktopAndMobileChecks()
    await runWebGLFallbackCheck()
    console.log('Full-stack API + Playwright Chromium E2E checks passed (Desktop 1440x900, Deep Case Study route, Mobile 390x844, and WebGL Fallback Mode).')
}
finally
{
    server.kill('SIGTERM')
}
