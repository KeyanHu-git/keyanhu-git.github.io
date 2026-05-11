import { useRef } from 'react'
import { useParticleHeading } from '../lib/useParticleHeading'
import styles from './Research.module.css'

/**
 * Three published projects. Each section's heading word claims the
 * particle cloud as it scrolls into view — the cloud literally
 * transports from "Keyan Hu" → "Discriminative" → "Change" →
 * "Downscaling" → "Boundaries" as you read.
 */

const fontMain = (px: number) =>
  `300 ${px}px/0.92 "Fraunces", Georgia, serif`
const fontItalic = (px: number) =>
  `italic 300 ${px}px/0.92 "Fraunces", Georgia, serif`

function IdgbrSection() {
  const ref = useRef<HTMLElement>(null)
  const anchor = useRef<HTMLDivElement>(null)

  useParticleHeading({
    id: 'idgbr',
    text: 'Discriminative',
    font: fontMain,
    getFontPx: () => Math.min(window.innerWidth * 0.085, 140),
    elRef: ref,
    anchorRef: anchor
  })

  return (
    <article ref={ref} className={`${styles.project} ${styles.idgbr}`}>
      <div className={styles.head}>
        <span className={styles.idx}>01</span>
        <span className={styles.venue}>TPAMI · 2026 · second author</span>
      </div>

      <div ref={anchor} className={styles.titleAnchor} aria-hidden="true">
        <span className={styles.particleLabel}>Discriminative</span>
        <span className={styles.particleLabelSub}>
          &nbsp;and&nbsp;<em>Diffusion-based</em>, integrated
        </span>
      </div>

      <p className={styles.body}>
        Dense semantic segmentation needs both large-region correctness and
        pixel-accurate boundaries. Discriminative backbones own the former
        and blur the latter; diffusion models do the opposite. So we composed
        them: a frozen segmenter proposes a coarse mask; a latent-diffusion
        refiner conditioned on the image and that mask recovers the boundary.
        The same pipeline transfers across five datasets without retraining the
        backbone.
      </p>

      <p className={styles.foot}>
        <span>SegFormer ⇢ SD-v1.5 latent diffusion · cond DINOv2 ViT-g/14</span>
        <span className={styles.dotSep}>·</span>
        <span>CHN6-CUG · FGFD · WHU-Building · Potsdam · Vaihingen</span>
      </p>

      <ul className={styles.links}>
        <li>
          <a href="https://arxiv.org/abs/2507.01573" target="_blank" rel="noopener noreferrer" data-cursor="arxiv →">
            arXiv <span aria-hidden>→</span>
          </a>
        </li>
        <li>
          <a href="https://github.com/KeyanHu-git/IDGBR" target="_blank" rel="noopener noreferrer" data-cursor="code →">
            code <span aria-hidden>→</span>
          </a>
        </li>
      </ul>
    </article>
  )
}

function SchangerSection() {
  const ref = useRef<HTMLElement>(null)
  const anchor = useRef<HTMLDivElement>(null)

  useParticleHeading({
    id: 'schanger',
    text: 'Change',
    font: fontItalic,
    getFontPx: () => Math.min(window.innerWidth * 0.11, 180),
    elRef: ref,
    anchorRef: anchor
  })

  return (
    <article ref={ref} className={`${styles.project} ${styles.schanger}`}>
      <div className={styles.head}>
        <span className={styles.idx}>02</span>
        <span className={styles.venue}>IEEE J-STARS · 2025 · second author</span>
      </div>

      <div ref={anchor} className={styles.titleAnchor} aria-hidden="true">
        <span className={styles.particleLabel}><em>Change</em></span>
        <span className={styles.particleLabelSub}>
          &nbsp;from semantic shift &amp; spatial consistency
        </span>
      </div>

      <p className={styles.body}>
        Bitemporal change detection is starved of paired training data, so we
        first pretrain on single-temporal semantic segmentation to seed feature
        priors. Then a shared-weight Siamese head with an Extended Temporal
        Fusion Module re-targets semantics from <em>all instances</em> to{' '}
        <em>changed instances</em>. The observation that change locations are
        spatially co-registered between time points is injected as large-kernel
        attention.
      </p>

      <p className={styles.foot}>
        <span>F1 92.87 LEVIR-CD · 97.62 CDD · 86.43 LEVIR-CD+</span>
        <span className={styles.dotSep}>·</span>
        <span>84.58 SYSU-CD · 93.20 WHU-CD · 68.95 S2Looking</span>
      </p>

      <ul className={styles.links}>
        <li>
          <a href="https://arxiv.org/abs/2503.20734" target="_blank" rel="noopener noreferrer" data-cursor="arxiv →">
            arXiv <span aria-hidden>→</span>
          </a>
        </li>
        <li>
          <a href="https://doi.org/10.1109/JSTARS.2025.3555849" target="_blank" rel="noopener noreferrer" data-cursor="doi →">
            DOI <span aria-hidden>→</span>
          </a>
        </li>
      </ul>
    </article>
  )
}

function PscnetSection() {
  const ref = useRef<HTMLElement>(null)
  const anchor = useRef<HTMLDivElement>(null)

  useParticleHeading({
    id: 'pscnet',
    text: 'Downscaling',
    font: fontMain,
    getFontPx: () => Math.min(window.innerWidth * 0.09, 150),
    elRef: ref,
    anchorRef: anchor
  })

  return (
    <article ref={ref} className={`${styles.project} ${styles.pscnet}`}>
      <div className={styles.head}>
        <span className={styles.idx}>03</span>
        <span className={styles.venue}>preprint · 2025 · second author</span>
      </div>

      <div ref={anchor} className={styles.titleAnchor} aria-hidden="true">
        <span className={styles.particleLabel}>Downscaling</span>
        <span className={styles.particleLabelSub}>
          &nbsp;soil moisture, Tibetan&nbsp;Plateau
        </span>
      </div>

      <p className={styles.body}>
        High-resolution soil-moisture inversion is bottlenecked by sparse
        fine-scale auxiliaries in time. PSCNet introduces validated
        high-temporal-resolution ERA5-Land variables to downscale the coarse
        SMAP passive-microwave product. A Multi-Frequency Temporal Fusion
        module captures temporal dynamics; a bespoke Squeeze-and-Excitation
        block preserves spatial detail. The result: a seamless 10-km · 3-hour
        product across the Tibetan Plateau, 2016 – 2018.
      </p>

      <p className={styles.foot}>
        <span>SMAP × ERA5-Land · MFTF + SE</span>
        <span className={styles.dotSep}>·</span>
        <span>mean R 0.881 · all in-situ sites top-3</span>
      </p>

      <ul className={styles.links}>
        <li>
          <a href="https://arxiv.org/abs/2510.10244" target="_blank" rel="noopener noreferrer" data-cursor="arxiv →">
            arXiv <span aria-hidden>→</span>
          </a>
        </li>
        <li>
          <a href="https://github.com/KeyanHu-git/PSCNet" target="_blank" rel="noopener noreferrer" data-cursor="code →">
            code <span aria-hidden>→</span>
          </a>
        </li>
      </ul>
    </article>
  )
}

export default function Research() {
  return (
    <section className={styles.research} id="work">
      <div className={styles.indexBar}>
        <span>work</span>
        <span className={styles.indexDot}>·</span>
        <span>01 — 03</span>
      </div>

      <IdgbrSection />
      <SchangerSection />
      <PscnetSection />
    </section>
  )
}
