import { useEffect, useState } from 'react'
import type { WorkspaceResult, WorkspaceService } from '../services/workspaceService'

export type WorkspaceState = WorkspaceResult | { kind: 'loading' } | { kind: 'error' }

export function useWorkspace(service?: WorkspaceService) {
  const [loaded, setLoaded] = useState<{ source?: WorkspaceService; state: WorkspaceState; checkedAt?: string }>({
    source: service, state: { kind: 'loading' },
  })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!service) return
    let current = true
    void service.getWorkspace().then(
      (result) => {
        if (current) setLoaded({ source: service, state: result, checkedAt: result.kind === 'ready' ? new Date().toISOString() : undefined })
      },
      () => { if (current) setLoaded({ source: service, state: { kind: 'error' } }) },
    )
    return () => { current = false }
  }, [service, attempt])

  function retry() {
    setLoaded({ source: service, state: { kind: 'loading' } })
    setAttempt((previous) => previous + 1)
  }

  const current = loaded.source === service ? loaded : undefined
  return { state: current?.state ?? { kind: 'loading' } as const, checkedAt: current?.checkedAt, retry }
}
