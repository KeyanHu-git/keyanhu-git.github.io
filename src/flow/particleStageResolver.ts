import type { ParticleStage } from '../engine/core/types'
import type { TargetField } from '../engine/textTargets'
import type { PageId } from '../content/pages'
import type { PageState } from './pageController'
import type { DissolveDesign, EyeEntryDesign } from './dissolveDesign'
import {
  clampAmbientParticleMaterial,
  DEFAULT_AMBIENT_PARTICLE_MATERIAL,
  type AmbientParticleMaterial,
} from '../engine/core/ambientMaterial'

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
  closingAmbientMaterial?: AmbientParticleMaterial
}

function smoothstep(edge0: number, edge1: number, value: number) {
  const x = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)))
  return x * x * (3 - 2 * x)
}

function closingAmbientMix(pageState: PageState) {
  if (pageState.phase === 'idle') return pageState.currentId === 'about' ? 1 : 0
  if (pageState.toId === 'about') {
    return smoothstep(0, 0.18, pageState.progress)
  }
  if (pageState.currentId === 'about') {
    // Keep the fine field beneath the departing eye, then restore the Home
    // atmosphere gradually while the name finishes gathering.
    return 1 - smoothstep(0.78, 1, pageState.progress)
  }
  return 0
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
  closingAmbientMaterial = DEFAULT_AMBIENT_PARTICLE_MATERIAL,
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
  const material = clampAmbientParticleMaterial(closingAmbientMaterial)
  const ambientMix = closingAmbientMix(pageState)
  const mixAmbient = (from: number, to: number) => from + (to - from) * ambientMix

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
    ambientSizeScale: mixAmbient(1, material.sizeScale),
    ambientLargeParticleRetention: mixAmbient(1, material.largeParticleRetention),
    ambientTrailVisibility: mixAmbient(1, material.trailVisibility),
  }
}
