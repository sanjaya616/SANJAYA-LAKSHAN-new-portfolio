import { Events } from './Events.js'

export class Viewport
{
    constructor(domElement)
    {
        this.domElement = domElement

        this.events = new Events()
        
        this.measure()
        this.setResize()
    }

    measure()
    {
        const bounding = this.domElement.getBoundingClientRect()

        this.width = bounding.width || window.innerWidth
        this.height = bounding.height || window.innerHeight
        this.ratio = this.height > 0 ? this.width / this.height : 1

        const isMobile = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || this.width <= 768
        this.pixelRatioPure = window.devicePixelRatio || 1
        this.pixelRatioMax = isMobile ? 1.5 : 2
        if(typeof this.dynamicScale !== 'number')
            this.dynamicScale = 1
        this.pixelRatio = Math.max(0.85, Math.min(this.pixelRatioPure, this.pixelRatioMax) * this.dynamicScale)
    }

    setDynamicScale(scale = 1)
    {
        const clamped = Math.max(0.65, Math.min(1, scale))
        if(Math.abs(clamped - (this.dynamicScale ?? 1)) < 0.05)
            return false

        this.dynamicScale = clamped
        this.pixelRatio = Math.max(0.85, Math.min(this.pixelRatioPure, this.pixelRatioMax) * this.dynamicScale)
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
    }
}