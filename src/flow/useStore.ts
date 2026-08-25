import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { TinyStore } from './tinyStore'

/**
 * React hook wrapper around a TinyStore. Returns the current state and
 * re-renders the calling component whenever the store emits.
 */
export function useStore<T>(store: TinyStore<T>): T {
  const [snap, setSnap] = useState<T>(store.getState())
  useEffect(() => store.subscribe(setSnap), [store])
  return snap
}

/** Subscribe React to one stable slice instead of reconciling for unrelated
 * high-frequency fields such as transition progress. */
export function useStoreSelector<T, S>(
  store: TinyStore<T>,
  selector: (state: T) => S,
): S {
  const selectorRef = useRef(selector)
  selectorRef.current = selector
  const subscribe = useCallback((notify: () => void) => (
    store.subscribe(() => notify())
  ), [store])
  const getSnapshot = useCallback(() => selectorRef.current(store.getState()), [store])
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}
