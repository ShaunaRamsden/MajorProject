import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { PageHeading } from '../components/PageHeading'
import { Panel } from '../components/Panel'
import type { ApprenticeProgress } from '../models/progress'
import { contributionFields, contributionTargets, submissionTypes, validContribution } from '../services/selfService'
import type { ReviewDecision, SelfService, SelfServiceCommand, Submission, SubmissionType } from '../services/selfService'
import { formatDate } from '../utils/dates'
import { submissionStatus } from '../utils/assessmentSubmission'

const typeNames = Object.keys(submissionTypes) as SubmissionType[]
const messages = {
  denied: 'You do not have permission for this action.',
  conflict: 'This record changed or already has an open submission. Refresh and try again.',
  'rolled-back': 'The operation was rolled back. Try again.',
  invalid: 'Check the entered details and try again.',
}

function useAction(service: SelfService, refresh: () => void) {
  const [message, setMessage] = useState('')
  const [pending, setPending] = useState<SelfServiceCommand>()
  const [busy, setBusy] = useState(false)
  async function send(command: SelfServiceCommand) {
    setBusy(true)
    setMessage('')
    try {
      const result = await service.send(command)
      if (result.kind === 'verified' && result.requestId !== command.requestId) throw new Error('Receipt mismatch.')
      setPending(undefined)
      setMessage(result.kind === 'verified' ? 'Changes saved.' : messages[result.kind])
      if (result.kind === 'verified' || result.kind === 'conflict') refresh()
      return result.kind === 'verified'
    } catch {
      setPending(command)
      setMessage('The result could not be verified. Retry the same request.')
      return false
    } finally {
      setBusy(false)
    }
  }
  return { send, busy, pending, message }
}

function SubmissionDetails({ item }: { item: Submission }) {
  const fields: Record<string, string> = contributionFields[item.type]
  return <>
    <p>{submissionTypes[item.type]} · {item.status}</p>
    {item.submittedAt && <p>Submitted {formatDate(item.submittedAt.slice(0, 10))}</p>}
    <dl>{Object.entries(item.values).filter(([, value]) => value).map(([key, value]) =>
      <div key={key}><dt>{fields[key]}</dt><dd>{key === 'reportedOn' ? formatDate(value) : value}</dd></div>)}</dl>
    {item.feedback && <p>Reviewer feedback: {item.feedback}</p>}
    {item.decisions.length > 1 && <details><summary>Earlier decisions</summary>
      <ol>{item.decisions.slice(0, -1).map((decision, index) => <li key={index}>
        {decision.decision} · {formatDate(decision.reviewedAt.slice(0, 10))}{decision.feedback && ` · ${decision.feedback}`}
      </li>)}</ol>
    </details>}
    {item.attempts.length > 1 && <details><summary>Earlier submissions</summary>
      <ol>{item.attempts.slice(0, -1).map((attempt, index) => <li key={index}>
        <p>{formatDate(attempt.submittedAt.slice(0, 10))}</p>
        <dl>{Object.entries(attempt.values).filter(([, value]) => value).map(([key, value]) =>
          <div key={key}><dt>{fields[key]}</dt><dd>{key === 'reportedOn' ? formatDate(value) : value}</dd></div>)}</dl>
      </li>)}</ol>
    </details>}
  </>
}

type Own = NonNullable<Awaited<ReturnType<SelfService['own']>>>

export function SelfServicePage({ progress, today, service, refreshProgress }: {
  progress: ApprenticeProgress; today: string; service?: SelfService; refreshProgress: () => void
}) {
  const [search] = useSearchParams()
  const requested = search.get('type')
  const initialType = typeNames.find(type => type === requested) ?? 'academic'
  const [own, setOwn] = useState<Own>()
  const [error, setError] = useState(false)
  const [generation, setGeneration] = useState(0)
  useEffect(() => {
    if (!service) return
    let current = true
    void service.own().then(value => { if (current) { setOwn(value); setError(!value) } },
      () => { if (current) setError(true) })
    return () => { current = false }
  }, [service, generation])
  const refresh = () => setGeneration(value => value + 1)

  return <div className="page-stack">
    <PageHeading title="My profile and submissions" description="View your profile and track contributions to your development records." />
    <Panel title="Personal profile">
      <dl className="profile-details">
        <div><dt>Full name</dt><dd>{progress.apprentice.fullName}</dd></div>
        <div><dt>Preferred name</dt><dd>{own?.preferredName ?? progress.apprentice.preferredName}</dd></div>
        <div><dt>Programme</dt><dd>{progress.apprentice.programme}</dd></div>
        <div><dt>Level</dt><dd>{progress.apprentice.level}</dd></div>
      </dl>
      {service && own && <PreferredName service={service} own={own} refresh={() => { refresh(); refreshProgress() }} />}
    </Panel>
    {!service && <Panel title="Self-service availability">
      <p>Online submissions and profile changes are awaiting Dataverse verification.</p>
    </Panel>}
    {service && !own && !error && <p role="status">Loading your submissions…</p>}
    {service && error && <Panel title="Submissions unavailable"><p role="alert">Your submissions could not be loaded.</p>
      <button type="button" className="secondary-button" onClick={() => { setError(false); refresh() }}>Try again</button></Panel>}
    {service && own && <Contributions key={initialType} {...{ progress, today, service, own, refresh, initialType }} />}
  </div>
}

function PreferredName({ service, own, refresh }: { service: SelfService; own: Own; refresh: () => void }) {
  const action = useAction(service, refresh)
  return <form className="page-stack" onSubmit={event => {
    event.preventDefault()
    const name = String(new FormData(event.currentTarget).get('preferredName')).trim()
    void action.send(action.pending ?? { requestId: crypto.randomUUID(), operation: 'profile', preferredName: name, revision: own.revision })
  }}>
    <fieldset className="admin-fields" disabled={action.busy || Boolean(action.pending)}>
      <legend className="sr-only">Edit preferred name</legend>
      <label htmlFor="preferred-name">Preferred name
        <input id="preferred-name" name="preferredName" key={own.revision} required maxLength={80} defaultValue={own.preferredName} />
      </label>
    </fieldset>
    <div className="admin-actions"><button className="secondary-button" disabled={action.busy}>
      {action.pending ? 'Retry same request' : 'Update preferred name'}
    </button></div>
    <p role="status">{action.message}</p>
  </form>
}

function Contributions({ progress, today, service, own, refresh, initialType }: {
  progress: ApprenticeProgress; today: string; service: SelfService; own: Own; refresh: () => void; initialType: SubmissionType
}) {
  const [type, setType] = useState<SubmissionType>(initialType)
  const [targetId, setTargetId] = useState('')
  const [amendment, setAmendment] = useState<Submission>()
  const [values, setValues] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const form = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (amendment) form.current?.querySelector<HTMLElement>('input:not(:disabled), textarea:not(:disabled)')?.focus()
  }, [amendment])
  const action = useAction(service, refresh)
  const targets = contributionTargets(progress, type)
  const assessment = type === 'academic' ? progress.academicRecords.find(row => row.id === targetId) : undefined

  function reset(nextType: SubmissionType) {
    setType(nextType)
    setTargetId('')
    setValues({})
    setAmendment(undefined)
    setError('')
  }

  async function save(submit: boolean) {
    if (action.pending) { if (await action.send(action.pending)) reset(type); return }
    const clean = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value.trim()]))
    if (!targetId || !validContribution(type, clean, today, submit)) {
      setError(targetId ? 'Enter the required information. Dates must be on or before today.' : 'Select a record.')
      return
    }
    setError('')
    if (await action.send({ operation: 'contribute', requestId: crypto.randomUUID(), type, targetId, values: clean, submit,
      ...(amendment ? { amendment: { id: amendment.id, revision: amendment.revision } } : {}) })) reset(type)
  }

  return <>
    <Panel title={amendment ? 'Edit contribution' : 'Prepare a contribution'}>
      <form ref={form} className="page-stack" aria-describedby={error ? 'contribution-error' : undefined}
        onSubmit={event => { event.preventDefault(); void save(true) }}>
        <fieldset className="admin-fields" disabled={action.busy || Boolean(action.pending)}>
          <legend className="sr-only">Submission details</legend>
          <label htmlFor="contribution-type">Submission type
            <select id="contribution-type" value={type} disabled={Boolean(amendment)} onChange={event => reset(event.target.value as SubmissionType)}>
              {typeNames.map(key => <option key={key} value={key}>{submissionTypes[key]}</option>)}
            </select>
          </label>
          <label htmlFor="contribution-record">Record
            <select id="contribution-record" value={targetId} disabled={Boolean(amendment)}
              onChange={event => setTargetId(event.target.value)}>
              <option value="">{targets.length ? 'Select a record' : 'No eligible records'}</option>
              {targets.map(target => <option value={target.id} key={target.id}>{target.name}</option>)}
            </select>
          </label>
          {assessment && <p>Official record: {submissionStatus(assessment, today)}{assessment.submissionDueOn &&
            ` · Due ${formatDate(assessment.submissionDueOn)}`}</p>}
          {Object.entries(contributionFields[type]).map(([key, label]) => <label key={key} htmlFor={`contribution-${key}`}>
            {label}
            {key === 'reportedOn' ? <input id={`contribution-${key}`} type="date" max={today} value={values[key] ?? ''}
              onChange={event => setValues(previous => ({ ...previous, [key]: event.target.value }))} /> :
              <textarea id={`contribution-${key}`} maxLength={2000} rows={3} value={values[key] ?? ''}
                onChange={event => setValues(previous => ({ ...previous, [key]: event.target.value }))} />}
          </label>)}
        </fieldset>
        {error && <p className="field-error" role="alert" id="contribution-error">{error}</p>}
        <div className="admin-actions">
          <button className="primary-button" disabled={action.busy}>{action.pending ? 'Retry same request' : 'Submit for review'}</button>
          {!action.pending && <button type="button" className="secondary-button" disabled={action.busy} onClick={() => void save(false)}>Save draft</button>}
          {amendment && !action.pending && <button type="button" className="secondary-button" disabled={action.busy} onClick={() => reset(type)}>Cancel editing</button>}
        </div>
        <p role="status">{action.message}</p>
      </form>
    </Panel>
    <Panel title="My submissions">
      {!own.submissions.length && <p>No submissions yet.</p>}
      {own.submissions.map(item => <section key={item.id} className="self-service-item">
        <h3>{item.targetName}</h3><SubmissionDetails item={item} />
        {['Draft', 'Returned for amendment'].includes(item.status) && <button type="button" className="secondary-button"
          disabled={action.busy || Boolean(action.pending)} onClick={() => {
            setType(item.type); setTargetId(item.targetId); setValues({ ...item.values }); setAmendment(item); setError('')
          }}>Edit contribution<span className="sr-only"> for {item.targetName}</span></button>}
      </section>)}
    </Panel>
  </>
}

export function ReviewQueue({ service, manager }: { service: SelfService; manager?: boolean }) {
  const [rows, setRows] = useState<Submission[]>()
  const [error, setError] = useState(false)
  const [generation, setGeneration] = useState(0)
  const refresh = () => setGeneration(value => value + 1)
  useEffect(() => {
    let current = true
    void service.queue().then(value => { if (current) { setRows(value); setError(false) } },
      () => { if (current) { setRows(undefined); setError(true) } })
    return () => { current = false }
  }, [service, generation])
  return <div className="page-stack">
    <PageHeading title={manager ? 'Manager submission queue' : 'Administrator submission queue'}
      description="Review contributions from fictional apprentice accounts." />
    <Panel title="Pending submissions">
      {error ? <><p role="alert">The queue could not be loaded.</p><button className="secondary-button" onClick={refresh}>Try again</button></>
        : !rows ? <p role="status">Loading submissions…</p> : !rows.length ? <p role="status">No submissions are awaiting review.</p>
          : rows.map(item => <QueueItem key={item.id} {...{ item, service, refresh }} />)}
    </Panel>
    <Link to="/self-service">Back to my submissions</Link>
  </div>
}

function QueueItem({ item, service, refresh }: { item: Submission; service: SelfService; refresh: () => void }) {
  const action = useAction(service, refresh)
  const [decision, setDecision] = useState<ReviewDecision>('Approved')
  const [feedback, setFeedback] = useState('')
  const feedbackRequired = decision === 'Returned for amendment' || decision === 'Rejected'
  return <section className="self-service-item">
    <h3>{item.targetName} · {item.apprenticeName}</h3>
    <SubmissionDetails item={item} />
    <form className="page-stack" onSubmit={event => {
      event.preventDefault()
      void action.send(action.pending ?? { operation: 'review', requestId: crypto.randomUUID(), id: item.id,
        revision: item.revision, assignmentRevision: item.assignmentRevision, decision, feedback })
    }}>
      <fieldset className="admin-fields" disabled={action.busy || Boolean(action.pending)}>
        <legend className="sr-only">Review decision</legend>
        <label htmlFor={`decision-${item.id}`}>Decision
          <select id={`decision-${item.id}`} value={decision} onChange={event => setDecision(event.target.value as ReviewDecision)}>
            {item.status === 'Submitted' && <option value="Under review">Start review</option>}
            <option value="Approved">Approve</option>
            <option value="Returned for amendment">Return for amendment</option>
            <option value="Rejected">Reject</option>
          </select>
        </label>
        <label htmlFor={`feedback-${item.id}`}>Feedback {feedbackRequired ? '(required)' : '(optional)'}
          <textarea id={`feedback-${item.id}`} value={feedback} required={feedbackRequired} maxLength={2000} rows={3}
            onChange={event => setFeedback(event.target.value)} />
        </label>
      </fieldset>
      <div className="admin-actions"><button className="primary-button" disabled={action.busy}>
        {action.pending ? 'Retry same request' : 'Save decision'}
      </button></div>
      <p role="status">{action.message}</p>
    </form>
  </section>
}
