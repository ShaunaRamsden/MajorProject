import { submissionStatus } from '../../utils/assessmentSubmission'
import { AcademicChart } from '../../components/AcademicChart'
import { LoadingSkeleton } from '../../components/LoadingSkeleton'
import { useCallback, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { averageMethod } from '../../components/AcademicAssessmentOverview'
import { AssessmentDirectory } from '../../components/AssessmentDirectory'
import { PageHeading } from '../../components/PageHeading'
import { Panel } from '../../components/Panel'
import { RecordTable } from '../../components/RecordTable'
import { Status } from '../../components/Status'
import { useApprenticeRead } from '../../hooks/useApprenticeRead'
import { AcademicSaveError, type AcademicAdministration, type AssessmentDetails, type AssessmentForm, type AssessmentProvisioning, type AssessmentCreationCommand } from '../../services/academicAdministration'
import { denied } from '../../services/dataverseReads'
import { assessmentForm, validateAssessment } from '../../utils/academicAdministration'
import { formatDate, ukToday } from '../../utils/dates'
import { academicSummary } from '../../utils/progress'

const directoryPath = '/admin/academic'

function AcademicReadMessage({ kind, retry }: { kind: 'loading' | 'error' | 'denied' | 'not-found'; retry: () => void }) {
  const [title, description] = ({
    loading: ['Loading academic records', 'Retrieving assessments from Dataverse.'],
    error: ['Academic records unavailable', 'Dataverse could not return these assessments. Try again.'],
    denied: ['Access denied', 'Dataverse has not granted access to these academic records.'],
    'not-found': ['Assessment unavailable', 'This assessment or its linked apprentice could not be found.'],
  } as const)[kind]
  return (
    <div className="panel state-panel" data-state={kind}>
      <div role={kind === 'loading' ? 'status' : 'alert'}><PageHeading title={title} description={description} /></div>
      {kind === 'loading' && <LoadingSkeleton />}
      {kind === 'error' && <button className="primary-button" type="button" onClick={retry}>Try again</button>}
      {kind === 'not-found' && <Link className="text-link" to={directoryPath}>Back to academic records</Link>}
    </div>
  )
}

export function AcademicRecordsPage({ service }: { service: AcademicAdministration }) {
  const load = useCallback(() => service.list(), [service])
  const { state, retry } = useApprenticeRead(load)
  if (state.kind !== 'ready') return <AcademicReadMessage kind={state.kind} retry={retry} />
  const { records, apprentices } = state.data
  const summary = academicSummary(records)
  const apprenticeMetrics = new Map(apprentices.map(({ id }) => [id, [] as AssessmentDetails[]]))
  for (const record of records) apprenticeMetrics.get(record.apprenticeId)?.push(record)
  const overview = apprentices.map(({ id, name }) => ({
    id, name, ...academicSummary(apprenticeMetrics.get(id) ?? []),
  })).sort((first, second) => first.name.localeCompare(second.name, 'en-GB'))
  return (
    <>
      <PageHeading title="Academic records" description="Review assessments and update recorded marks and assessment details." />
      <div className="page-stack">
        <Panel title="Cohort academic overview" description={averageMethod}>
          <dl className="profile-details">
            <div><dt>Total assessments</dt><dd>{records.length}</dd></div>
            <div><dt>Marked</dt><dd>{summary.marked}</dd></div>
            <div><dt>Unmarked</dt><dd>{summary.pending}</dd></div>
            <div><dt>Cohort average</dt><dd>{summary.average === null ? 'No marked assessments' : `${summary.average}%`}</dd>
              {summary.marked > 0 && <dd className="empty-copy">Based on {summary.marked} marked {summary.marked === 1 ? 'assessment' : 'assessments'}</dd>}
            </div>
          </dl>
        </Panel>
        <Panel title="Latest cohort marks" description="Up to six dated assessment marks across the cohort, shown in marking-date order.">
          <AcademicChart records={records} />
        </Panel>
        <Panel title="Assessment directory">
          <div className="admin-actions">
            {service.provisioning ? <Link className="primary-button" to={`${directoryPath}/new`}>Add assessment</Link> : <>
              <button type="button" className="secondary-button" disabled aria-describedby="assessment-create-requirement">Add assessment</button>
              <p id="assessment-create-requirement" className="empty-copy">Adding assessments requires verified apprentice ownership and manager access for new records.</p>
            </>}
          </div>
          <AssessmentDirectory records={records} apprentices={apprentices} />
        </Panel>
        <Panel title="Academic performance by apprentice">
          <RecordTable label="Academic performance by apprentice" rows={overview} columns={[
            { title: 'Apprentice', cell: (row) => row.name },
            { title: 'Marked', cell: (row) => row.marked },
            { title: 'Unmarked', cell: (row) => row.pending },
            { title: 'Individual average', cell: (row) => row.average === null ? '—' : `${row.average}%` },
          ]} empty="No apprentices are available." />
        </Panel>
      </div>
    </>
  )
}

export function AssessmentPage({ service, edit = false }: { service: AcademicAdministration; edit?: boolean }) {
  const { id = '' } = useParams()
  const location = useLocation()
  const load = useCallback(() => service.get(id), [id, service])
  const { state, retry } = useApprenticeRead(load)
  if (state.kind !== 'ready') return <AcademicReadMessage kind={state.kind} retry={retry} />
  const record = state.data
  const update = service.provisioning?.update ?? service.update
  if (edit && update && record.active && record.revision) {
    return <AssessmentEditor key={`${record.id}:${record.revision}`} record={record} update={update} secure={Boolean(service.provisioning)} />
  }
  return (
    <div className="page-stack">
      <div className="admin-actions"><Link className="text-link" to={directoryPath}>Back to academic records</Link></div>
      <PageHeading title={record.assessment} description={record.module} />
      {location.state?.academicSaved && <p className="admin-notice" role="status">Assessment saved.</p>}
      <Panel title="Assessment details">
        <dl className="profile-details">
          <div><dt>Apprentice</dt><dd>{record.apprenticeName}</dd></div>
          <div><dt>Module</dt><dd>{record.module}</dd></div>
          <div><dt>Academic year</dt><dd>{record.academicYear ?? 'Not recorded'}</dd></div>
          <div><dt>Marking status</dt><dd><Status tone={record.mark === null ? 'neutral' : 'green'}>{record.mark === null ? 'Unmarked' : 'Marked'}</Status></dd></div>
          <div><dt>Mark</dt><dd>{record.mark === null ? 'Not recorded' : `${record.mark}%`}</dd></div>
          <div><dt>Submission deadline</dt><dd>{record.submissionDueOn ? <time dateTime={record.submissionDueOn}>{formatDate(record.submissionDueOn)}</time> : 'Not recorded'}</dd></div>
          <div><dt>Submitted on</dt><dd>{record.submittedOn ? <time dateTime={record.submittedOn}>{formatDate(record.submittedOn)}</time> : 'Not recorded'}</dd></div>
          <div><dt>Submission status</dt><dd>{submissionStatus(record, ukToday())}</dd></div>
          <div><dt>Marked on</dt><dd>{record.markedOn ? <time dateTime={record.markedOn}>{formatDate(record.markedOn)}</time> : 'Not recorded'}</dd></div>
          <div><dt>Credits</dt><dd>{record.moduleCredits ?? 'Not recorded'}</dd></div>
          <div><dt>Weighting</dt><dd>{record.assessmentWeighting == null ? 'Not recorded' : `${record.assessmentWeighting}%`}</dd></div>
          <div><dt>Attempt</dt><dd>{record.assessmentAttempt ?? 'Not recorded'}</dd></div>
          <div><dt>Dataverse record state</dt><dd>{record.active ? 'Active' : 'Inactive'}</dd></div>
        </dl>
        <div className="admin-actions">
          {update && record.active && record.revision
            ? <Link to={`${directoryPath}/${record.id}/edit`} className="primary-button">Edit assessment</Link>
            : <p className="empty-copy">{!record.active ? 'Inactive assessments cannot be edited.'
              : !update ? 'Your Dataverse access allows reading this assessment.' : 'Dataverse did not return the version needed for editing.'}</p>}
        </div>
      </Panel>
    </div>
  )
}

const inputs: readonly ({ key: keyof AssessmentForm; title: string } & React.InputHTMLAttributes<HTMLInputElement>)[] = [
  { key: 'assessment', title: 'Assessment title', maxLength: 200, required: true },
  { key: 'module', title: 'Module name', maxLength: 150, required: true },
  { key: 'academicYear', title: 'Academic year', maxLength: 7, placeholder: '2026/27' },
  { key: 'mark', title: 'Mark (%)', inputMode: 'decimal' },
  { key: 'markedOn', title: 'Marked on', type: 'date' },
  { key: 'submissionDueOn', title: 'Submission deadline', type: 'date' },
  { key: 'submittedOn', title: 'Submitted on', type: 'date' },
  { key: 'moduleCredits', title: 'Module credits', inputMode: 'numeric' },
  { key: 'assessmentWeighting', title: 'Assessment weighting (%)', inputMode: 'decimal' },
  { key: 'assessmentAttempt', title: 'Assessment attempt', inputMode: 'numeric' },
]

function AssessmentEditor({ record, update, secure }: {
  record: AssessmentDetails; update: NonNullable<AcademicAdministration['update']>; secure: boolean
}) {
  const [values, setValues] = useState(() => assessmentForm(record))
  const [errors, setErrors] = useState<Partial<AssessmentForm>>({})
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const navigate = useNavigate()
  const detailPath = `${directoryPath}/${record.id}`

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    setError('')
    const { errors: validation } = validateAssessment(values, record, secure)
    setErrors(validation)
    const firstError = Object.keys(validation)[0]
    if (firstError) {
      event.currentTarget.querySelector<HTMLInputElement>(`input[name="${firstError}"]`)?.focus()
      return
    }
    setSaving(true)
    try {
      await update(record, values)
      navigate(detailPath, { replace: true, state: { academicSaved: true } })
    } catch (failure) {
      setError(failure instanceof AcademicSaveError ? failure.message : denied(failure) ? 'Dataverse denied permission to edit this assessment.'
        : 'The update could not be confirmed. Reopen the assessment to check its latest values.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="page-stack">
      <PageHeading title="Edit assessment" description={`Assessment for ${record.apprenticeName}. The apprentice and record owner are fixed.`} />
      <Panel title="Assessment fields">
        <p>When entering a mark, enter its marking date. Credits and weighting are recorded separately from the displayed average.</p>
        <form onSubmit={(event) => void save(event)} noValidate aria-busy={saving}>
          <fieldset className="admin-fields" disabled={saving}>
            <legend className="sr-only">Assessment fields</legend>
            <AssessmentFields values={values} errors={errors} secure={secure} onChange={setValues} />
          </fieldset>
          {error && <p className="field-error" role="alert">{error}</p>}
          <div className="admin-actions">
            <button type="submit" className="primary-button" disabled={saving}>{saving ? 'Saving assessment…' : 'Save assessment'}</button>
            <Link to={detailPath} className="secondary-button">Cancel</Link>
          </div>
        </form>
      </Panel>
    </div>
  )
}

function AssessmentFields({ values, errors, secure, onChange }: {
  values: AssessmentForm; errors: Partial<AssessmentForm>; secure: boolean; onChange: (values: AssessmentForm) => void
}) {
  const visible = secure ? inputs : inputs.filter(({ key }) => key !== 'submissionDueOn' && key !== 'submittedOn')
  return (
    <>
      {visible.map(({ key, title, ...props }) => (
              <div className="admin-field" key={key}>
                <label htmlFor={`academic-${key}`}>{title}{props.required ? ' (required)' : ''}</label>
                <input {...props} id={`academic-${key}`} name={key} value={values[key]}
                  aria-invalid={Boolean(errors[key])} aria-describedby={errors[key] ? `academic-error-${key}` : undefined}
                  onChange={(event) => onChange({ ...values, [key]: event.target.value })} />
                {errors[key] && <span className="field-error" id={`academic-error-${key}`} role="alert">{errors[key]}</span>}
              </div>
            ))}
    </>
  )
}

const emptyAssessment = { id: '', apprenticeId: '', module: '', assessment: '', mark: null, markedOn: null }

export function AddAssessmentPage({ provisioning }: { provisioning: AssessmentProvisioning }) {
  const load = useCallback(() => provisioning.candidates(), [provisioning])
  const { state, retry } = useApprenticeRead(load)
  const [apprenticeId, setApprenticeId] = useState('')
  const [values, setValues] = useState(() => assessmentForm(emptyAssessment))
  const [errors, setErrors] = useState<Partial<AssessmentForm>>({})
  const [message, setMessage] = useState('')
  const [pending, setPending] = useState<AssessmentCreationCommand>()
  const [saving, setSaving] = useState(false)
  const navigate = useNavigate()

  if (state.kind !== 'ready') return <AcademicReadMessage kind={state.kind} retry={retry} />
  const candidates = state.data

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    const apprentice = candidates.find(({ id }) => id === apprenticeId)
    const { errors: validation } = validateAssessment(values, emptyAssessment, true)
    setErrors(validation)
    if (!apprentice || Object.keys(validation).length) {
      setMessage(!apprentice ? 'Select an apprentice with a verified assignment.' : 'Review the highlighted fields.')
      return
    }
    const command = pending ?? { requestId: crypto.randomUUID(), apprenticeId, expectedRevision: apprentice.revision, values }
    setSaving(true)
    setPending(command)
    setMessage('')
    try {
      const result = await provisioning.create(command)
      if (result.kind === 'verified' && result.requestId === command.requestId &&
          result.apprenticeId === command.apprenticeId && result.assessmentId) {
        navigate(`${directoryPath}/${encodeURIComponent(result.assessmentId)}`, { replace: true, state: { academicSaved: true } })
      } else if (result.kind === 'denied' || result.kind === 'conflict' || result.kind === 'rolled-back') {
        setPending(undefined)
        setMessage({
          denied: 'You do not have permission to create this assessment.',
          conflict: 'The assignment changed or the request conflicts with an existing assessment. Review the assignment and try again.',
          'rolled-back': 'The assessment could not be provisioned. The operation was rolled back.',
        }[result.kind])
        if (result.kind === 'conflict') retry()
      } else setMessage('The result could not be verified. Retry the same request to check whether it was saved.')
    } catch {
      setMessage('The result could not be verified. Retry the same request to check whether it was saved.')
    } finally {
      setSaving(false)
    }
  }

  return <div className="page-stack">
    <PageHeading title="Add assessment" description="Create an assessment for an apprentice with a verified manager assignment." />
    <Panel title="Assessment fields">
      {candidates.length ? <form onSubmit={(event) => void save(event)} noValidate aria-busy={saving}>
        <fieldset className="admin-fields" disabled={saving || Boolean(pending)}>
          <legend className="sr-only">Assessment fields</legend>
          <label>Apprentice
            <select required value={apprenticeId} onChange={(event) => setApprenticeId(event.target.value)}>
              <option value="">Select an apprentice</option>
              {candidates.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          <AssessmentFields values={values} errors={errors} secure onChange={setValues} />
        </fieldset>
        {message && <p className="field-error" role="alert">{message}</p>}
        <div className="admin-actions">
          <button className="primary-button" disabled={saving} type="submit">{pending ? 'Retry same request' : 'Save assessment'}</button>
          <Link className="secondary-button" to={directoryPath}>Back to academic records</Link>
        </div>
      </form> : <p className="empty-copy">No apprentices have a verified manager assignment.</p>}
    </Panel>
  </div>
}
