/**
 * Page registry — every state of the single-page flow.
 *
 * The site is one page; "navigating" between entries means the particle
 * cloud transports from one target distribution to the next via flow
 * matching. Each entry defines the particle target (the big word at
 * the centre), a subtitle, and either a single meta line (home / about)
 * or a list of publication rows (the research-direction pages).
 */

export type PageId = 'home' | 'multimodal' | 'earth-observation' | 'about'

/** One publication row on a research-direction page. */
export interface WorkEntry {
  /** Work title — the medium tier of the brightness/size ladder. */
  title: string
  /** Mono meta strip — venue · author position. */
  meta: string
  /** Outbound links for this work (doi preferred, then code). */
  links?: { label: string; href: string }[]
}

export interface PageDef {
  id: PageId
  /** TOC short label */
  tocLabel: string
  /** Particle target — the giant centre word */
  title: string
  italic: boolean
  /** Optional italic suffix rendered in the same font (e.g. " Hu") */
  italicSuffix?: string
  /** Italic subtitle line under the title (HTML allowed for <em> / <br>) */
  subtitle: string
  /** Single mono meta strip — used by home / about. */
  meta?: string
  /** Publication rows — used by direction pages (multimodal / earth-observation). */
  works?: WorkEntry[]
  /** The final page uses a sampled portrait rather than a typographic target. */
  visual?: 'text' | 'portrait'
  /** A deliberately small closing surface beside the portrait field. */
  closing?: {
    eyebrow: string
    name: string
    roles: string
    links: { label: string; href: string }[]
  }
}

export const PAGES: PageDef[] = [
  {
    id: 'home',
    tocLabel: '01  Home',
    title: 'Keyan',
    italic: false,
    italicSuffix: ' Hu',
    subtitle: 'The whole of life lies in seeing.',
    meta: '// graduate student · central south university · changsha'
  },
  {
    id: 'multimodal',
    tocLabel: '02  Multimodal',
    title: 'Multimodal Generation',
    italic: false,
    subtitle:
      'Migrating generative priors across modalities, and<br>resolving the discriminative–generative trade-off.',
    works: [
      {
        title: 'A Gift from the Integration of Discriminative and Diffusion-based Generative Learning: Boundary Refinement Remote Sensing Semantic Segmentation',
        meta: '// tpami 2026 · second author',
        links: [
          { label: 'doi',  href: 'https://doi.org/10.1109/TPAMI.2026.3654243' },
          { label: 'code', href: 'https://github.com/KeyanHu-git/IDGBR' }
        ]
      }
    ]
  },
  {
    id: 'earth-observation',
    tocLabel: '03  Earth Observation',
    title: 'Earth Observation',
    italic: false,
    subtitle:
      "Environmental remote sensing — recovering what<br>the satellites can’t measure directly.",
    works: [
      {
        title: 'Progressive Scale Convolutional Network for Spatio-Temporal Downscaling of Soil Moisture',
        meta: '// journal of hydrology 2026 · co-first',
        links: [
          { label: 'doi',  href: 'https://doi.org/10.1016/j.jhydrol.2026.135854' },
          { label: 'code', href: 'https://github.com/KeyanHu-git/PSCNet' }
        ]
      },
      {
        title: 'SChanger: Change Detection from a Semantic Change and Spatial Consistency Perspective',
        meta: '// j-stars 2025 · second author',
        links: [
          { label: 'doi', href: 'https://doi.org/10.1109/JSTARS.2025.3555849' }
        ]
      }
    ]
  },
  {
    id: 'about',
    tocLabel: '04  About',
    title: 'Keyan Hu',
    italic: true,
    visual: 'portrait',
    subtitle:
      'Geomatics by training. Working on<br>multimodal understanding & generation.',
    meta: '// changsha · researcher · builder',
    closing: {
      eyebrow: '04 / The observer',
      name: 'Keyan Hu',
      roles: 'Researcher · Builder · Observer',
      links: [
        { label: 'email', href: 'mailto:phycheor@gmail.com' },
        { label: 'github', href: 'https://github.com/KeyanHu-git' }
      ]
    }
  }
]

export function nextPageId(current: PageId, dir: 1 | -1 = 1): PageId {
  const i = PAGES.findIndex((p) => p.id === current)
  const n = (i + dir + PAGES.length) % PAGES.length
  return PAGES[n].id
}
