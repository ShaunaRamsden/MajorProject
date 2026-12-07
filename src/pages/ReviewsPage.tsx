import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { LoadingSkeleton } from '../components/LoadingSkeleton'
import { PageHeading } from '../components/PageHeading'
import { Panel } from '../components/Panel'
import { ReviewsWorkspace, type ReviewEditorAction } from '../components/ReviewsWorkspace'
import { useApprenticeRead } from '../hooks/useApprenticeRead'
import type { ReviewAdministration, ReviewCommand, ReviewCompletion, ReviewDetails, ReviewProvisioning, ReviewSchedule } from '../services/reviewAdministration'
import { ukToday } from '../utils/dates'
import { reviewOutcomes, validateReviewCompletion, validateReviewSchedule, validReviewDate } from '../utils/reviews'

type Draft = { kind: 'schedule' } | { kind: ReviewEditorAction; row: ReviewDetails }
const titles = { schedule: 'Schedule review', reschedule: 'Reschedule review', edit: 'Edit review', complete: 'Complete review' } as const

export function ReviewsPage({ service, manager = false }: { service: ReviewAdministration; manager?: boolean }) {
  const { id } = useParams()
  const load = useCallback(() => service.list(id), [service, id])
  const { state, retry } = useApprenticeRead(load)
  const [draft, setDraft] = useState<Draft>()
  const [saved, setSaved] = useState(false)
  const today = ukToday()
  function open(value: Draft) {
    setSaved(false)
    setDraft(value)
  }

  return <>
    {manager && id && <div className="admin-actions"><Link className="text-link" to="/manager/reviews">Back to apprentice reviews</Link></div>}
    <PageHeading title={id && state.kind === 'ready' ? `${state.data.apprentices[0]?.name ?? 'Apprentice'} · Progress reviews` : 'Progress reviews'}
      description="Review the schedule, recorded outcomes and proposed follow-ups." />
    {saved && <p className="admin-notice" role="status">Review saved.</p>}
    {state.kind === 'loading' && <div className="panel" role="status">Loading progress reviews<LoadingSkeleton /></div>}
    {state.kind === 'error' && <Panel title="Reviews unavailable"><p role="alert">Dataverse could not return the reviews.</p>
      <button type="button" className="secondary-button" onClick={retry}>Try again</button></Panel>}
    {(state.kind === 'denied' || state.kind === 'not-found') && <p role="alert">Reviews are unavailable to this account.</p>}
    {state.kind === 'ready' && (draft && service.provisioning
      ? <ReviewEditor draft={draft} scopeId={id} today={today} manager={manager} provisioning={service.provisioning} onFinish={confirmed => {
        setSaved(confirmed)
        setDraft(undefined)
        retry()
      }} />
      : <>
        <div className="admin-actions">
          <button type="button" className="primary-button" disabled={!service.provisioning} onClick={() => open({ kind: 'schedule' })}>Schedule review</button>
          {!service.provisioning && <p className="empty-copy">Review changes require the verified provisioning service.</p>}
        </div>
        <ReviewsWorkspace {...state.data} today={today} administrator={!manager} manager={manager && !id} readProgress={service.readProgress}
          onEdit={service.provisioning ? (row, kind) => open({ kind, row }) : undefined} />
      </>)}
  </>
}

function ReviewEditor({ draft, scopeId, manager, today, provisioning, onFinish }: {
  draft: Draft; scopeId?: string; manager: boolean; today: string; provisioning: ReviewProvisioning
  onFinish(confirmed: boolean): void
}) {
  const row = 'row' in draft ? draft.row : undefined
  const load = useCallback(() => provisioning.candidates(), [provisioning])
  const { state, retry } = useApprenticeRead(load)
  const [apprenticeId, setApprenticeId] = useState(row?.apprenticeId ?? scopeId ?? '')
  const [schedule, setSchedule] = useState<ReviewSchedule>({
    title: row?.title ?? '', reviewer: row?.reviewer ?? '', scheduledOn: row?.scheduledOn ?? '',
  })
  const [completion, setCompletion] = useState<ReviewCompletion>({ completedOn: today, outcome: row?.outcome ?? '', nextReviewOn: row?.nextReviewOn ?? '' })
  const [errors, setErrors] = useState<Partial<Record<keyof ReviewSchedule | keyof ReviewCompletion | 'apprentice', string>>>({})
  const [message, setMessage] = useState('')
  const [pending, setPending] = useState<ReviewCommand>()
  const [saving, setSaving] = useState(false)
  const [reload, setReload] = useState(false)
  const running = useRef(false)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [])
  const candidates = state.kind === 'ready' ? state.data.filter(item => !scopeId || item.id === scopeId) : []
  const candidate = candidates.find(item => item.id === apprenticeId)

  function command(): ReviewCommand | undefined {
    const errors = draft.kind === 'complete' ? validateReviewCompletion(completion, today)
      : draft.kind === 'reschedule' ? (validReviewDate(schedule.scheduledOn) ? {} : { scheduledOn: 'Enter a valid scheduled date.' })
      : validateReviewSchedule(schedule, manager)
    setErrors(candidate ? errors : { ...errors, apprentice: 'Select an apprentice whose assignment is verified.' })
    if (!candidate || Object.keys(errors).length) return
    const shared = { requestId: crypto.randomUUID(), expectedAssignment: candidate.revision }
    const values = { ...schedule, title: schedule.title.trim(), reviewer: manager ? '' : schedule.reviewer.trim() }
    if (draft.kind === 'schedule') return { ...shared, kind: 'schedule', apprenticeId, values }
    if (!draft.row.revision) return
    const update = { ...shared, id: draft.row.id, rowVersion: draft.row.revision }
    if (draft.kind === 'reschedule') return { ...update, kind: 'reschedule', scheduledOn: schedule.scheduledOn }
    return draft.kind === 'complete' ? { ...update, kind: 'complete', values: completion } : { ...update, kind: 'edit', values }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (running.current || reload) return
    const request = pending ?? command()
    if (!request) return
    running.current = true
    setPending(request)
    setSaving(true)
    setMessage('')
    try {
      const result = await provisioning.save(request)
      if (result.kind === 'verified' && result.requestId === request.requestId && result.id &&
          (!('id' in request) || request.id === result.id)) onFinish(true)
      else if (result.kind === 'denied' || result.kind === 'conflict' || result.kind === 'rolled-back') {
        setPending(undefined)
        setReload(result.kind !== 'rolled-back')
        setMessage({
          denied: 'You do not have permission to save this review.',
          conflict: 'The review or assignment changed. Return to the directory to reload it.',
          'rolled-back': 'The operation was rolled back. You can try again.',
        }[result.kind])
      } else setMessage('The save could not be verified. Retry the same request.')
    } catch {
      setMessage('The save could not be verified. Retry the same request.')
    } finally {
      running.current = false
      setSaving(false)
    }
  }

  return <Panel title={titles[draft.kind]} headingRef={heading}>
    {row && <p>{row.title}</p>}
    {state.kind === 'loading' && <p role="status">Checking review eligibility…</p>}
    {state.kind !== 'loading' && state.kind !== 'ready' && <><p role="alert">Review eligibility is unavailable.</p>
      <button type="button" className="secondary-button" onClick={retry}>Try again</button></>}
    {state.kind === 'ready' && ((!row && !candidates.length) || (row && !candidate)) && <p role="status">No verified assignment is available for this review.</p>}
    {state.kind === 'ready' && (row ? candidate : candidates.length > 0) && <form noValidate aria-busy={saving} onSubmit={event => void save(event)}>
      <fieldset className="admin-fields" disabled={saving || Boolean(pending) || reload}>
        <legend className="sr-only">Review fields</legend>
        {!row && <Field label="Apprentice" id="review-apprentice" error={errors.apprentice}>
          <select id="review-apprentice" required value={apprenticeId} onChange={e => setApprenticeId(e.target.value)} {...invalid('review-apprentice', errors.apprentice)}>
            <option value="">Select an apprentice</option>{candidates.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </Field>}
        {(draft.kind === 'schedule' || draft.kind === 'edit') && <>
          <Field label="Review title" id="review-title" error={errors.title}>
            <input id="review-title" required maxLength={200} value={schedule.title} onChange={e => setSchedule(previous => ({ ...previous, title: e.target.value }))} {...invalid('review-title', errors.title)} />
          </Field>
          {!manager && <Field label="Reviewer display name" id="review-reviewer" error={errors.reviewer}>
            <input id="review-reviewer" required maxLength={150} value={schedule.reviewer} onChange={e => setSchedule(previous => ({ ...previous, reviewer: e.target.value }))} {...invalid('review-reviewer', errors.reviewer)} />
          </Field>}
        </>}
        {draft.kind === 'complete' ? <>
          <Field label="Completed on" id="review-completed" error={errors.completedOn}>
            <input id="review-completed" type="date" required value={completion.completedOn} max={today}
              onChange={e => setCompletion(previous => ({ ...previous, completedOn: e.target.value }))} {...invalid('review-completed', errors.completedOn)} />
          </Field>
          <Field label="Review outcome" id="review-outcome" error={errors.outcome}>
            <select id="review-outcome" value={completion.outcome} onChange={e => setCompletion(previous => ({ ...previous, outcome: e.target.value as ReviewCompletion['outcome'] }))} {...invalid('review-outcome', errors.outcome)}>
              <option value="">Unrecorded</option>{Object.entries(reviewOutcomes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
          <Field label="Proposed next review date" id="review-next" error={errors.nextReviewOn}>
            <input id="review-next" type="date" value={completion.nextReviewOn}
              onChange={e => setCompletion(previous => ({ ...previous, nextReviewOn: e.target.value }))} {...invalid('review-next', errors.nextReviewOn)} />
          </Field>
        </> : <Field label="Scheduled date" id="review-scheduled" error={errors.scheduledOn}>
          <input id="review-scheduled" type="date" required value={schedule.scheduledOn}
            onChange={e => setSchedule(previous => ({ ...previous, scheduledOn: e.target.value }))} {...invalid('review-scheduled', errors.scheduledOn)} />
        </Field>}
      </fieldset>
      {message && <p className="field-error" role="alert">{message}</p>}
      {!reload && <div className="admin-actions"><button type="submit" className="primary-button" disabled={saving}>{pending ? 'Retry same request' : 'Save review'}</button></div>}
    </form>}
    <button type="button" className="secondary-button" disabled={saving} onClick={() => onFinish(false)}>{reload || pending ? 'Return to reviews' : 'Cancel'}</button>
  </Panel>
}

function invalid(id: string, error?: string) {
  return { 'aria-labelledby': `${id}-label`, 'aria-invalid': Boolean(error), 'aria-describedby': error ? `${id}-error` : undefined }
}

function Field({ label, id, error, children }: { label: string; id: string; error?: string; children: React.ReactNode }) {
  return <label htmlFor={id}><span id={`${id}-label`}>{label}</span>{children}
    {error && <span className="field-error" role="alert" id={`${id}-error`}>{error}</span>}
  </label>
}
