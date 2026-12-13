import { makeDemoProgress } from '../mock/progress'
import { createProvisioningTestDouble } from '../mock/secureProvisioning'
import { shiftDays, ukToday } from '../utils/dates'
import type { ProgressService } from './progressService'

const today = ukToday()
const progress = makeDemoProgress(today)
progress.academicRecords = [
  ...progress.academicRecords,
  { id: 'demo-assessment-due', apprenticeId: progress.apprentice.id, module: 'Major Project', assessment: 'Project evaluation',
    submissionDueOn: shiftDays(today, 10), markedOn: null, mark: null },
]
const { id, fullName, programme } = progress.apprentice
const caller = 'fictional-apprentice'
const manager = 'fictional-manager'
const server = createProvisioningTestDouble({
  managers: [{ id: manager, name: 'Fictional manager', eligible: true }],
  apprentices: [{ id, name: fullName, programme, reference: 'DEMO', active: true,
    managerIds: [manager], state: 'assigned', revision: 'initial' }],
}, { [id]: caller }, [progress])

export const demoSelfService = server.services(caller, false).selfService
export const demoManagerQueue = server.services(manager, false).selfService
export const demoAdministratorQueue = server.services('fictional-administrator', true).selfService
export const demoSelfServiceProgress: ProgressService = {
  async getCurrentProgress() {
    const personal = server.personalProgress(caller)
    return personal ? { kind: 'ready', progress: personal, today: ukToday() } : { kind: 'denied' }
  },
}
