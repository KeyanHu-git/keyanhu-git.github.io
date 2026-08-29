import {
  PAGES,
  type PageDef,
  type PageId,
  type WorkEntry,
} from '../content/pages'
import { PAPER_MEDIA_ASSETS } from '../content/paperMediaAssets'

export type ResearchLabPageId = Extract<PageId, 'multimodal' | 'earth-observation'>
export type ResearchLabPage = PageDef & { id: ResearchLabPageId }

function researchPage(id: ResearchLabPageId): ResearchLabPage {
  const page = PAGES.find((candidate) => candidate.id === id)
  if (!page?.works?.length) {
    throw new Error(`Missing research page data for ${id}`)
  }
  return page as ResearchLabPage
}

/**
 * The lab reads the production registry directly. Layout experiments can
 * change geometry, but titles, authors, links and figures have one owner.
 */
export const RESEARCH_LAB_PAGES: Record<ResearchLabPageId, ResearchLabPage> = {
  multimodal: researchPage('multimodal'),
  'earth-observation': researchPage('earth-observation'),
}

export type ResearchLabMediaFrame = {
  src: string
  srcSet?: string
  alt: string
  label: string
  fit?: 'cover' | 'contain'
  position?: string
  scale?: number
  saturation?: number
  brightness?: number
  background?: string
  tone?: 'natural' | 'paper-on-dark'
  surface?: 'field' | 'paper'
}

/**
 * Shared figure selections for the production research pages and the lab.
 *
 * Each publication keeps one default representative image in the production
 * registry, while this layer adds verified alternate figures from the authors'
 * repositories and the latest arXiv HTML. Both surfaces therefore exercise the
 * same media behavior and cannot drift after a lab iteration is promoted.
 */
export const RESEARCH_LAB_MEDIA: Record<string, ResearchLabMediaFrame[]> = {
  ltpbit: [
    {
      ...PAPER_MEDIA_ASSETS.ltpbitMechanism,
      alt: 'LTP-BIT prior-first learning mechanism contrasting coupled learning with decoupled target-prior pretraining and conditional adaptation.',
      label: 'Prior-first learning mechanism',
      fit: 'contain',
      position: 'center center',
      scale: 0.99,
      background: '#f7f6f2',
      tone: 'natural',
      surface: 'paper',
    },
    {
      ...PAPER_MEDIA_ASSETS.ltpbitArchitecture,
      alt: 'Complete P-DART dual-stream conditional adaptation architecture in its original paper orientation.',
      label: 'P-DART model architecture',
      fit: 'contain',
      position: 'center center',
      scale: 0.99,
      background: '#f7f6f2',
      tone: 'natural',
      surface: 'paper',
    },
    {
      ...PAPER_MEDIA_ASSETS.ltpbitPriorScaling,
      alt: 'Target-domain prior initialization, model scaling, and pretraining-data scaling diagnostics for LTP-BIT.',
      label: 'Prior initialization and scaling',
      fit: 'contain',
      position: 'center center',
      scale: 0.99,
      background: '#f7f6f2',
      tone: 'natural',
      surface: 'paper',
    },
    {
      ...PAPER_MEDIA_ASSETS.ltpbitFeatureRecovery,
      alt: 'Prior and translation target-feature recovery rates across nested target-prior pretraining pools.',
      label: 'Target-feature recovery diagnostics',
      fit: 'contain',
      position: 'center center',
      scale: 0.99,
      background: '#f7f6f2',
      tone: 'natural',
      surface: 'paper',
    },
  ],
  idgbr: [
    {
      ...PAPER_MEDIA_ASSETS.idgbrOverview,
      alt: 'Comparison of diffusion-generated maps and discriminative predictions for remote-sensing segmentation.',
      label: 'Discriminative and generative comparison',
      fit: 'contain',
      position: 'center center',
      scale: 0.99,
      background: '#f7f6f2',
      tone: 'natural',
      surface: 'paper',
    },
    {
      ...PAPER_MEDIA_ASSETS.idgbrArchitecture,
      alt: 'Detailed appendix architecture of IDGBR, including the two-stage data flow, denoising U-Net, conditional guidance network, and conditional guidance module.',
      label: 'Appendix model architecture',
      fit: 'contain',
      position: 'center center',
      scale: 0.98,
      background: '#f7f6f2',
      tone: 'natural',
      surface: 'paper',
    },
  ],
  pscnet: [
    {
      ...PAPER_MEDIA_ASSETS.pscnetWorkflow,
      alt: 'Overall framework and methodological workflow of PSCNet soil-moisture spatial downscaling.',
      label: 'Overall downscaling workflow',
      fit: 'contain',
      position: 'center center',
      scale: 1.1,
      brightness: 0.94,
      saturation: 0.96,
      background: '#050514',
      tone: 'paper-on-dark',
    },
    {
      ...PAPER_MEDIA_ASSETS.pscnetTemporal,
      alt: 'Multi-year temporal soil-moisture dynamics across five Tibetan Plateau observation networks.',
      label: 'Temporal dynamics',
      fit: 'contain',
      position: 'center center',
      scale: 1.12,
      brightness: 0.94,
      saturation: 0.96,
      background: '#050514',
      tone: 'paper-on-dark',
    },
    {
      ...PAPER_MEDIA_ASSETS.pscnetSpatial,
      alt: 'Corrected spatial soil-moisture downscaling comparison from the latest PSCNet manuscript.',
      label: 'Spatial downscaling results',
      fit: 'contain',
      position: 'center center',
      scale: 1.06,
      brightness: 0.94,
      saturation: 0.96,
      background: '#050514',
      tone: 'paper-on-dark',
    },
  ],
  schanger: [
    {
      ...PAPER_MEDIA_ASSETS.schangerComparison,
      alt: 'Qualitative change-detection comparison on LEVIR-CD, including SChanger predictions.',
      label: 'Qualitative comparison',
      fit: 'contain',
      position: 'center center',
      brightness: 0.96,
      saturation: 0.98,
      background: '#050514',
    },
    {
      ...PAPER_MEDIA_ASSETS.schangerArchitecture,
      alt: 'Overall SChanger architecture with lightweight feature enhancement and spatial consistency attention modules.',
      label: 'SChanger architecture',
      fit: 'contain',
      position: 'center center',
      brightness: 0.97,
      saturation: 0.96,
      background: '#050514',
    },
    {
      ...PAPER_MEDIA_ASSETS.schangerModule,
      alt: 'Detailed SChanger module design for shared spatial attention, temporal fusion, and lightweight feature enhancement.',
      label: 'Module design',
      fit: 'contain',
      position: 'center center',
      brightness: 0.97,
      saturation: 0.96,
      background: '#050514',
    },
  ],
}

export function researchLabMediaFor(paper: WorkEntry): ResearchLabMediaFrame[] {
  return RESEARCH_LAB_MEDIA[paper.id] ?? [
    {
      src: paper.image,
      alt: paper.imageAlt,
      label: 'Representative figure',
      fit: 'cover',
      position: paper.imagePosition ?? 'center center',
    },
  ]
}
