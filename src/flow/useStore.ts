import { useEffect, useState } from 'react'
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
