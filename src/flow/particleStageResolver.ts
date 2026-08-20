import type { ParticleStage } from '../engine/core/types'
import type { TargetField } from '../engine/textTargets'
import type { PageId } from '../content/pages'
import type { PageState } from './pageController'
import type { DissolveDesign, EyeEntryDesign } from './dissolveDesign'

export interface ParticleStageResolverInput {
  pageState: PageState
  fields: Map<PageId, TargetField>
  viewportWidth: number
  viewportHeight: number
  entryProgress: number
  /** Optional optical lift for the two research-direction title fields. */
  researchAnchorYRatio?: number
  dissolveDesign?: DissolveDesign
  eyeEntryDesign?: EyeEntryDesign
}

function anchorFor(
  id: PageId,
  viewportWidth: number,
  viewportHeight: number,
  researchAnchorYRatio?: number,
) {
  const compact = Math.min(viewportWidth, viewportHeight) < 600
  const portraitPhone = viewportWidth <= 767 && viewportWidth <= viewportHeight
  if (
    !compact
    && !portraitPhone
    && researchAnchorYRatio !== undefined
    && (id === 'multimodal' || id === 'earth-observation')
  ) {
    return {
      x: viewportWidth * 0.5,
      y: viewportHeight * Math.max(0.18, Math.min(0.42, researchAnchorYRatio)),
    }
  }
  if (id === 'about' && !compact && viewportWidth >= 760) {
    return { x: viewportWidth * 0.345, y: viewportHeight * 0.46 }
  }
  if (id === 'about') {
    return { x: viewportWidth * 0.5, y: viewportHeight * 0.34 }
  }
  if (portraitPhone && (id === 'multimodal' || id === 'earth-observation')) {
    return {
      x: viewportWidth * 0.5,
      // Portrait phones read vertically: the direction title becomes the
      // first chapter marker, rather than occupying the middle of the stage.
      // This is the numeric counterpart of --mobile-title-anchor-y.
      y: Math.max(104, Math.min(viewportHeight * 0.14, 124)),
    }
  }
  if (portraitPhone) {
    return {
      x: viewportWidth * 0.5,
      y: viewportHeight * 0.33,
    }
  }
  if (compact) {
    return {
      x: viewportWidth * 0.5,
      y: viewportHeight * 0.27,
    }
  }
  return { x: viewportWidth * 0.5, y: viewportHeight * 0.41 }
}

export function resolveParticleStage({
  pageState,
  fields,
  viewportWidth,
  viewportHeight,
  entryProgress,
  researchAnchorYRatio,
  dissolveDesign,
  eyeEntryDesign,
}: ParticleStageResolverInput): Partial<ParticleStage> {
  const currentField = fields.get(pageState.currentId) ?? null
  const nextField = pageState.toId ? (fields.get(pageState.toId) ?? null) : null

  const fromAnchor = anchorFor(
    pageState.currentId, viewportWidth, viewportHeight, researchAnchorYRatio
  )
  const toAnchor = pageState.toId
    ? anchorFor(pageState.toId, viewportWidth, viewportHeight, researchAnchorYRatio)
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
    // The closing destination is transport geometry, not a loose visible
    // field. Full binding lets particles meet the eye cleanly before their
    // individual light is transferred to the closing renderer.
    bind: 1,
    entryProgress,
    dissolveDesign,
    eyeEntryDesign: eyeEntryDesign ?? null,
  }
}
