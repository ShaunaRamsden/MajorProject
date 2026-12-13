import { useEffect, useState } from 'react'
import type { ProgressResult, ProgressService } from '../services/progressService'

type ProgressState = ProgressResult | { kind: 'loading' } | { kind: 'error' }

export function useProgress(service?: ProgressService) {
  const [loaded, setLoaded] = useState<{ source?: ProgressService; state: ProgressState }>({ source: service, state: { kind: 'loading' } })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!service) return
    const progressService = service
    let current = true

    async function load() {
      try {
        const result = await progressService.getCurrentProgress()
        if (current) setLoaded({ source: progressService, state: result })
      } catch {
        if (current) setLoaded({ source: progressService, state: { kind: 'error' } })
      }
    }

    void load()
    return () => { current = false }
  }, [service, attempt])

  function retry() {
    setLoaded({ source: service, state: { kind: 'loading' } })
    setAttempt((previous) => previous + 1)
  }

  const state: ProgressState = loaded.source === service ? loaded.state : { kind: 'loading' }
  return { state, retry, refresh: () => setAttempt(previous => previous + 1) }
}
