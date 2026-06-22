import { tinyStore } from './tinyStore'

export type ExperiencePhase = 'booting' | 'nameHold' | 'entered'

export interface ExperienceState {
  phase: ExperiencePhase
}

const store = tinyStore<ExperienceState>({ phase: 'booting' })

function bootDone() {
  if (store.getState().phase === 'entered') return
  store.setState({ phase: 'nameHold' })
}

function enter() {
  store.setState({ phase: 'entered' })
}

function reset(phase: ExperiencePhase = 'booting') {
  store.setState({ phase })
}

export const experienceController = {
  store,
  bootDone,
  enter,
  reset
}
