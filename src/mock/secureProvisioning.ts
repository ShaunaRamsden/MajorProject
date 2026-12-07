import type { ReviewCommand, ReviewDetails, ReviewProvisioning } from '../services/reviewAdministration'
import { validReviewDate, validateReviewCompletion, validateReviewSchedule } from '../utils/reviews'
import type { CatalogueSkill, SkillAssignment, SkillsProvisioning } from '../services/skillsAdministration'
import { evidenceLabels, validateSkill } from '../utils/skills'
import type { CertificationDetails, CertificationProvisioning } from '../services/certificationAdministration'
import { validateCertification } from '../utils/certifications'
import type { MilestoneDetails, MilestoneProvisioning, MilestoneWriteResult } from '../services/milestoneAdministration'
import { validateMilestone } from '../utils/milestoneForm'
import { ukToday } from '../utils/dates'
import type { AssessmentProvisioning, AssessmentDetails } from '../services/academicAdministration'
import { AcademicSaveError } from '../services/academicAdministration'
import type { AssignmentCommand, ManagerAdministration, ManagerDirectorySnapshot } from '../services/managerAdministration'
import { planAssignment } from '../services/managerAdministration'
import { assessmentIdentity, validateAssessment } from '../utils/academicAdministration'

type AssignmentChange = NonNullable<ManagerAdministration['change']>
type Result = Awaited<ReturnType<AssignmentChange>> | Awaited<ReturnType<AssessmentProvisioning['create']>> | MilestoneWriteResult
type Failure = 'denied' | 'conflict' | 'rolled-back'
type Access = { ownerId: string; managedManagerId: string | null; unrelatedReaders: string[] }
type StoredAssessment = { detail: AssessmentDetails; access: Access }
type LocalState = {
  directory: ManagerDirectorySnapshot
  records: StoredAssessment[]
  milestones: { detail: MilestoneDetails; access: Access }[]
  certifications: { detail: CertificationDetails; access: Access }[]
  catalogue: CatalogueSkill[]
  skillAssignments: { detail: SkillAssignment; access: Access }[]
  reviews: { detail: ReviewDetails; access: Access }[]
  receipts: Record<string, { caller: string; fingerprint: string; result: Result }>
}

export function createProvisioningTestDouble(initial: ManagerDirectorySnapshot, owners: Record<string, string>) {
  let state: LocalState = { directory: structuredClone(initial), records: [], milestones: [], certifications: [], catalogue: [], skillAssignments: [], reviews: [], receipts: {} }
  let queue = Promise.resolve<unknown>(undefined)
  let nextFailure: 'owner' | 'share' | undefined
  let conflict = false

  function transaction<ResultType>(work: (draft: LocalState) => ResultType): Promise<ResultType> {
    const result = queue.then(() => {
      const draft = structuredClone(state)
      const receipt = work(draft)
      state = draft
      return receipt
    })
    queue = result.catch(() => undefined)
    return result
  }

  class DuplicateSkill extends Error {}

  class Rejected extends Error {
    constructor(readonly kind: Failure) { super(kind) }
  }

  function execute<ResultType extends Result>(caller: string, administrator: boolean, id: string, fingerprint: string,
    work: (draft: LocalState) => ResultType, authorize?: (draft: LocalState) => void) {
    return transaction(draft => {
      if (!administrator) throw new Rejected('denied')
      authorize?.(draft)
      const receipt = Object.hasOwn(draft.receipts, id) ? draft.receipts[id] : undefined
      if (receipt) {
        if (receipt.caller !== caller || receipt.fingerprint !== fingerprint) throw new Rejected('conflict')
        return receipt.result as ResultType
      }
      if (conflict) {
        conflict = false
        throw new Rejected('conflict')
      }
      const result = work(draft)
      draft.receipts[id] = { caller, fingerprint, result }
      return result
    }).catch((error: unknown) => {
      if (error instanceof Rejected) return { kind: error.kind }
      throw error
    })
  }

  function verifyAccess(row: { access: Access }, ownerId: string, managerId: string | null) {
    const failure = nextFailure
    nextFailure = undefined
    if (failure === 'owner' || failure === 'share' || row.access.ownerId !== ownerId || row.access.managedManagerId !== managerId) {
      throw new Rejected('rolled-back')
    }
  }

  function assignment(command: AssignmentCommand, caller: string, administrator: boolean): ReturnType<AssignmentChange> {
    const fingerprint = JSON.stringify(['assignment', command.operation, command.apprenticeId,
      command.previousManagerId, command.managerId, command.expectedRevision])
    return execute(caller, administrator, command.requestId, fingerprint, draft => {
      const planned = planAssignment(draft.directory, command.apprenticeId, command.managerId, command.requestId)
      if ('error' in planned || planned.expectedRevision !== command.expectedRevision ||
          planned.previousManagerId !== command.previousManagerId || planned.operation !== command.operation) throw new Rejected('conflict')
      const row = draft.directory.apprentices.find(({ id }) => id === command.apprenticeId)!
      const owner = owners[row.id]
      if (!owner) throw new Rejected('conflict')
      for (const record of [...draft.records, ...draft.milestones, ...draft.certifications, ...draft.skillAssignments, ...draft.reviews].filter(({ detail }) => detail.apprenticeId === row.id)) {
        record.access.managedManagerId = command.managerId
        verifyAccess(record, owner, command.managerId)
      }
      row.managerIds = command.managerId ? [command.managerId] : []
      row.state = command.managerId ? 'assigned' : 'unassigned'
      row.revision = crypto.randomUUID()
      return { kind: 'verified' as const, requestId: command.requestId, apprenticeId: row.id, managerId: command.managerId }
    })
  }

  function assignedOwner(draft: LocalState, apprenticeId: string, expectedRevision: string) {
    const row = draft.directory.apprentices.find(item => item.id === apprenticeId)
    const manager = draft.directory.managers.find(item => item.id === row?.managerIds[0] && item.eligible)
    const owner = owners[apprenticeId]
    if (!row?.active || row.state !== 'assigned' || row.revision !== expectedRevision ||
        row.managerIds.length !== 1 || !owner || !manager || manager.id === owner) throw new Rejected('conflict')
    return { row, manager, owner }
  }

  function services(caller: string, administrator: boolean) {
    const empty = { id: '', apprenticeId: '', module: '', assessment: '', mark: null, markedOn: null }
    const managers: ManagerAdministration = {
      load: async () => {
        if (!administrator) throw new Rejected('denied')
        return structuredClone(state.directory)
      },
      change: command => assignment(command, caller, administrator),
    }
    const provisioning: AssessmentProvisioning = {
      candidates: async () => {
        if (!administrator) throw new Rejected('denied')
        return state.directory.apprentices.flatMap(row => row.active && row.state === 'assigned' && row.revision &&
          row.managerIds.length === 1 && state.directory.managers.some(manager => manager.id === row.managerIds[0] && manager.eligible)
          ? [{ id: row.id, name: row.name, revision: row.revision }] : [])
      },
      create: command => {
        const { fields, errors } = validateAssessment(command.values, empty, true)
        const fingerprint = JSON.stringify(['assessment', command.apprenticeId, command.expectedRevision, fields])
        return execute(caller, administrator, command.requestId, fingerprint, draft => {
          if (Object.keys(errors).length) throw new Rejected('conflict')
          const row = draft.directory.apprentices.find(({ id }) => id === command.apprenticeId)
          const manager = draft.directory.managers.find(item => item.id === row?.managerIds[0] && item.eligible)
          const owner = owners[command.apprenticeId]
          if (!row?.active || row.state !== 'assigned' || row.managerIds.length !== 1 || !manager ||
              row.revision !== command.expectedRevision || !owner) throw new Rejected('conflict')
          if (draft.records.some(({ detail }) => detail.apprenticeId === row.id &&
            assessmentIdentity(detail) === assessmentIdentity(fields))) throw new Rejected('conflict')
          const assessmentId = crypto.randomUUID()
          const record = {
            detail: { ...fields, id: assessmentId, apprenticeId: row.id, apprenticeName: row.name, active: true, revision: crypto.randomUUID() },
            access: { ownerId: owner, managedManagerId: manager.id, unrelatedReaders: [] },
          }
          draft.records.push(record)
          verifyAccess(record, owner, manager.id)
          return { kind: 'verified' as const, requestId: command.requestId, apprenticeId: row.id, assessmentId }
        })
      },
      update: (original, values) => transaction(draft => {
        if (!administrator) throw new AcademicSaveError('Dataverse denied permission to edit this assessment.')
        const row = draft.records.find(({ detail }) => detail.id === original.id)
        if (!row?.detail.active || row.detail.revision !== original.revision ||
            row.access.ownerId !== owners[row.detail.apprenticeId]) throw new AcademicSaveError('The assessment could not be verified.')
        const { fields, errors } = validateAssessment(values, row.detail, true)
        if (Object.keys(errors).length) throw new AcademicSaveError('Check the assessment fields before saving.')
        if (draft.records.some(({ detail }) => detail.id !== row.detail.id && detail.apprenticeId === row.detail.apprenticeId &&
          assessmentIdentity(detail) === assessmentIdentity(fields))) throw new AcademicSaveError('An equivalent assessment already exists.')
        row.detail = { ...row.detail, ...fields, revision: crypto.randomUUID() }
      }),
    }
    const milestones: MilestoneProvisioning = {
      candidates: provisioning.candidates,
      save: command => {
        const { values, errors } = validateMilestone(command.values, ukToday())
        const fingerprint = JSON.stringify(['milestone', command.kind, command.kind === 'create' ? command.apprenticeId : command.id,
          command.expectedRevision, values])
        return execute(caller, administrator, command.requestId, fingerprint, draft => {
          if (Object.keys(errors).length) throw new Rejected('conflict')
          const fields = { ...values, completedOn: values.completedOn || null }
          if (command.kind === 'update') {
            const row = draft.milestones.find(item => item.detail.id === command.id)
            if (!row?.detail.active || row.detail.revision !== command.expectedRevision ||
                row.access.ownerId !== owners[row.detail.apprenticeId]) throw new Rejected('conflict')
            row.detail = { ...row.detail, ...fields, revision: crypto.randomUUID() }
            return { kind: 'verified' as const, id: row.detail.id, requestId: command.requestId }
          }
          const { row, manager, owner } = assignedOwner(draft, command.apprenticeId, command.expectedRevision)
          const id = crypto.randomUUID()
          const created = { detail: { ...fields, id, apprenticeId: row.id, active: true, revision: crypto.randomUUID() },
            access: { ownerId: owner, managedManagerId: manager.id, unrelatedReaders: [] } }
          draft.milestones.push(created)
          verifyAccess(created, owner, manager.id)
          return { kind: 'verified' as const, id, requestId: command.requestId }
        })
      },
    }
    const certifications: CertificationProvisioning = {
      candidates: provisioning.candidates,
      save: command => {
        const key = command.kind === 'create' ? command.apprenticeId : command.id
        const { values } = validateCertification(command.values, ukToday())
        const fingerprint = JSON.stringify(['certification', command.kind, key, command.expectedRevision, values])
        return execute(caller, administrator, command.requestId, fingerprint, draft => {
          const existing = command.kind === 'update' ? draft.certifications.find(item => item.detail.id === command.id) : undefined
          const { errors } = validateCertification(values, ukToday(), existing?.detail)
          if (Object.keys(errors).length) throw new Rejected('conflict')
          const detail = { ...values, targetOn: values.targetOn || null, achievedOn: values.achievedOn || null,
            expiresOn: values.expiresOn || null, revision: crypto.randomUUID() }
          if (command.kind === 'update') {
            if (!existing?.detail.active || existing.detail.revision !== command.expectedRevision) throw new Rejected('conflict')
            const assignment = draft.directory.apprentices.find(row => row.id === existing.detail.apprenticeId)
            const owner = owners[existing.detail.apprenticeId]
            if (!assignment || !owner || existing.access.ownerId !== owner) throw new Rejected('conflict')
            existing.detail = { ...existing.detail, ...detail }
            verifyAccess(existing, owner, assignment.managerIds[0] ?? null)
            return { kind: 'verified' as const, id: existing.detail.id, requestId: command.requestId }
          }
          const { row, manager, owner } = assignedOwner(draft, command.apprenticeId, command.expectedRevision)
          const id = crypto.randomUUID()
          const created = { detail: { ...detail, id, apprenticeId: row.id, active: true },
            access: { ownerId: owner, managedManagerId: manager.id, unrelatedReaders: [] } }
          draft.certifications.push(created)
          verifyAccess(created, owner, manager.id)
          return { kind: 'verified' as const, id, requestId: command.requestId }
        })
      },
    }
    const skills: SkillsProvisioning = {
      candidates: provisioning.candidates,
      save: command => {
        const catalogue = command.kind === 'add-skill' || command.kind === 'edit-skill'
        const validated = catalogue ? validateSkill(command.values) : undefined
        const fingerprint = JSON.stringify(validated ? { ...command, values: validated.values } : command)
        return execute(caller, administrator, command.requestId, fingerprint, draft => {
          if (catalogue && validated) {
            const { errors, values } = validated
            if (Object.keys(errors).length) throw new Rejected('conflict')
            const reference = values.reference.toLocaleLowerCase('en-GB')
            const duplicate = draft.catalogue.find(row => row.reference?.toLocaleLowerCase('en-GB') === reference)
            const revision = crypto.randomUUID()
            if (command.kind === 'edit-skill') {
              const row = draft.catalogue.find(item => item.id === command.id)
              if (!row?.active || row.revision !== command.expectedRevision || row.reference !== values.reference)
                throw new Rejected('conflict')
              Object.assign(row, values, { revision })
              return { kind: 'verified' as const, id: row.id, requestId: command.requestId }
            }
            if (duplicate) throw new DuplicateSkill()
            const id = crypto.randomUUID()
            draft.catalogue.push({ ...values, id, revision, active: true })
            return { kind: 'verified' as const, id, requestId: command.requestId }
          }
          if (!('stage' in command) || !Object.hasOwn(evidenceLabels, command.stage)) throw new Rejected('conflict')
          if (command.kind === 'update-stage') {
            const existing = draft.skillAssignments.find(item => item.detail.id === command.id)
            if (!existing?.detail.active || existing.detail.revision !== command.expectedRevision) throw new Rejected('conflict')
            const apprentice = draft.directory.apprentices.find(row => row.id === existing.detail.apprenticeId)
            const owner = owners[existing.detail.apprenticeId]
            if (!apprentice || !owner || existing.access.ownerId !== owner) throw new Rejected('conflict')
            const updatedOn = existing.detail.stage === command.stage ? existing.detail.updatedOn : ukToday()
            existing.detail = { ...existing.detail, stage: command.stage, updatedOn, revision: crypto.randomUUID() }
            verifyAccess(existing, owner, apprentice.managerIds[0] ?? null)
            return { kind: 'verified' as const, id: existing.detail.id, requestId: command.requestId }
          }
          const { row, manager, owner } = assignedOwner(draft, command.apprenticeId, command.expectedRevision)
          if (!draft.catalogue.some(skill => skill.id === command.skillId && skill.active)) throw new Rejected('conflict')
          if (draft.skillAssignments.some(({ detail }) => detail.apprenticeId === row.id && detail.skillId === command.skillId))
            throw new DuplicateSkill()
          const id = crypto.randomUUID()
          const created = {
            detail: { id, apprenticeId: row.id, skillId: command.skillId, stage: command.stage, updatedOn: ukToday(),
              active: true, revision: crypto.randomUUID() },
            access: { ownerId: owner, managedManagerId: manager.id, unrelatedReaders: [] },
          }
          draft.skillAssignments.push(created)
          verifyAccess(created, owner, manager.id)
          return { kind: 'verified' as const, id, requestId: command.requestId }
        }).catch((error: unknown) => {
          if (error instanceof DuplicateSkill) return { kind: 'duplicate' as const }
          throw error
        })
      },
    }
    const manager = state.directory.managers.find(row => row.id === caller && row.eligible)
    function verifyReviewer(draft: LocalState, command: ReviewCommand) {
      const record = command.kind === 'schedule' ? undefined : draft.reviews.find(row => row.detail.id === command.id)
      const apprenticeId = command.kind === 'schedule' ? command.apprenticeId : record?.detail.apprenticeId
      const profile = draft.directory.apprentices.find(row => row.id === apprenticeId)
      const owner = apprenticeId ? owners[apprenticeId] : undefined
      if (!profile?.active || !owner || caller === owner ||
          (!administrator && (!manager || profile.managerIds.length !== 1 || profile.managerIds[0] !== caller || command.kind === 'edit')))
        throw new Rejected('denied')
      return { record, profile, owner }
    }

    const reviews: ReviewProvisioning = {
      candidates: async () => {
        if (administrator) return provisioning.candidates()
        if (!manager) throw new Rejected('denied')
        return state.directory.apprentices.flatMap(row => row.active && row.state === 'assigned' && row.revision &&
          row.managerIds.length === 1 && row.managerIds[0] === caller && owners[row.id] !== caller
          ? [{ id: row.id, name: row.name, revision: row.revision }] : [])
      },
      save(command) {
        const fingerprint = JSON.stringify(command)
        return execute(caller, administrator || Boolean(manager), command.requestId, fingerprint, draft => {
          const { record, profile, owner } = verifyReviewer(draft, command)
          if (profile.revision !== command.expectedAssignment) throw new Rejected('conflict')
          if (command.kind === 'schedule') {
            if (Object.keys(validateReviewSchedule(command.values, !administrator)).length)
              throw new Rejected('conflict')
            const assigned = assignedOwner(draft, profile.id, command.expectedAssignment)
            const id = crypto.randomUUID()
            const detail = { title: command.values.title, scheduledOn: command.values.scheduledOn,
              reviewer: administrator ? command.values.reviewer : manager!.name,
              id, apprenticeId: profile.id, status: 'scheduled' as const, active: true, revision: crypto.randomUUID() }
            const created = { detail, access: { ownerId: owner, managedManagerId: assigned.manager.id, unrelatedReaders: [] } }
            draft.reviews.push(created)
            verifyAccess(created, owner, assigned.manager.id)
            return { kind: 'verified' as const, id, requestId: command.requestId }
          }
          if (!record?.detail.active || record.detail.revision !== command.rowVersion || record.detail.status !== 'scheduled' ||
              record.access.ownerId !== owner) throw new Rejected('conflict')
          let changes: Partial<ReviewDetails>
          if (command.kind === 'complete') {
            if (Object.keys(validateReviewCompletion(command.values, ukToday())).length) throw new Rejected('conflict')
            changes = { completedOn: command.values.completedOn, outcome: command.values.outcome || null,
              nextReviewOn: command.values.nextReviewOn || null, status: 'complete' }
          } else if (command.kind === 'reschedule') {
            if (!validReviewDate(command.scheduledOn)) throw new Rejected('conflict')
            changes = { scheduledOn: command.scheduledOn }
          } else {
            if (Object.keys(validateReviewSchedule(command.values, false)).length) throw new Rejected('conflict')
            const { title, reviewer, scheduledOn } = command.values
            changes = { title, reviewer, scheduledOn }
          }
          record.detail = { ...record.detail, ...changes, revision: crypto.randomUUID() }
          verifyAccess(record, owner, profile.managerIds[0] ?? null)
          return { kind: 'verified' as const, id: command.id, requestId: command.requestId }
        }, draft => {
          verifyReviewer(draft, command)
          if (!administrator && command.kind === 'schedule' && command.values.reviewer.trim()) throw new Rejected('denied')
        })
      },
    }
    return { managers, provisioning, milestones, certifications, skills, reviews }
  }

  return {
    services,
    snapshot: () => structuredClone(state),
    addIndependentReader: (id: string, readerId: string) => {
      const record = [...state.records, ...state.skillAssignments, ...state.reviews].find(({ detail }) => detail.id === id)
      if (!record) throw new Error('Fictional record unavailable.')
      record.access.unrelatedReaders.push(readerId)
    },
    failNextVerification: (kind: 'owner' | 'share') => { nextFailure = kind },
    failNextClaim: () => { conflict = true },
  }
}
