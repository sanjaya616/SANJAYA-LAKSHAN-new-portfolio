import { Events } from './Events.js'
import { Game } from './Game.js'

export class Quality
{
    static HIGH = 0
    static LOW = 1
    static MEDIUM = 2

    constructor()
    {
        this.game = Game.getInstance()

        this.events = new Events()

        const isMobile = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || window.innerWidth <= 768
        // 0 = high, 2 = medium, 1 = low (preserve 0=high & 1=low numeric values for legacy checks)
        this.level = isMobile ? Quality.LOW : Quality.HIGH
        this.wasDowngraded = false

        const motionQuery = typeof window.matchMedia === 'function'
            ? window.matchMedia('(prefers-reduced-motion: reduce)')
            : null
        this._motionQuery = motionQuery
        this.reducedMotion = Boolean(motionQuery?.matches)
        document.documentElement.classList.toggle('is-reduced-motion', this.reducedMotion)

        if(motionQuery && typeof motionQuery.addEventListener === 'function')
        {
            this._onMotionChange = (event) =>
            {
                this.reducedMotion = event.matches
                document.documentElement.classList.toggle('is-reduced-motion', this.reducedMotion)
                this.events.trigger('reducedMotionChange', [ this.reducedMotion ])
            }
            motionQuery.addEventListener('change', this._onMotionChange)
        }

        // Debug
        if(this.game.debug.active)
        {
            const debugPanel = this.game.debug.panel.addFolder({
                title: '⚙️ Quality',
                expanded: false,
            })

            this.game.debug.addButtons(
                debugPanel,
                {
                    low: () =>
                    {
                        this.changeLevel(Quality.LOW)
                    },
                    medium: () =>
                    {
                        this.changeLevel(Quality.MEDIUM)
                    },
                    high: () =>
                    {
                        this.changeLevel(Quality.HIGH)
                    },
                },
                'change'
            )
        }
    }

    get tierName()
    {
        if(this.level === Quality.HIGH)
            return 'High'
        if(this.level === Quality.MEDIUM)
            return 'Medium'
        return 'Low'
    }

    getMaxDpr()
    {
        if(this.level === Quality.HIGH)
            return 1.5
        if(this.level === Quality.MEDIUM)
            return 1.25
        return 1.0
    }

    changeLevel(level = Quality.HIGH, { adaptive = false } = {})
    {
        if(level !== Quality.HIGH && level !== Quality.MEDIUM && level !== Quality.LOW)
            return

        if(adaptive)
        {
            // Never automatically upgrade once quality has been reduced adaptively
            if(this.wasDowngraded && level === Quality.HIGH)
                return
            if(this.level === Quality.LOW)
                return
            if(level === Quality.MEDIUM && this.level === Quality.LOW)
                return
            this.wasDowngraded = true
        }

        if(level === this.level)
            return

        this.level = level
        this.events.trigger('change', [ this.level ])
    }

    cycleLevel()
    {
        if(this.level === Quality.HIGH)
            this.changeLevel(Quality.MEDIUM)
        else if(this.level === Quality.MEDIUM)
            this.changeLevel(Quality.LOW)
        else
            this.changeLevel(Quality.HIGH)
    }

    destroy()
    {
        if(this._motionQuery && this._onMotionChange && typeof this._motionQuery.removeEventListener === 'function')
            this._motionQuery.removeEventListener('change', this._onMotionChange)
    }
}