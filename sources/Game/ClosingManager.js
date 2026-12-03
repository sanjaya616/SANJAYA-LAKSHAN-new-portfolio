import { Game } from './Game.js'
import { Inputs } from './Inputs/Inputs.js'
import { Menu } from './Menu.js'
import { Modals } from './Modals.js'
import { CircuitArea } from './World/Areas/CircuitArea.js'
import { LabArea } from './World/Areas/LabArea.js'
import { ProjectsArea } from './World/Areas/ProjectsArea.js'

export class ClosingManager
{
    constructor()
    {
        this.game = Game.getInstance()

        this.game.inputs.addActions([
            { name: 'close', categories: [ 'modal', 'menu', 'racing', 'cinematic', 'wandering' ], keys: [ 'Keyboard.Escape', 'Gamepad.cross' ] },
            { name: 'pause', categories: [ 'modal', 'menu', 'racing', 'cinematic', 'wandering' ], keys: [ 'Gamepad.start' ] }
        ])
        
        // Close input => Go through everything that can be closed
        this.game.inputs.events.on('close', (action) =>
        {
            if(action.active)
            {
                // Command palette open => handled by PortfolioUI
                if(this.game.portfolioUI?.isCommandPaletteOpen)
                    return

                // HUD Help overlay open => Close
                if(this.game.gameHUD?.isHelpOpen)
                    this.game.gameHUD.setHelpOpen(false)

                // HUD Pause overlay open => Resume
                else if(this.game.gameHUD?.isPauseOpen)
                    this.game.gameHUD.setPauseOpen(false)

                // Whispers flag select => Close
                else if(this.game.world.whispers?.menu.inputFlag.isOpen)
                    this.game.world.whispers.menu.inputFlag.close()

                // Circuit flag select => Close
                else if(this.game.world.areas?.circuit?.menu.inputFlag.isOpen)
                    this.game.world.areas.circuit.menu.inputFlag.close()
                
                // Modal open => Close
                else if(this.game.modals.state === Modals.OPEN)
                    this.game.modals.close()
                
                // Menu open => Close
                else if(this.game.menu.state === Menu.OPEN || (this.game.inputs.mode !== Inputs.MODE_GAMEPAD && this.game.menu.state === Menu.OPENING))
                    this.game.menu.close()

                // Circuit running
                else if(this.game.world.areas?.circuit?.state === CircuitArea.STATE_RUNNING || this.game.world.areas?.circuit?.state === CircuitArea.STATE_STARTING)
                    this.game.menu.open('circuit')

                // Projects => Close
                else if(this.game.world.areas?.projects && (this.game.world.areas?.projects.state === ProjectsArea.STATE_OPEN || this.game.world.areas?.projects.state === ProjectsArea.STATE_OPENING))
                    this.game.world.areas.projects.close()

                // Lab => Close
                else if(this.game.world.areas?.lab && (this.game.world.areas?.lab.state === LabArea.STATE_OPEN || this.game.world.areas?.lab.state === LabArea.STATE_OPENING))
                    this.game.world.areas.lab.close()

                // Nothing opened and used the keyboard Escape key => Toggle Pause Overlay
                else if(action.activeKeys.has('Keyboard.Escape'))
                {
                    if(this.game.gameHUD)
                        this.game.gameHUD.togglePause()
                    else
                        this.game.menu.open()
                }
            }
        })

        // Pause input => Close menu or toggle pause overlay
        this.game.inputs.events.on('pause', (action) =>
        {
            if(action.active)
            {
                if(this.game.menu.state === Menu.OPEN || this.game.menu.state === Menu.OPENING)
                    this.game.menu.close()
                else if(this.game.gameHUD)
                    this.game.gameHUD.togglePause()
                else
                    this.game.menu.open('home')
            }
        })

        // On modal open => Close menu & HUD overlays
        this.game.modals.events.on('open', () =>
        {
            this.game.inputs?.releaseAll?.()
            this.game.gameHUD?.setHelpOpen(false)
            this.game.gameHUD?.setPauseOpen(false)
            if(this.game.menu.state === Menu.OPEN || this.game.menu.state === Menu.OPENING)
                this.game.menu.close()
            this.game.syncState?.()
        })

        // On menu open => Close modal & HUD overlays
        this.game.menu.events.on('open', () =>
        {
            this.game.inputs?.releaseAll?.()
            this.game.gameHUD?.setHelpOpen(false)
            this.game.gameHUD?.setPauseOpen(false)
            if(this.game.modals.state === Modals.OPEN || this.game.modals.state === Modals.OPENING)
                this.game.modals.close()
            this.game.syncState?.()
        })

        // On modal close => Go to wandering or racing
        const modalMenuCloseCallback = () =>
        {
            this.game.inputs.filters.clear()

            if(
                this.game.world.areas?.circuit?.state === CircuitArea.STATE_RUNNING ||
                this.game.world.areas?.circuit?.state === CircuitArea.STATE_STARTING ||
                this.game.world.areas?.circuit?.state === CircuitArea.STATE_ENDING
            )
            {
                this.game.inputs.filters.add('racing')
            }
            else if(
                this.game.world.areas?.projects?.state === ProjectsArea.STATE_OPEN ||
                this.game.world.areas?.projects?.state === ProjectsArea.STATE_OPENING ||
                this.game.world.areas?.lab?.state === LabArea.STATE_OPEN ||
                this.game.world.areas?.lab?.state === LabArea.STATE_OPENING
            )
            {
                this.game.inputs.filters.add('cinematic')
            }
            else
            {
                this.game.inputs.filters.add('wandering')
            }

            this.game.syncState?.()
        }
        this.game.modals.events.on('close', modalMenuCloseCallback)
        this.game.menu.events.on('close', modalMenuCloseCallback)
    }
}