export const GameState = Object.freeze({
    LOADING: 'Loading',
    INTRO: 'Intro',
    PLAYING: 'Playing',
    MODAL_OPEN: 'ModalOpen',
    PAUSED: 'Paused',
    RESPAWNING: 'Respawning',
    ERROR: 'Error',
})

export function isGameplayInputState(state)
{
    return state === GameState.PLAYING || state === GameState.INTRO
}

export function isSimulationActiveState(state)
{
    return (
        state === GameState.INTRO
        || state === GameState.PLAYING
        || state === GameState.MODAL_OPEN
        || state === GameState.RESPAWNING
    )
}
