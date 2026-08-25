import { buildLegacyTitlePlanFromInput } from '../pools/titleField'

type CompileRequest = {
  id: number
  sourceXY: Float32Array
  targetXY: Float32Array
}

type CompileResponse = {
  id: number
  toXY: Float32Array
}

self.onmessage = (event: MessageEvent<CompileRequest>) => {
  const { id, sourceXY, targetXY } = event.data
  const toXY = buildLegacyTitlePlanFromInput({ sourceXY, targetXY })
  const response: CompileResponse = { id, toXY }
  self.postMessage(response, { transfer: [toXY.buffer] })
}

export {}
