export interface WorkspaceApprentice {
  id: string
  name: string
  programme: string
}

export type WorkspaceResult =
  | { kind: 'ready'; apprentices: WorkspaceApprentice[]; canAdminister: boolean; adminCheckFailed: boolean }
  | { kind: 'denied' }

export interface WorkspaceService {
  getWorkspace(): Promise<WorkspaceResult>
}
