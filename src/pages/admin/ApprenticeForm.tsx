import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { PageHeading } from '../../components/PageHeading'
import { Panel } from '../../components/Panel'
import { useApprenticeRead } from '../../hooks/useApprenticeRead'
import {
  apprenticeshipStatuses, type ApprenticeProfile, type OrganisationalAccount,
} from '../../models/apprenticeAdministration'
import { apprenticeErrorMessage, type ApprenticeAdministration } from '../../services/apprenticeAdministration'
import { apprenticeFormDefaults, apprenticeTextLimits, profileToForm, validateApprentice } from '../../utils/apprenticeAdministration'
import { ApprenticeReadMessage } from './ApprenticeReadMessage'

const directory = '/admin/apprentices'
const fields = [
  { name: 'fullName', title: 'Full name', required: true },
  { name: 'preferredName', title: 'Preferred name', required: true },
  { name: 'reference', title: 'Apprentice reference', required: true },
  { name: 'programme', title: 'Programme', required: true },
  { name: 'pathway', title: 'Pathway (optional)', required: false },
  { name: 'level', title: 'Apprenticeship level', type: 'number', required: true },
  { name: 'startDate', title: 'Start date', type: 'date', required: true },
  { name: 'expectedCompletionDate', title: 'Expected completion date', type: 'date', required: true },
] as const

function AccountLookup({ service, selected, onSelect, disabled }: {
  service: ApprenticeAdministration
  selected?: OrganisationalAccount
  onSelect: (account?: OrganisationalAccount) => void
  disabled: boolean
}) {
  const [email, setEmail] = useState('')
  const [candidate, setCandidate] = useState<OrganisationalAccount>()
  const [status, setStatus] = useState<'idle' | 'looking' | 'found'>('idle')
  const [error, setError] = useState('')
  const request = useRef(0)
  useEffect(() => () => { request.current++ }, [])

  async function lookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const current = ++request.current
    onSelect(undefined)
    setCandidate(undefined)
    setError('')
    setStatus('looking')
    try {
      const result = await service.findAccount(email)
      if (current === request.current) {
        setCandidate(result)
        setStatus('found')
      }
    } catch (error) {
      if (current === request.current) {
        setError(apprenticeErrorMessage(error, 'Dataverse could not check that account. Try again.'))
        setStatus('idle')
      }
    }
  }

  return (
    <Panel title="Microsoft organisational account" description="Find one existing Dataverse user by their exact work email address.">
      <form className="filter-bar" onSubmit={lookup}>
        <label>Work email<input type="email" required autoComplete="off" value={email} disabled={disabled}
          onChange={(event) => {
            request.current++
            onSelect(undefined)
            setCandidate(undefined)
            setError('')
            setStatus('idle')
            setEmail(event.target.value)
          }} /></label>
        <button className="secondary-button" type="submit" disabled={disabled || status === 'looking'}>
          {status === 'looking' ? 'Finding account…' : 'Find account'}
        </button>
      </form>
      {error && <p className="field-error" role="alert">{error}</p>}
      {candidate && <div className="admin-actions">
        {selected ? <p role="status">Selected {selected.name} ({selected.email})</p>
          : <button className="secondary-button" type="button" disabled={disabled} onClick={() => onSelect(candidate)}>
              Select {candidate.name} ({candidate.email})
            </button>}
      </div>}
    </Panel>
  )
}

function ApprenticeEditor({ service, original }: { service: ApprenticeAdministration; original?: ApprenticeProfile }) {
  const [values, setValues] = useState(() => original ? profileToForm(original) : apprenticeFormDefaults)
  const [account, setAccount] = useState<OrganisationalAccount>()
  const [errors, setErrors] = useState<ReturnType<typeof validateApprentice>>({})
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)
  const submitInProgress = useRef(false)
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])
  const alert = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const cancelTo = original ? `${directory}/${original.id}` : directory

  function report(message: string) {
    setNotice(message)
    alert.current?.focus()
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitInProgress.current) return
    const problems = validateApprentice(values, !original, original?.status === 'Planned')
    setErrors(problems)
    if (Object.values(problems).some(Boolean)) {
      report('Review the fields marked below.')
      return
    }
    if (!original && !account) {
      report('Find and select the organisational account first.')
      return
    }
    setNotice('')
    setSaving(true)
    submitInProgress.current = true
    try {
      if (original) {
        await service.update(original, values)
        if (mounted.current) navigate(cancelTo, { state: { apprenticeSaved: 'updated' }, replace: true })
      } else if (account) {
        const id = await service.create(values, account)
        if (mounted.current) navigate(`${directory}/${id}`, { state: { apprenticeSaved: 'created' }, replace: true })
      }
    } catch (error) {
      if (mounted.current) report(apprenticeErrorMessage(error, original
        ? 'Dataverse could not confirm the update. Reload the profile before trying again.'
        : 'Dataverse could not confirm the save. Check the apprentice directory before trying again.'))
    } finally {
      submitInProgress.current = false
      if (mounted.current) setSaving(false)
    }
  }

  return (
    <div className="page-stack">
      <PageHeading title={original ? 'Edit apprentice' : 'Add apprentice'}
        description={original ? original.fullName : 'Link an existing organisational account and complete the apprentice profile.'} />
      {!original && <AccountLookup service={service} selected={account} onSelect={setAccount} disabled={saving} />}
      <Panel title="Apprentice details">
        <form onSubmit={save} noValidate className="admin-form">
          <div ref={alert} tabIndex={-1}>{notice && <p className="field-error" role="alert">{notice}</p>}</div>
          <fieldset className="admin-fields" disabled={saving} aria-busy={saving}>
            <legend className="sr-only">Apprentice profile fields</legend>
            {fields.map((field) => {
              const { name, title, required } = field
              const fieldId = `apprentice-${name}`
              const helpId = `${fieldId}-help`
              const readOnly = name === 'reference' && Boolean(original)
              return <div key={name} className="admin-field">
                <label htmlFor={fieldId}>{title}</label>
                <input id={fieldId} name={name} type={'type' in field ? field.type : 'text'} value={values[name]}
                  aria-invalid={errors[name] ? true : undefined} aria-describedby={errors[name] || readOnly ? helpId : undefined}
                  required={required} readOnly={readOnly}
                  maxLength={name in apprenticeTextLimits ? apprenticeTextLimits[name as keyof typeof apprenticeTextLimits] : undefined}
                  min={name === 'level' ? 1 : undefined} step={name === 'level' ? 1 : undefined}
                  onChange={(event) => setValues({ ...values, [name]: event.target.value })} />
                {(errors[name] || readOnly) && <span className={errors[name] ? 'field-error' : undefined} id={helpId}>
                  {errors[name] ?? 'The apprentice reference stays with this profile.'}
                </span>}
              </div>
            })}
            <label>Apprenticeship status
              <select value={values.status} required aria-invalid={errors.status ? true : undefined}
                aria-describedby={errors.status ? 'apprentice-status-error' : undefined} onChange={(event) => {
                const status = apprenticeshipStatuses.find((option) => option === event.target.value)
                if (status) setValues({ ...values, status })
              }}>
                {values.status === 'Planned' && <option value="Planned" disabled>Planned (legacy)</option>}
                {apprenticeshipStatuses.map((value) => <option key={value}>{value}</option>)}
              </select>
              {errors.status && <span className="field-error" id="apprentice-status-error">{errors.status}</span>}
            </label>
          </fieldset>
          <div className="admin-actions">
            <button className="primary-button" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save apprentice'}</button>
            {!saving && <Link className="text-link" to={cancelTo}>Cancel</Link>}
          </div>
        </form>
      </Panel>
    </div>
  )
}

export function AddApprentice({ service }: { service: ApprenticeAdministration }) {
  if (!service.canOnboard) {
    return <ApprenticeReadMessage kind="denied" retry={() => undefined} />
  }
  return <ApprenticeEditor service={service} />
}

export function EditApprentice({ service }: { service: ApprenticeAdministration }) {
  const { id = '' } = useParams()
  const load = useCallback(() => service.getProfile(id), [service, id])
  const { state, retry } = useApprenticeRead(load)
  if (state.kind !== 'ready') return <ApprenticeReadMessage kind={state.kind} retry={retry} />
  if (!state.data.active || !state.data.version) return <div className="panel state-panel">
    <PageHeading title="Editing unavailable" description={state.data.active
      ? 'Dataverse could not confirm the record version. Reload the profile before editing.'
      : 'Inactive apprentice profiles are read-only.'} />
    <Link className="text-link" to={`${directory}/${id}`}>Back to profile</Link>
  </div>
  return <ApprenticeEditor key={id} service={service} original={state.data} />
}
