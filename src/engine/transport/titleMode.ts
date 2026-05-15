export type TitleTransportMode = 'legacy' | 'hilbert'

/**
 * Debug-only switch for title target pairing. Default stays legacy so the
 * public visual does not change while the new planner is evaluated.
 */
export function resolveTitleTransportMode(): TitleTransportMode {
  if (typeof window === 'undefined') return 'legacy'
  try {
    const params = new URLSearchParams(window.location.search)
    const explicit = params.get('titleTransport')
    if (explicit === 'hilbert') return 'hilbert'
    if (explicit === 'legacy') return 'legacy'

    // Temporary alias used while comparing planner variants.
    const alias = params.get('transport')
    if (alias === 'hilbert') return 'hilbert'
  } catch {
    // Ignore malformed URL state and keep the proven path.
  }
  return 'legacy'
}
