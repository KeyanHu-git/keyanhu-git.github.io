export type DissolveDesign = 'baseline' | 'unweave' | 'solar-wind' | 'afterimage' | 'living-current'

export const DEFAULT_DISSOLVE_DESIGN: DissolveDesign = 'living-current'

export const DISSOLVE_DESIGNS: ReadonlyArray<{
  id: DissolveDesign
  label: string
  note: string
}> = [
  { id: 'baseline', label: 'Baseline', note: 'uniform latent scatter' },
  { id: 'unweave', label: 'Tissue Unweaving', note: 'anatomy releases in filaments' },
  { id: 'solar-wind', label: 'Solar Wind', note: 'asymmetric curved transport' },
  { id: 'afterimage', label: 'Afterimage', note: 'light migrates after structure' },
  { id: 'living-current', label: 'Living Current', note: 'unweaving carried by light wind' },
]
