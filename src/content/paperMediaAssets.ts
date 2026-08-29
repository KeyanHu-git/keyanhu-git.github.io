import idgbrOverview480 from '../assets/papers/idgbr-overview-480.webp'
import idgbrOverview960 from '../assets/papers/idgbr-overview-960.webp'
import idgbrArchitecture480 from '../assets/papers/idgbr-architecture-480.webp'
import idgbrArchitecture960 from '../assets/papers/idgbr-architecture-960.webp'
import pscnetWorkflow480 from '../assets/papers/pscnet-workflow-480.webp'
import pscnetWorkflow960 from '../assets/papers/pscnet-workflow-960.webp'
import pscnetTemporal480 from '../assets/papers/pscnet-temporal-480.webp'
import pscnetTemporal960 from '../assets/papers/pscnet-temporal-960.webp'
import pscnetSpatial480 from '../assets/papers/pscnet-spatial-480.webp'
import pscnetSpatial960 from '../assets/papers/pscnet-spatial-960.webp'
import schangerComparison480 from '../assets/papers/schanger-comparison-480.webp'
import schangerComparison960 from '../assets/papers/schanger-comparison-960.webp'
import schangerArchitecture480 from '../assets/papers/schanger-architecture-480.webp'
import schangerArchitecture960 from '../assets/papers/schanger-architecture-960.webp'
import schangerModule480 from '../assets/papers/schanger-module-480.webp'
import schangerModule960 from '../assets/papers/schanger-module-960.webp'
import ltpbitMechanism480 from '../assets/papers/ltpbit-mechanism-480.webp'
import ltpbitMechanism960 from '../assets/papers/ltpbit-mechanism-960.webp'
import ltpbitMethodComposite480 from '../assets/papers/ltpbit-method-composite-480.webp'
import ltpbitMethodComposite960 from '../assets/papers/ltpbit-method-composite-960.webp'

export type ResponsivePaperMedia = {
  src: string
  srcSet: string
}

function responsive(small: string, large: string): ResponsivePaperMedia {
  return { src: large, srcSet: `${small} 480w, ${large} 960w` }
}

export const PAPER_MEDIA_ASSETS = {
  ltpbitMechanism: responsive(ltpbitMechanism480, ltpbitMechanism960),
  ltpbitMethodComposite: responsive(ltpbitMethodComposite480, ltpbitMethodComposite960),
  idgbrOverview: responsive(idgbrOverview480, idgbrOverview960),
  idgbrArchitecture: responsive(idgbrArchitecture480, idgbrArchitecture960),
  pscnetWorkflow: responsive(pscnetWorkflow480, pscnetWorkflow960),
  pscnetTemporal: responsive(pscnetTemporal480, pscnetTemporal960),
  pscnetSpatial: responsive(pscnetSpatial480, pscnetSpatial960),
  schangerComparison: responsive(schangerComparison480, schangerComparison960),
  schangerArchitecture: responsive(schangerArchitecture480, schangerArchitecture960),
  schangerModule: responsive(schangerModule480, schangerModule960),
} as const
