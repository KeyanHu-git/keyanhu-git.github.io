/**
 * Page registry — every state of the single-page flow.
 *
 * The site is one page; "navigating" between entries means the particle
 * cloud transports from one target distribution to the next via flow
 * matching. Each entry defines the particle target (the big word at
 * the centre), a subtitle, a meta line, and optional outbound links.
 */

export type PageId = 'home' | 'work-01' | 'work-02' | 'about'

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
  /** Mono meta strip below the subtitle */
  meta?: string
  /** Outbound links */
  links?: { label: string; href: string }[]
}

export const PAGES: PageDef[] = [
  {
    id: 'home',
    tocLabel: '01  Home',
    title: 'Keyan',
    italic: false,
    italicSuffix: ' Hu',
    subtitle:
      'Notes on conditional diffusion, cross-modal generative<br>models, and the work of <em>boundaries</em>.',
    meta: '// graduate student · central south university · changsha'
  },
  {
    id: 'work-01',
    tocLabel: '02  Discriminative',
    title: 'Discriminative',
    italic: false,
    subtitle:
      'A two-stage pipeline that lets each model<br>own what it is good at.',
    meta: '// TPAMI 2026 · second author',
    links: [
      { label: 'arXiv', href: 'https://arxiv.org/abs/2507.01573' },
      { label: 'Code',  href: 'https://github.com/KeyanHu-git/IDGBR' }
    ]
  },
  {
    id: 'work-02',
    tocLabel: '03  Change',
    title: 'Change',
    italic: true,
    subtitle:
      'A Siamese head with co-registration baked in<br>as inductive bias.',
    meta: '// J-STARS 2025 · second author',
    links: [
      { label: 'arXiv', href: 'https://arxiv.org/abs/2503.20734' },
      { label: 'DOI',   href: 'https://doi.org/10.1109/JSTARS.2025.3555849' }
    ]
  },
  {
    id: 'about',
    tocLabel: '04  About',
    title: 'Boundaries',
    italic: true,
    subtitle:
      'Where one model in a pipeline ends, the next begins.<br>I write here when something is interesting<br>enough to be re-read by a stranger.',
    meta: '// phycheor@gmail.com · github.com/KeyanHu-git'
  }
]

export function nextPageId(current: PageId, dir: 1 | -1 = 1): PageId {
  const i = PAGES.findIndex((p) => p.id === current)
  const n = (i + dir + PAGES.length) % PAGES.length
  return PAGES[n].id
}
