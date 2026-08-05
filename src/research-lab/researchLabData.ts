import { PAGES, type PageDef, type PageId } from '../content/pages'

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
