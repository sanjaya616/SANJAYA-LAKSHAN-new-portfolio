import { Events } from '../Events.js'

export default class Keyboard
{
    constructor()
    {
        this.events = new Events()

        this.pressed = []

        this._onBlur = () =>
        {
            this.releaseAll()
        }
        window.addEventListener('blur', this._onBlur)

        this._onVisibilityChange = () =>
        {
            if(document.hidden)
                this.releaseAll()
        }
        document.addEventListener('visibilitychange', this._onVisibilityChange)

        this._onKeyDown = (_event) =>
        {
            // Ignore keys while focused inside form controls (except Escape)
            const active = document.activeElement
            const isFormFocused = Boolean(
                active && (
                    active.tagName === 'INPUT'
                    || active.tagName === 'TEXTAREA'
                    || active.tagName === 'SELECT'
                    || active.isContentEditable
                )
            )
            if(isFormFocused && _event.code !== 'Escape')
                return

            if(!this.pressed.includes(_event.code))
                this.pressed.push(_event.code)
            if(!this.pressed.includes(_event.key))
                this.pressed.push(_event.key)
            this.events.trigger('down', [ _event.code, _event.key ])
        }
        window.addEventListener('keydown', this._onKeyDown)

        // Key up event
        this._onKeyUp = (_event) =>
        {
            // Code
            const indexCode = this.pressed.indexOf(_event.code)

            if(indexCode !== -1)
                this.pressed.splice(indexCode, 1)

            // Key
            const indexKey = this.pressed.indexOf(_event.key)

            if(indexKey !== -1)
                this.pressed.splice(indexKey, 1)

            this.events.trigger('up', [ _event.code, _event.key ])
        }
        window.addEventListener('keyup', this._onKeyUp)
    }

    releaseAll()
    {
        const snapshot = [ ...this.pressed ]
        this.pressed = []
        for(const key of snapshot)
            this.events.trigger('up', [ key, key ])
    }

    destroy()
    {
        this.releaseAll()
        window.removeEventListener('blur', this._onBlur)
        document.removeEventListener('visibilitychange', this._onVisibilityChange)
        window.removeEventListener('keydown', this._onKeyDown)
        window.removeEventListener('keyup', this._onKeyUp)
    }
}