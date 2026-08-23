export type DissolveDesign = 'baseline' | 'unweave' | 'solar-wind' | 'afterimage' | 'living-current'
export type EyeEntryDesign = DissolveDesign | 'wind-dissolve'

export const DEFAULT_DISSOLVE_DESIGN: DissolveDesign = 'living-current'
export const DEFAULT_EYE_ENTRY_DESIGN: EyeEntryDesign = 'wind-dissolve'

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

export const EYE_ENTRY_DESIGNS: ReadonlyArray<{
  id: EyeEntryDesign
  label: string
  note: string
}> = [
  ...DISSOLVE_DESIGNS,
  {
    id: 'wind-dissolve',
    label: 'Wind Dissolve',
    note: 'brief hold, then every particle shrinks and loses light in the wind',
  },
]
