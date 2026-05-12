/**
 * Tiny pub-sub store. Originally the same five-line listener Set was
 * duplicated in sceneStore and pageController; this is the factored
 * version. It is *not* meant to grow into a state-management library —
 * scope is deliberately frozen at: read, write, subscribe.
 */

export type Listener<T> = (state: T) => void

export interface TinyStore<T> {
  getState(): T
  setState(next: T): void
  subscribe(l: Listener<T>): () => void
}

export function tinyStore<T>(initial: T): TinyStore<T> {
  let state = initial
  const listeners = new Set<Listener<T>>()

  return {
    getState: () => state,
    setState(next) {
      state = next
      for (const l of listeners) l(state)
    },
    subscribe(l) {
      listeners.add(l)
      l(state)            // fire immediately — React components stay in sync
      return () => { listeners.delete(l) }
    }
  }
}
