import { uniform } from 'three/tsl'
import { Events } from './Events.js'
import { Game } from './Game.js'
import gsap from 'gsap'

export class Ticker
{
    constructor()
    {
        this.game = Game.getInstance()

        this.elapsed = 0
        this._lastTimestampSeconds = null
        this.delta = 1 / 60
        this.maxDelta = 1 / 30
        this.scale = 2
        this.deltaScaled = this.delta * this.scale
        this.elapsedScaled = 0
        this.waits = []
        this.lastDeltas = new Float64Array(30)
        this._lastDeltaCount = 0
        this._lastDeltaCursor = 0
        this._lastDeltaSum = 0
        this.deltaAverage = 1 / 60
        this.frameTimeMs = 16.67

        this.elapsedUniform = uniform(this.elapsed)
        this.deltaUniform = uniform(this.delta)
        this.elapsedScaledUniform = uniform(this.elapsedScaled)
        this.deltaScaledUniform = uniform(this.deltaScaled)

        this.events = new Events()
    }

    resetDeltaBaseline()
    {
        this._lastTimestampSeconds = null
        this.delta = 1 / 60
        this.deltaScaled = this.delta * this.scale
    }

    update(elapsed)
    {
        const timestampSeconds = elapsed / 1000
        if(this._lastTimestampSeconds === null)
        {
            this._lastTimestampSeconds = timestampSeconds
            this.delta = 1 / 60
        }
        else
        {
            const rawDelta = timestampSeconds - this._lastTimestampSeconds
            this._lastTimestampSeconds = timestampSeconds
            this.frameTimeMs = Math.max(0.1, rawDelta * 1000)
            this.delta = Math.min(Math.max(rawDelta, 0.0005), this.maxDelta)
        }

        this.elapsed += this.delta
        this.deltaScaled = this.delta * this.scale
        this.elapsedScaled += this.deltaScaled

        // Rolling 30-frame delta average with zero allocations
        if(this._lastDeltaCount < 30)
        {
            this.lastDeltas[this._lastDeltaCursor] = this.delta
            this._lastDeltaSum += this.delta
            this._lastDeltaCount++
        }
        else
        {
            this._lastDeltaSum -= this.lastDeltas[this._lastDeltaCursor]
            this.lastDeltas[this._lastDeltaCursor] = this.delta
            this._lastDeltaSum += this.delta
        }
        this._lastDeltaCursor = (this._lastDeltaCursor + 1) % 30
        this.deltaAverage = this._lastDeltaSum / Math.max(1, this._lastDeltaCount)

        this.elapsedUniform.value = this.elapsed
        this.deltaUniform.value = this.delta
        this.elapsedScaledUniform.value = this.elapsedScaled
        this.deltaScaledUniform.value = this.deltaScaled

        for(let i = 0; i < this.waits.length; i++)
        {
            const wait = this.waits[i]
            wait[0]--

            if(wait[0] <= 0)
            {
                wait[1]()
                this.waits.splice(i, 1)
                i--
            }
        }
        
        this.events.trigger('tick')
    }

    wait(frames, callback)
    {
        this.waits.push([ Math.max(1, Math.round(frames)), callback ])
    }
}