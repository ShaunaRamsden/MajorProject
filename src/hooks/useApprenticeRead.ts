import { useEffect, useState } from 'react'
import { ApprenticeAdministrationError } from '../services/apprenticeAdministration'
import { denied } from '../services/dataverseReads'

export type ApprenticeReadState<T> = { kind: 'ready'; data: T } | { kind: 'loading' | 'error' | 'denied' | 'not-found' }

export function useApprenticeRead<T>(load: () => Promise<T>) {
  const [attempt, setAttempt] = useState(0)
  const [snapshot, setSnapshot] = useState<{ load: typeof load; attempt: number; state: ApprenticeReadState<T> }>()
  useEffect(() => {
    let current = true
    void load().then((data) => {
      if (current) setSnapshot({ load, attempt, state: { kind: 'ready', data } })
    }, (error: unknown) => {
      if (!current) return
      const kind = denied(error) || (error instanceof ApprenticeAdministrationError && error.kind === 'denied')
        ? 'denied' : error instanceof ApprenticeAdministrationError && error.kind === 'not-found' ||
          (typeof error === 'object' && error !== null && 'status' in error && error.status === 404) ? 'not-found' : 'error'
      setSnapshot({ load, attempt, state: { kind } })
    })
    return () => { current = false }
  }, [load, attempt])

  const state: ApprenticeReadState<T> = snapshot?.load === load && snapshot.attempt === attempt
    ? snapshot.state : { kind: 'loading' }
  return { state, retry: () => setAttempt((previous) => previous + 1) }
}
