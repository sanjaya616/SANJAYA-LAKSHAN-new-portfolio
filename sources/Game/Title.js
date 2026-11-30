import { Game } from './Game.js'

export class Title
{
    constructor()
    {
        this.game = Game.getInstance()

        this.interval = 1 / 30
        this.lastTime = 0
        this.offset = 0
        this.offsetRounded = 0
        this.length = 26
        this.carPosition = 8
        this.objectInterval = 14

        this.game.ticker.events.on('tick', () =>
        {
            this.update()
        }, 14)
    }

    update()
    {
        // Preserve SEO document.title on Classic Website, /projects/:slug, /admin, and /404 routes
        if(
            document.documentElement.classList.contains('is-portfolio-reader') ||
            document.documentElement.classList.contains('is-webgl-fallback') ||
            window.location.pathname !== '/'
        )
        {
            return
        }

        this.offset += this.game.physicalVehicle.forwardSpeed * this.game.ticker.deltaScaled
        const offsetRounded = Math.floor(this.offset)

        const delta = this.game.ticker.elapsed - this.lastTime

        if(delta > this.interval && offsetRounded !== this.offsetRounded)
        {
            this.lastTime = this.game.ticker.elapsed
            this.offsetRounded = offsetRounded

            const chars = Array(this.length).fill(' ')

            for(let i = 0; i < this.length; i++)
            {
                if((i - offsetRounded) % this.objectInterval === 0)
                    chars[i] = '🌳'
            }

            chars[this.carPosition] = '🚗'
            document.title = 'Sanjaya ' + chars.join('')
        }
    }
}