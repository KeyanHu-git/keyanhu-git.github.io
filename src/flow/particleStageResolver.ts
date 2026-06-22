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

export function resolveParticleStage({
  pageState,
  fields,
  viewportWidth,
  viewportHeight,
  entryProgress
}: ParticleStageResolverInput): Partial<ParticleStage> {
  const currentField = fields.get(pageState.currentId) ?? null
  const nextField = pageState.toId ? (fields.get(pageState.toId) ?? null) : null

  return {
    currentField,
    nextField,
    transition: pageState.phase === 'transitioning' ? pageState.progress : 0,
    cx: viewportWidth / 2,
    cy: viewportHeight * 0.41,
    bind: 1,
    entryProgress
  }
}
