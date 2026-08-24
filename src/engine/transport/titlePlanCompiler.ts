import type { Particle } from '../core/types'
import type { TargetField } from '../textTargets'
import {
  buildTitleTargetPlan,
  captureLegacyTitlePlanInput,
  type TitleTargetPlan,
} from '../pools/titleField'
import { resolveTitleTransportMode } from './titleMode'

type CompileResponse = {
  id: number
  toXY: Float32Array
}

type Pending = {
  field: TargetField
  resolve: (plan: TitleTargetPlan) => void
  reject: (reason?: unknown) => void
}

/**
 * One small worker owned by one particle engine. Transport sorting is pure
 * preparation work, so it must not consume a presentation frame on the UI
 * thread. Typed inputs and results are transferred rather than cloned.
 */
export class TitlePlanCompiler {
  private readonly worker: Worker | null
  private readonly pending = new Map<number, Pending>()
  private nextId = 1

  constructor() {
    try {
      this.worker = new Worker(new URL('./titlePlan.worker.ts', import.meta.url), {
        type: 'module',
        name: 'title-transport-planner',
      })
      this.worker.onmessage = (event: MessageEvent<CompileResponse>) => {
        const request = this.pending.get(event.data.id)
        if (!request) return
        this.pending.delete(event.data.id)
        request.resolve({ field: request.field, toXY: event.data.toXY })
      }
      this.worker.onerror = (event) => {
        const error = new Error(event.message || 'Title transport Worker failed')
        for (const request of this.pending.values()) request.reject(error)
        this.pending.clear()
      }
    } catch {
      this.worker = null
    }
  }

  get available() {
    return this.worker !== null && resolveTitleTransportMode() === 'legacy'
  }

  compile(
    particles: Particle[],
    titleIdx: Int32Array,
    field: TargetField,
  ): Promise<TitleTargetPlan> {
    // The Hilbert debug planner stays synchronous because it is deliberately
    // opt-in and uses a different local-refinement algorithm.
    if (!this.available || !this.worker) {
      return Promise.resolve(buildTitleTargetPlan(particles, titleIdx, field))
    }
    const id = this.nextId++
    const { sourceXY, targetXY } = captureLegacyTitlePlanInput(particles, titleIdx, field)
    return new Promise((resolve, reject) => {
      this.pending.set(id, { field, resolve, reject })
      this.worker!.postMessage(
        { id, sourceXY, targetXY },
        [sourceXY.buffer, targetXY.buffer],
      )
    })
  }

  dispose() {
    this.worker?.terminate()
    const error = new Error('Title transport compiler disposed')
    for (const request of this.pending.values()) request.reject(error)
    this.pending.clear()
  }
}
