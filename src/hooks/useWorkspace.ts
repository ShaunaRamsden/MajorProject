import { useEffect, useState } from 'react'
import type { WorkspaceResult, WorkspaceService } from '../services/workspaceService'

export type WorkspaceState = WorkspaceResult | { kind: 'loading' } | { kind: 'error' }

export function useWorkspace(service?: WorkspaceService) {
  const [state, setState] = useState<WorkspaceState>({ kind: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!service) return
    let current = true
    void service.getWorkspace().then(
      (result) => { if (current) setState(result) },
      () => { if (current) setState({ kind: 'error' }) },
    )
    return () => { current = false }
  }, [service, attempt])

  function retry() {
    setState({ kind: 'loading' })
    setAttempt((previous) => previous + 1)
  }

  return { state, retry }
}
