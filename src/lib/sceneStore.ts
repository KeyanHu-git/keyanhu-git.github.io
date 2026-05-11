/**
 * Tiny vanilla store mediating between section components and the
 * particle engine. No external state-management dep.
 */

import type { ParticleHandle } from './particles'

type Listener = () => void

interface State {
  handle: ParticleHandle | null
}

const state: State = { handle: null }
const listeners = new Set<Listener>()

function notify() {
  for (const l of listeners) l()
}

export const useSceneStore = {
  getState(): State {
    return state
  },
  setHandle(h: ParticleHandle | null) {
    state.handle = h
    notify()
  },
  subscribe(l: Listener) {
    listeners.add(l)
    return () => listeners.delete(l)
  }
}
