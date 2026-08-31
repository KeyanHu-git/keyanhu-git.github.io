/**
 * Page registry — every state of the single-page flow.
 *
 * The site is one page; navigating between entries transports the same
 * particle field into a new information state. Research pages share one
 * structured publication model so the production view and its layout lab
 * cannot drift apart.
 */

import { PAPER_MEDIA_ASSETS } from './paperMediaAssets'

export type PageId = 'home' | 'multimodal' | 'earth-observation' | 'about'

export interface WorkEntry {
  id: string
  title: string
  /** Month when the work first became publicly available. */
  published: `${number}-${number}`
  authors: string[]
  venue: string
  role: string
  links?: { label: string; href: string }[]
  image: string
  imageAlt: string
  imagePosition?: string
}

export interface PageDef {
  id: PageId
  /** TOC short label. */
  tocLabel: string
  /** Particle target — the giant centre word. */
  title: string
  italic: boolean
  italicSuffix?: string
  /** Italic subtitle line under the particle title. */
  subtitle: string
  /** Single mono meta strip — used by home. */
  meta?: string
  /** Publication rows — used by the two research-direction pages. */
  works?: WorkEntry[]
  /** A deliberately small closing surface beside the unresolved field. */
  closing?: {
    eyebrow: string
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
    meta: 'M.S. Student — Central South University',
  },
  {
    id: 'multimodal',
    tocLabel: '02  Multimodal',
    title: 'Multimodal Generation',
    italic: false,
    subtitle: 'Migrating generative priors across modalities, and resolving the discriminative–generative trade-off.',
    works: [
      {
        id: 'ltpbit',
        title: 'Learning the Target Priors Before Image Translation: A Decoupled Training Paradigm for Cross-Modal Image Translation in Remote Sensing',
        published: '2026-08',
        authors: ['Keyan Hu', 'Mingtao Wang', 'Ziyu Zhou', 'Tiandong Shi', 'Haifeng Li', 'Ji Qi', 'Chao Tao'],
        venue: 'Preprint',
        role: 'first author',
        links: [
          { label: 'arxiv', href: 'https://arxiv.org/abs/2608.28517' },
          { label: 'code', href: 'https://github.com/KeyanHu-git/LTP-BIT' },
          { label: 'project', href: 'https://keyanhu-git.github.io/LTP-BIT/' },
        ],
        image: PAPER_MEDIA_ASSETS.ltpbitMechanism.src,
        imageAlt: 'LTP-BIT prior-first learning mechanism contrasting coupled learning with decoupled target-prior pretraining and conditional adaptation.',
        imagePosition: 'center center',
      },
      {
        id: 'idgbr',
        title: 'A Gift from the Integration of Discriminative and Diffusion-based Generative Learning: Boundary Refinement Remote Sensing Semantic Segmentation',
        published: '2026-01',
        authors: ['Hao Wang', 'Keyan Hu', 'Xin Guo', 'Haifeng Li', 'Chao Tao'],
        venue: 'IEEE TPAMI',
        role: 'second author',
        links: [
          { label: 'doi', href: 'https://doi.org/10.1109/TPAMI.2026.3654243' },
          { label: 'code', href: 'https://github.com/KeyanHu-git/IDGBR' },
        ],
        image: PAPER_MEDIA_ASSETS.idgbrOverview.src,
        imageAlt: 'Comparison of diffusion-generated maps and discriminative predictions for remote-sensing segmentation.',
        imagePosition: '22% center',
      },
    ],
  },
  {
    id: 'earth-observation',
    tocLabel: '03  Earth Observation',
    title: 'Earth Observation',
    italic: false,
    subtitle: 'Environmental remote sensing — recovering what the satellites cannot measure directly.',
    works: [
      {
        id: 'pscnet',
        title: 'Progressive Scale Convolutional Network for Spatio-Temporal Downscaling of Soil Moisture: A Case Study over the Tibetan Plateau',
        published: '2026-06',
        authors: ['Ziyu Zhou', 'Keyan Hu', 'Ling Zhang', 'Zhaohui Xue', 'Yutian Fang', 'Yusha Zheng'],
        venue: 'Journal of Hydrology',
        role: 'co-first author',
        links: [
          { label: 'doi', href: 'https://doi.org/10.1016/j.jhydrol.2026.135854' },
          { label: 'code', href: 'https://github.com/KeyanHu-git/PSCNet' },
        ],
        image: PAPER_MEDIA_ASSETS.pscnetSpatial.src,
        imageAlt: 'Spatial soil-moisture reconstruction comparisons across the Tibetan Plateau.',
        imagePosition: 'center center',
      },
      {
        id: 'schanger',
        title: 'SChanger: Change Detection from a Semantic Change and Spatial Consistency Perspective',
        published: '2025-03',
        authors: ['Ziyu Zhou', 'Keyan Hu', 'Yutian Fang', 'Xiaoping Rui'],
        venue: 'IEEE J-STARS',
        role: 'second author',
        links: [
          { label: 'doi', href: 'https://doi.org/10.1109/JSTARS.2025.3555849' },
        ],
        image: PAPER_MEDIA_ASSETS.schangerComparison.src,
        imageAlt: 'Qualitative change-detection results comparing SChanger with prior methods.',
        imagePosition: 'center center',
      },
    ],
  },
  {
    id: 'about',
    tocLabel: '04  Still Looking',
    title: 'Keyan Hu',
    italic: true,
    subtitle: 'Still looking.',
    closing: {
      eyebrow: '04 / STILL LOOKING',
      links: [
        { label: 'email', href: 'mailto:phycheor@gmail.com' },
        { label: 'github', href: 'https://github.com/KeyanHu-git' },
      ],
    },
  },
]

export function nextPageId(current: PageId, dir: 1 | -1 = 1): PageId {
  const i = PAGES.findIndex((page) => page.id === current)
  const n = (i + dir + PAGES.length) % PAGES.length
  return PAGES[n].id
}
