export interface AssignmentManager {
  id: string
  name: string
  eligible: boolean
}

export interface ApprenticeAssignment {
  id: string
  name: string
  reference: string
  programme: string
  active: boolean
  managerIds: string[]
  state: 'assigned' | 'unassigned' | 'review'
  revision?: string
}

export interface ManagerDirectorySnapshot {
  managers: AssignmentManager[]
  apprentices: ApprenticeAssignment[]
}

export interface AssignmentCommand {
  operation: 'assign' | 'reassign' | 'remove'
  apprenticeId: string
  previousManagerId: string | null
  managerId: string | null
  expectedRevision: string
  requestId: string
}

export type AssignmentResult =
  | { kind: 'verified'; requestId: string; apprenticeId: string; managerId: string | null }
  | { kind: 'denied' | 'conflict' | 'rolled-back' | 'unverified' }

export interface ManagerAdministration {
  load(): Promise<ManagerDirectorySnapshot>
  change?: (command: AssignmentCommand) => Promise<AssignmentResult>
}

export function planAssignment(
  directory: ManagerDirectorySnapshot, apprenticeId: string, managerId: string | null, requestId: string,
): AssignmentCommand | { error: string } {
  const apprentice = directory.apprentices.find((row) => row.id === apprenticeId)
  if (!apprentice?.active) return { error: 'Select an active apprentice.' }
  if (apprentice.state === 'review' || apprentice.managerIds.length !== (apprentice.state === 'assigned' ? 1 : 0) ||
      !apprentice.revision) {
    return { error: 'Review the existing access before changing this assignment.' }
  }
  if (managerId !== null && !directory.managers.some((manager) => manager.id === managerId && manager.eligible)) {
    return { error: 'Select an eligible APSI manager.' }
  }
  const previousManagerId = apprentice.managerIds[0] ?? null
  if (previousManagerId === managerId) {
    return { error: managerId ? 'This manager is already assigned.' : 'This apprentice has no assignment to remove.' }
  }
  return {
    operation: managerId === null ? 'remove' : previousManagerId === null ? 'assign' : 'reassign',
    apprenticeId, previousManagerId, managerId, expectedRevision: apprentice.revision, requestId,
  }
}

export async function submitAssignment(change: NonNullable<ManagerAdministration['change']>, command: AssignmentCommand) {
  try {
    const result = await change(command)
    if (result.kind !== 'verified') return result.kind
    return result.requestId === command.requestId && result.apprenticeId === command.apprenticeId &&
      result.managerId === command.managerId ? 'verified' : 'unverified'
  } catch {
    return 'unverified'
  }
}
