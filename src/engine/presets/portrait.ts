import type { TargetField } from '../textTargets'
import { buildLatentField } from './latent'

const PORTRAIT_SRC = `${import.meta.env.BASE_URL}images/photo_navy_casual.png`
const IMAGE_ASPECT = 1534 / 2048
const MAX_POINTS = 18000

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.decoding = 'async'
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error(`Unable to load portrait: ${src}`))
    image.src = src
  })
}

function portraitSize(viewportWidth: number, viewportHeight: number) {
  let height = Math.min(viewportHeight * 0.72, 620)
  let width = height * IMAGE_ASPECT
  const maxWidth = Math.min(viewportWidth * 0.44, 500)
  if (width > maxWidth) {
    width = maxWidth
    height = width / IMAGE_ASPECT
  }
  return {
    width: Math.max(220, Math.round(width)),
    height: Math.max(294, Math.round(height))
  }
}

/**
 * Convert the source portrait into geometry only: the photo is rasterised
 * off-screen, then discarded after its luminance, chroma and local edges
 * have been sampled. White backdrop pixels are rejected; facial features,
 * hair and jacket receive denser samples than skin, producing a portrait
 * made entirely from the site's existing particle pool.
 */
export async function buildPortraitField(
  viewportWidth: number,
  viewportHeight: number
): Promise<TargetField> {
  try {
    const image = await loadImage(PORTRAIT_SRC)
    const { width, height } = portraitSize(viewportWidth, viewportHeight)
    const density = Math.min(1, Math.max(0.72, window.devicePixelRatio * 0.54))
    const rasterWidth = Math.max(1, Math.round(width * density))
    const rasterHeight = Math.max(1, Math.round(height * density))

    const canvas = document.createElement('canvas')
    canvas.width = rasterWidth
    canvas.height = rasterHeight
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) throw new Error('Portrait sampling canvas is unavailable')

    context.drawImage(image, 0, 0, rasterWidth, rasterHeight)
    const pixels = context.getImageData(0, 0, rasterWidth, rasterHeight).data
    const luminance = new Float32Array(rasterWidth * rasterHeight)

    for (let i = 0; i < luminance.length; i++) {
      const offset = i * 4
      luminance[i] =
        pixels[offset] * 0.2126 / 255 +
        pixels[offset + 1] * 0.7152 / 255 +
        pixels[offset + 2] * 0.0722 / 255
    }

    const found: number[] = []
    const foundColors: number[] = []
    const foundRevealDelay: number[] = []
    for (let y = 1; y < rasterHeight - 1; y++) {
      for (let x = 1; x < rasterWidth - 1; x++) {
        const index = y * rasterWidth + x
        const offset = index * 4
        const r = pixels[offset] / 255
        const g = pixels[offset + 1] / 255
        const b = pixels[offset + 2] / 255
        const light = luminance[index]
        const chroma = Math.max(r, g, b) - Math.min(r, g, b)

        // The source uses an almost-white neutral backdrop. Chroma keeps
        // light skin and the blue shirt while this gate removes the studio.
        if (light > 0.915 && chroma < 0.075) continue

        const edge =
          Math.abs(light - luminance[index - 1]) +
          Math.abs(light - luminance[index + 1]) +
          Math.abs(light - luminance[index - rasterWidth]) +
          Math.abs(light - luminance[index + rasterWidth])
        const darkness = 1 - light
        const tone = clamp01(darkness * 1.18 + chroma * 0.72)
        const edgeInk = clamp01(edge * 3.8)
        const nx = x / rasterWidth
        const ny = y / rasterHeight
        // The source portrait is centred: this ellipse covers hair, eyes,
        // nose and mouth. Oversampling it gives identity-bearing features
        // most of the finite title-particle budget.
        const faceDx = (nx - 0.5) / 0.29
        const faceDy = (ny - 0.39) / 0.30
        const faceWeight = Math.exp(-(faceDx * faceDx + faceDy * faceDy) * 1.3)
        const featureWeight = clamp01(edgeInk * 0.74 + darkness * faceWeight * 0.42)
        const probability = clamp01(
          0.025 +
          Math.pow(tone, 1.3) * 0.44 +
          edgeInk * 0.66 +
          faceWeight * 0.30 +
          featureWeight * 0.24
        )

        if (Math.random() > probability) continue
        const jitterX = (Math.random() - 0.5) * 0.55
        const jitterY = (Math.random() - 0.5) * 0.55
        found.push((x + jitterX) / density, (y + jitterY) / density)
        foundColors.push(
          pixels[offset],
          pixels[offset + 1],
          pixels[offset + 2]
        )

        // The face develops almost immediately. Shoulder and jacket
        // points deliberately trail behind so the observer is recognised
        // before the rest of the photograph finishes materialising.
        const torso = clamp01((ny - 0.56) / 0.44)
        const delay =
          0.035 +
          torso * 0.54 +
          (1 - faceWeight) * 0.10 -
          featureWeight * 0.06 +
          Math.random() * 0.055
        foundRevealDelay.push(clamp01(delay))
      }
    }

    const pairCount = found.length / 2
    if (pairCount < 1800) throw new Error('Portrait sampling was too sparse')

    const pointCount = Math.min(pairCount, MAX_POINTS)
    const points = new Float32Array(pointCount * 2)
    const colors = new Uint8ClampedArray(pointCount * 3)
    const revealDelay = new Float32Array(pointCount)
    const stride = pairCount / pointCount
    for (let i = 0; i < pointCount; i++) {
      const sourceIndex = Math.min(
        pairCount - 1,
        Math.floor(i * stride + Math.random() * Math.min(1, stride))
      )
      points[i * 2] = found[sourceIndex * 2]
      points[i * 2 + 1] = found[sourceIndex * 2 + 1]
      colors[i * 3] = foundColors[sourceIndex * 3]
      colors[i * 3 + 1] = foundColors[sourceIndex * 3 + 1]
      colors[i * 3 + 2] = foundColors[sourceIndex * 3 + 2]
      revealDelay[i] = foundRevealDelay[sourceIndex]
    }

    return {
      points,
      colors,
      revealDelay,
      width,
      height,
      glyphPixels: pairCount,
      kind: 'portrait'
    }
  } catch (error) {
    console.warn('Portrait field unavailable; using latent fallback.', error)
    return buildLatentField(viewportWidth, viewportHeight)
  }
}
