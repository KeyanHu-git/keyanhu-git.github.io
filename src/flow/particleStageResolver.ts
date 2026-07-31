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

/** The portrait keeps a small amount of field motion without losing the face. */
const PORTRAIT_BIND = 0.84
const bindFor = (id: PageId) => (id === 'about' ? PORTRAIT_BIND : 1)

function anchorFor(id: PageId, viewportWidth: number, viewportHeight: number) {
  if (id === 'about' && viewportWidth >= 880) {
    return { x: viewportWidth * 0.32, y: viewportHeight * 0.49 }
  }
  if (id === 'about') {
    return { x: viewportWidth * 0.5, y: viewportHeight * 0.35 }
  }
  return { x: viewportWidth * 0.5, y: viewportHeight * 0.41 }
}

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
  const fromAnchor = anchorFor(
    pageState.currentId, viewportWidth, viewportHeight
  )
  const toAnchor = pageState.toId
    ? anchorFor(pageState.toId, viewportWidth, viewportHeight)
    : fromAnchor
  const anchorProgress = pageState.phase === 'transitioning'
    ? pageState.progress
    : 0

  return {
    currentField,
    nextField,
    transition: pageState.phase === 'transitioning' ? pageState.progress : 0,
    cx: fromAnchor.x + (toAnchor.x - fromAnchor.x) * anchorProgress,
    cy: fromAnchor.y + (toAnchor.y - fromAnchor.y) * anchorProgress,
    bind,
    entryProgress
  }
}
