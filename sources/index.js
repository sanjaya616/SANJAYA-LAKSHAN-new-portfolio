import consoleLog from './data/consoleLog.js'
import { PortfolioUI } from './Game/PortfolioUI.js'

if(import.meta.env.DEV && import.meta.env.VITE_LOG)
    console.log(...consoleLog)

function canUseWebGL2()
{
    try
    {
        const probeCanvas = document.createElement('canvas')
        return Boolean(probeCanvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false }))
    }
    catch
    {
        return false
    }
}

let bootPromise = null

async function ensureGameStarted()
{
    if(window.__SANJAYA_GAME_INSTANCE__ && !window.__SANJAYA_GAME_INSTANCE__.destroyed)
        return window.__SANJAYA_GAME_INSTANCE__

    if(bootPromise)
        return bootPromise

    bootPromise = import('./Game/Game.js')
        .then(async ({ Game }) =>
        {
            const game = new Game({ portfolioUI })
            if(import.meta.env.VITE_GAME_PUBLIC !== 'false')
                window.game = game
            await game.readyPromise
            return game
        })
        .catch((error) =>
        {
            console.warn('Unable to initialize 3D game engine:', error)
            portfolioUI.enableFallbackMode()
            return null
        })
        .finally(() =>
        {
            bootPromise = null
        })

    return bootPromise
}

const webglSupported = canUseWebGL2()
const portfolioUI = new PortfolioUI({
    isWebGLFallback: !webglSupported,
    onEnter3DWorld: webglSupported ? ensureGameStarted : null
})

window.portfolioUI = portfolioUI

if(!webglSupported)
{
    portfolioUI.enableFallbackMode()
}
else if(portfolioUI.currentRoute.type === 'home')
{
    void ensureGameStarted()
}