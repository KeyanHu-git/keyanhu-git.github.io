/**
 * Verified author identities used by every research-page renderer.
 *
 * Keep this registry separate from publication copy so repeated authors have
 * one canonical profile URL. Entries are added only when an ORCID can be
 * matched through publisher DOI metadata or the author's own project page.
 */
export const AUTHOR_ORCIDS: Readonly<Record<string, string>> = {
  'Keyan Hu': '0000-0003-0168-5606',
  'Mingtao Wang': '0009-0007-6068-4829',
  'Ziyu Zhou': '0009-0006-1527-5703',
  'Tiandong Shi': '0000-0002-3828-3080',
  'Haifeng Li': '0000-0003-1173-6593',
  'Ji Qi': '0000-0001-7948-579X',
  'Chao Tao': '0000-0003-0071-310X',
  'Hao Wang': '0000-0002-3964-479X',
  'Xin Guo': '0009-0009-6154-120X',
  'Zhaohui Xue': '0000-0001-6253-2967',
  'Yutian Fang': '0009-0008-4839-0833',
  'Yusha Zheng': '0009-0002-9953-3706',
  'Xiaoping Rui': '0000-0002-7764-4272',
}

export function getAuthorOrcidUrl(author: string): string | null {
  const orcid = AUTHOR_ORCIDS[author]
  return orcid ? `https://orcid.org/${orcid}` : null
}
