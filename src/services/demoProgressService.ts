import { makeDemoProgress } from '../mock/progress'
import { ukToday } from '../utils/dates'
import type { ProgressService } from './progressService'

export const demoProgressService: ProgressService = {
  async getCurrentProgress() {
    const today = ukToday()
    return { kind: 'ready', progress: makeDemoProgress(today), today }
  },
}
