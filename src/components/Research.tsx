import styles from './Research.module.css'

type Project = {
  slug: string
  title: string
  italicWord?: string
  role: string
  venue: string
  abstract: string
  metadata: string
  figure?: { src: string; alt: string }
  links: { label: string; href: string }[]
}

const projects: Project[] = [
  {
    slug: 'idgbr',
    title:
      'A Gift from the Integration of Discriminative and Diffusion-based Generative Learning',
    italicWord: 'Discriminative and Diffusion-based',
    role: 'Second author',
    venue: 'TPAMI · 2026',
    abstract:
      'Remote-sensing segmentation needs both large-region semantic correctness and pixel-accurate boundaries. Discriminative backbones dominate the former and blur the latter; diffusion models do the opposite. IDGBR composes them: a frozen discriminative segmenter proposes a coarse mask; a latent-diffusion refiner conditioned on the image and that mask recovers the boundary. The same pipeline transfers across five datasets without retraining the backbone.',
    metadata:
      'SegFormer ⇢ SD-v1.5 latent diffusion · cond DINOv2 ViT-g/14 · CHN6-CUG · FGFD · WHU-Building · Potsdam · Vaihingen',
    figure: {
      src: 'https://github.com/KeyanHu-git/IDGBR/raw/main/images/Model_architecture.png',
      alt: 'Two-stage IDGBR pipeline — discriminative coarse-mask producer feeding a latent-diffusion refiner conditioned on image + mask'
    },
    links: [
      { label: 'arXiv', href: 'https://arxiv.org/abs/2507.01573' },
      { label: 'code', href: 'https://github.com/KeyanHu-git/IDGBR' }
    ]
  },
  {
    slug: 'schanger',
    title:
      'Change Detection from a Semantic Change and Spatial Consistency Perspective',
    italicWord: 'Spatial Consistency',
    role: 'Second author',
    venue: 'IEEE J-STARS · 2025',
    abstract:
      'Bitemporal change detection is starved of paired training data. SChanger first pretrains on single-temporal semantic segmentation to seed feature priors, then fine-tunes a shared-weight Siamese head with an Extended Temporal Fusion Module that re-targets semantics from "all instances" to "changed instances." Change locations are spatially co-registered between time points — that inductive bias is injected as large-kernel attention.',
    metadata:
      'F1 92.87 LEVIR-CD · 97.62 CDD · 86.43 LEVIR-CD+ · 84.58 SYSU-CD · 93.20 WHU-CD · 68.95 S2Looking',
    links: [
      { label: 'arXiv', href: 'https://arxiv.org/abs/2503.20734' },
      {
        label: 'DOI',
        href: 'https://doi.org/10.1109/JSTARS.2025.3555849'
      }
    ]
  },
  {
    slug: 'pscnet',
    title:
      'Progressive Scale Convolutional Network for Spatio-Temporal Downscaling of Soil Moisture',
    italicWord: 'Spatio-Temporal',
    role: 'Second author',
    venue: 'preprint · 2025',
    abstract:
      'High-resolution soil-moisture inversion is bottlenecked by sparse fine-scale auxiliaries in time. PSCNet introduces validated high-temporal-resolution ERA5-Land variables to downscale the coarse SMAP passive-microwave product. A Multi-Frequency Temporal Fusion module captures temporal dynamics; a bespoke Squeeze-and-Excitation block preserves spatial detail. The pipeline delivers a seamless 10-km · 3-hour soil-moisture product across the Tibetan Plateau, 2016–2018.',
    metadata:
      'SMAP × ERA5-Land · MFTF + SE · 10-km / 3-hour TP product · mean R 0.881 · all in-situ sites top-3',
    links: [
      { label: 'arXiv', href: 'https://arxiv.org/abs/2510.10244' },
      { label: 'code', href: 'https://github.com/KeyanHu-git/PSCNet' }
    ]
  }
]

export default function Research() {
  return (
    <section className={styles.research} id="research">
      <header className={styles.header}>
        <p className={styles.eyebrow}>· selected work ·</p>
        <h2 className={styles.heading}>
          What we’ve <em>made</em>.
        </h2>
        <p className={styles.lede}>
          Three published projects, three different views on the same idea —
          that two models, given the right interface, can give each other
          what each one is missing.
        </p>
      </header>

      <ol className={styles.list}>
        {projects.map((p, i) => (
          <li key={p.slug} className={styles.item}>
            <div className={styles.itemNumber}>
              <span className={styles.itemIndex}>
                № {String(i + 1).padStart(2, '0')}
              </span>
              <span className={styles.itemVenue}>{p.venue}</span>
            </div>

            <article className={styles.itemBody}>
              <h3 className={styles.itemTitle}>
                {renderTitle(p.title, p.italicWord)}
              </h3>

              <p className={styles.itemRole}>{p.role}</p>

              {p.figure && (
                <figure className={styles.figure}>
                  <img
                    src={p.figure.src}
                    alt={p.figure.alt}
                    loading="lazy"
                  />
                  <figcaption className={styles.figcaption}>
                    Fig {i + 1}. {p.figure.alt}.
                    <span className={styles.metadata}>{p.metadata}</span>
                  </figcaption>
                </figure>
              )}

              <p className={styles.abstract}>{p.abstract}</p>

              {!p.figure && (
                <p className={styles.metadataOnly}>{p.metadata}</p>
              )}

              {p.links.length > 0 && (
                <ul className={styles.links}>
                  {p.links.map((l) => (
                    <li key={l.label}>
                      <a href={l.href} target="_blank" rel="noopener noreferrer">
                        {l.label}{' '}
                        <span className={styles.linkArrow} aria-hidden="true">
                          →
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          </li>
        ))}
      </ol>
    </section>
  )
}

function renderTitle(title: string, italicWord?: string) {
  if (!italicWord) return title
  const idx = title.indexOf(italicWord)
  if (idx < 0) return title
  return (
    <>
      {title.slice(0, idx)}
      <em>{italicWord}</em>
      {title.slice(idx + italicWord.length)}
    </>
  )
}
