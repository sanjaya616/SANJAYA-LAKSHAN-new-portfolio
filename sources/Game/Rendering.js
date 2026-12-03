import * as THREE from 'three/webgpu'
import { pass, mrt, output, emissive, renderOutput, vec4 } from 'three/tsl'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { Game } from './Game.js'
import { cheapDOF } from './Passes/cheapDOF.js'
import { Inspector } from 'three/addons/inspector/Inspector.js'

export class Rendering
{
    constructor()
    {
        this.game = Game.getInstance()
        this.isHidden = document.hidden
        this.paused = false
        this.frameMonitor = {
            frames: 0,
            lastSampleTime: performance.now(),
            lowFpsStreak: 0
        }

        if(this.game.debug.active)
        {
            this.debugPanel = this.game.debug.panel.addFolder({
                title: '📸 Rendering',
                expanded: false,
            })
        }
    }

    start()
    {
        this.setStats()

        this._onVisibilityChange = () =>
        {
            this.isHidden = document.hidden
        }
        document.addEventListener('visibilitychange', this._onVisibilityChange)

        this.game.ticker.events.on('tick', () =>
        {
            this.render()
        }, 998)

        this.game.viewport.events.on('change', () =>
        {
            this.resize()
        })
    }

    destroy()
    {
        if(this._onVisibilityChange)
            document.removeEventListener('visibilitychange', this._onVisibilityChange)

        if(this.renderer)
        {
            this.renderer.setAnimationLoop(null)
            try
            {
                this.renderer.dispose?.()
            }
            catch
            {
                // Ignore WebGPU/WebGL disposal edge cases
            }
        }
        this.postProcessing = null
    }

    async setRenderer()
    {
        const probeCanvas = document.createElement('canvas')
        const probeContext = probeCanvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false })
        if(!probeContext)
            throw new Error('WebGL2 context unavailable')

        this.renderer = new THREE.WebGPURenderer({
            canvas: this.game.canvasElement,
            forceWebGL: true,
            antialias: this.game.viewport.pixelRatio < 2
        })
        this.renderer.setSize(this.game.viewport.width, this.game.viewport.height)
        this.renderer.setPixelRatio(this.game.viewport.pixelRatio)
        this.renderer.sortObjects = false

        this.renderer.domElement.classList.add('experience')
        this.renderer.shadowMap.enabled = true
        // this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
        this.renderer.setOpaqueSort((a, b) =>
        {
            return a.renderOrder - b.renderOrder
        })
        this.renderer.setTransparentSort((a, b) =>
        {
            return a.renderOrder - b.renderOrder
        })

        if(location.hash.match(/inspector/i))
        {
            this.renderer.inspector = new Inspector()
        }

        await this.renderer.init()

        // Make the renderer control the ticker only after initialization succeeds
        this.renderer.setAnimationLoop((elapsedTime) => { this.game.ticker.update(elapsedTime) })
    }

    setPostprocessing()
    {
        this.postProcessing = new THREE.RenderPipeline(this.renderer)

        const scenePass = pass(this.game.scene, this.game.view.camera)
        const scenePassColor = scenePass.getTextureNode('output')

        this.bloomPass = bloom(scenePassColor)
        this.bloomPass._nMips = this.game.quality.level === 0 ? 5 : 2
        this.bloomPass.threshold.value = 1
        this.bloomPass.strength.value = 0.25
        this.bloomPass.smoothWidth.value = 1

        this.cheapDOFPass = cheapDOF(renderOutput(scenePass))

        // Quality
        const qualityChange = (level) =>
        {
            if(level === 0)
            {
                this.postProcessing.outputNode = this.cheapDOFPass.add(this.bloomPass)
            }
            else if(level === 1)
            {
                this.postProcessing.outputNode = scenePassColor.add(this.bloomPass)
            }

            this.postProcessing.needsUpdate = true
        }
        qualityChange(this.game.quality.level)
        this.game.quality.events.on('change', qualityChange)

        // Debug
        if(this.game.debug.active)
        {
            const bloomPanel = this.debugPanel.addFolder({
                title: 'bloom',
                expanded: false,
            })

            bloomPanel.addBinding(this.bloomPass.threshold, 'value', { label: 'threshold', min: 0, max: 2, step: 0.01 })
            bloomPanel.addBinding(this.bloomPass.strength, 'value', { label: 'strength', min: 0, max: 3, step: 0.01 })
            bloomPanel.addBinding(this.bloomPass.radius, 'value', { label: 'radius', min: 0, max: 1, step: 0.01 })
            bloomPanel.addBinding(this.bloomPass.smoothWidth, 'value', { label: 'smoothWidth', min: 0, max: 1, step: 0.01 })

            const blurPanel = this.debugPanel.addFolder({
                title: 'blur',
                expanded: true,
            })

            blurPanel.addBinding(this.cheapDOFPass.start, 'value', { label: 'start', min: 0, max: 0.5, step: 0.001 })
            blurPanel.addBinding(this.cheapDOFPass.end, 'value', { label: 'end', min: 0, max: 0.5, step: 0.001 })
            // blurPanel.addBinding(this.cheapDOFPass.size, 'value', { label: 'size', min: 1, max: 5, step: 1 })
            // blurPanel.addBinding(this.cheapDOFPass.separation, 'value', { label: 'separation', min: 0, max: 5, step: 0.001 })
            blurPanel.addBinding(this.cheapDOFPass.repeats, 'value', { label: 'repeats', min: 1, max: 100, step: 1 })
            blurPanel.addBinding(this.cheapDOFPass.amount, 'value', { label: 'amount', min: 0, max: 0.02, step: 0.0001 })
        }
    }

    setStats()
    {
        if(!location.hash.match(/stats/i))
            return
            
        this.stats = {}
        this.stats.feed = {}
        this.stats.update = () =>
        {
            this.stats.feed.drawCalls = this.renderer.info.render.drawCalls.toLocaleString()
            this.stats.feed.triangles = this.renderer.info.render.triangles.toLocaleString()
            this.stats.feed.geometries = this.renderer.info.memory.geometries.toLocaleString()
            this.stats.feed.textures = this.renderer.info.memory.textures.toLocaleString()
        }

        this.stats.update()

        // Debug
        if(this.game.debug.active)
        {
             const debugPanel = this.debugPanel.addFolder({
                title: 'Stats',
                expanded: true,
            })

            for(const feedName in this.stats.feed)
            {
                debugPanel.addBinding(this.stats.feed, feedName, { readonly: true })
            }
        }
    }

    resize()
    {
        if(!this.renderer)
            return

        this.renderer.setSize(this.game.viewport.width, this.game.viewport.height)
        this.renderer.setPixelRatio(this.game.viewport.pixelRatio)
    }

    updateDynamicDPR()
    {
        const now = performance.now()
        this.frameMonitor.frames++
        const elapsed = now - this.frameMonitor.lastSampleTime

        if(elapsed >= 1500)
        {
            const fps = (this.frameMonitor.frames * 1000) / elapsed
            this.frameMonitor.frames = 0
            this.frameMonitor.lastSampleTime = now

            if(fps < 38)
            {
                this.frameMonitor.lowFpsStreak++
                this.game.viewport.setDynamicScale(this.game.viewport.dynamicScale - 0.15)
                if(this.frameMonitor.lowFpsStreak >= 2 && this.game.quality.level === 0)
                    this.game.quality.changeLevel(1)
            }
            else if(fps > 55 && this.game.viewport.dynamicScale < 1)
            {
                this.frameMonitor.lowFpsStreak = 0
                this.game.viewport.setDynamicScale(this.game.viewport.dynamicScale + 0.1)
            }
            else
            {
                this.frameMonitor.lowFpsStreak = Math.max(0, this.frameMonitor.lowFpsStreak - 1)
            }
        }
    }

    async render()
    {
        if(this.isHidden || this.paused || this.game.portfolioUI?.isReaderMode || !this.postProcessing)
            return

        this.updateDynamicDPR()
        this.postProcessing.render()

        if(this.stats)
            this.stats.update()

        if(this.game.monitoring?.stats)
        {
            this.game.rendering.renderer.resolveTimestampsAsync(THREE.TimestampQuery.RENDER)
            this.game.monitoring.stats.update()
        }
    }
}