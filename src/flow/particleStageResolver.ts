import type { ParticleStage } from '../engine/core/types'
import type { TargetField } from '../engine/textTargets'
import type { PageId } from '../content/pages'
import type { PageState } from './pageController'

export interface ParticleStageResolverInput {
  pageState: PageState
  fields: Map<PageId, TargetField>
  viewportWidth: number
  viewportHeight: number
  entryProgress: number
}

/** Words bind tight (1); the About nebula stays loose so it keeps drifting. */
const LATENT_BIND = 0.4
const bindFor = (id: PageId) => (id === 'about' ? LATENT_BIND : 1)

export function resolveParticleStage({
  pageState,
  fields,
  viewportWidth,
  viewportHeight,
  entryProgress
}: ParticleStageResolverInput): Partial<ParticleStage> {
  const currentField = fields.get(pageState.currentId) ?? null
  const nextField = pageState.toId ? (fields.get(pageState.toId) ?? null) : null

  // Interpolate bind across a transition so words loosen into the nebula
  // (→ about) and the nebula tightens back into a word (about →).
  const fromBind = bindFor(pageState.currentId)
  const toBind = pageState.toId ? bindFor(pageState.toId) : fromBind
  const bind = pageState.phase === 'transitioning'
    ? fromBind + (toBind - fromBind) * pageState.progress
    : fromBind

  return {
    currentField,
    nextField,
    transition: pageState.phase === 'transitioning' ? pageState.progress : 0,
    cx: viewportWidth / 2,
    cy: viewportHeight * 0.41,
    bind,
    entryProgress
  }
}
