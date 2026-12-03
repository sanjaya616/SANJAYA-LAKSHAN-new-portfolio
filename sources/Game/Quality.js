import { Events } from './Events.js'
import { Game } from './Game.js'

export class Quality
{
    constructor()
    {
        this.game = Game.getInstance()

        this.events = new Events()

        const isMobile = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || window.innerWidth <= 768
        this.level = isMobile ? 1 : 0 // 0 = highest quality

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
                        this.changeLevel(1)
                    },
                    high: () =>
                    {
                        this.changeLevel(0)
                    },
                },
                'change'
            )
        }
    }

    changeLevel(level = 0)
    {
        // Same
        if(level === this.level)
            return
            
        this.level = level
        this.events.trigger('change', [ this.level ])
    }

    destroy()
    {
        if(this._motionQuery && this._onMotionChange && typeof this._motionQuery.removeEventListener === 'function')
            this._motionQuery.removeEventListener('change', this._onMotionChange)
    }
}