import * as THREE from 'three/webgpu'
import { color, uniform } from 'three/tsl'
import { Foliage } from './Foliage.js'
import { Game } from '../Game.js'

export class Bushes
{
    constructor()
    {
        this.game = Game.getInstance()

        this.colorANode = uniform(color('#b4b536'))
        this.colorBNode = uniform(color('#d8cf3b'))
        const bushRefs = this.game.resources.bushesReferences.scene.children.filter((ref) =>
        {
            const px = ref.position.x
            const pz = ref.position.z
            const ax = 47.20
            const az = 34.80
            const bx = 45.20
            const bz = 43.00
            const abx = bx - ax
            const abz = bz - az
            const abLenSq = abx * abx + abz * abz
            const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / abLenSq))
            const distMon = Math.hypot(px - (ax + abx * t), pz - (az + abz * t))
            return distMon >= 3.5 && Math.hypot(px - 38.8, pz - 31.2) >= 3.6
        })
        this.foliage = new Foliage(bushRefs, this.colorANode, this.colorBNode)

        // Debug
        if(this.game.debug.active)
        {
            const debugPanel = this.game.debug.panel.addFolder({
                title: '🌳 Bushes',
                expanded: false,
            })
            this.game.debug.addThreeColorBinding(debugPanel, this.colorANode.value, 'colorA')
            this.game.debug.addThreeColorBinding(debugPanel, this.colorBNode.value, 'colorB')
            debugPanel.addBinding(this.foliage.material.shadowOffset, 'value', { label: 'shadowOffset', min: 0, max: 2, step: 0.001 })
        }
    }
}