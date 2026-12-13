import { useEffect, useState } from 'react'
import type { ProgressResult, ProgressService } from '../services/progressService'

type ProgressState = ProgressResult | { kind: 'loading' } | { kind: 'error' }

export function useProgress(service?: ProgressService) {
  const [state, setState] = useState<ProgressState>({ kind: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!service) return
    const progressService = service
    let current = true

    async function load() {
      try {
        const result = await progressService.getCurrentProgress()
        if (current) setState(result)
      } catch {
        if (current) setState({ kind: 'error' })
      }
    }

    void load()
    return () => { current = false }
  }, [service, attempt])

  function retry() {
    setState({ kind: 'loading' })
    setAttempt((previous) => previous + 1)
  }

  return { state, retry, refresh: () => setAttempt(previous => previous + 1) }
}
