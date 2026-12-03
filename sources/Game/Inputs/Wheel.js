import normalizeWheel from 'normalize-wheel'
import { Events } from '../Events.js'

export class Wheel
{
    constructor()
    {
        this.events = new Events()

        this._onWheel = (_event) =>
        {
            const normalized = normalizeWheel(_event)

            this.events.trigger('roll', [ _event.shiftKey ? normalized.spinX : normalized.spinY ])
        }
        window.addEventListener('wheel', this._onWheel, { passive: true })
    }

    destroy()
    {
        if(this._onWheel)
            window.removeEventListener('wheel', this._onWheel)
    }
}