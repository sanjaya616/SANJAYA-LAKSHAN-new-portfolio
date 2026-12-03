import { Events } from './Events.js'
import { Game } from './Game.js'

export class Viewport
{
    constructor(domElement)
    {
        this.domElement = domElement
        this.game = Game.getInstance()

        this.events = new Events()
        
        this.measure()
        this.setResize()

        this._onQualityChange = () =>
        {
            if(this.measure())
                this.events.trigger('change')
        }
        this.game?.quality?.events?.on('change', this._onQualityChange)
    }

    computeEffectivePixelRatio()
    {
        const qualityMax = this.game?.quality?.getMaxDpr?.() ?? 1.5
        const isMobile = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || this.width <= 768
        const deviceCap = isMobile ? Math.min(1.5, qualityMax) : qualityMax
        const baseDpr = Math.min(this.pixelRatioPure, deviceCap)
        return Math.max(0.85, Math.min(deviceCap, baseDpr * this.dynamicScale))
    }

    measure()
    {
        const bounding = this.domElement.getBoundingClientRect()

        this.width = bounding.width || window.innerWidth
        this.height = bounding.height || window.innerHeight
        this.ratio = this.height > 0 ? this.width / this.height : 1

        this.pixelRatioPure = window.devicePixelRatio || 1
        this.pixelRatioMax = this.game?.quality?.getMaxDpr?.() ?? 1.5
        if(typeof this.dynamicScale !== 'number')
            this.dynamicScale = 1
        const nextDpr = this.computeEffectivePixelRatio()
        const changed = nextDpr !== this.pixelRatio
        this.pixelRatio = nextDpr
        return changed
    }

    setDynamicScale(scale = 1)
    {
        const clamped = Math.max(0.65, Math.min(1, scale))
        if(Math.abs(clamped - (this.dynamicScale ?? 1)) < 0.05)
            return false

        this.dynamicScale = clamped
        this.pixelRatio = this.computeEffectivePixelRatio()
        this.events.trigger('change')
        return true
    }

    setResize()
    {
        const throttleDuration = 400
        this._throttleTimeout = null
        this._onResize = () =>
        {
            this.measure()
            this.events.trigger('change')

            if(this._throttleTimeout)
            {
                clearTimeout(this._throttleTimeout)
            }

            this._throttleTimeout = setTimeout(() =>
            {
                this._throttleTimeout = null
                this.events.trigger('throttleChange')
            }, throttleDuration)
        }
        window.addEventListener('resize', this._onResize)
    }

    destroy()
    {
        if(this._throttleTimeout)
        {
            clearTimeout(this._throttleTimeout)
            this._throttleTimeout = null
        }
        if(this._onResize)
            window.removeEventListener('resize', this._onResize)
        if(this._onQualityChange)
            this.game?.quality?.events?.off('change', this._onQualityChange)
    }
}