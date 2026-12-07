import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { CertificationWorkspace } from '../../components/CertificationWorkspace'
import { LoadingSkeleton } from '../../components/LoadingSkeleton'
import { PageHeading } from '../../components/PageHeading'
import { Panel } from '../../components/Panel'
import { useApprenticeRead } from '../../hooks/useApprenticeRead'
import type { CertificationAdministration, CertificationCommand, CertificationDetails, CertificationForm, CertificationProvisioning } from '../../services/certificationAdministration'
import { certificationLabels, validateCertification } from '../../utils/certifications'
import { ukToday } from '../../utils/dates'

export function CertificationsPage({ service }: { service: CertificationAdministration }) {
  const load = useCallback(() => service.list(), [service])
  const { state, retry } = useApprenticeRead(load)
  const [draft, setDraft] = useState<{ row?: CertificationDetails; achievement?: boolean }>()
  const [saved, setSaved] = useState(false)
  const today = ukToday()

  function finish(confirmed: boolean) {
    setDraft(undefined)
    setSaved(confirmed)
    retry()
  }

  return <>
    <PageHeading title="Certifications" description="Plan certifications, record achievements and monitor expiry." />
    {saved && <p className="admin-notice" role="status">Certification saved.</p>}
    {state.kind === 'loading' && <div className="panel" role="status">Loading certifications<LoadingSkeleton /></div>}
    {(state.kind === 'denied' || state.kind === 'not-found') && <p role="alert">Certifications are unavailable to this account.</p>}
    {state.kind === 'error' && <Panel title="Certifications unavailable">
      <p role="alert">Dataverse could not return the certification records.</p>
      <button type="button" className="secondary-button" onClick={retry}>Try again</button>
    </Panel>}
    {state.kind === 'ready' && (draft && service.provisioning
      ? <CertificationEditor {...draft} provisioning={service.provisioning} today={today} onFinish={finish} />
      : <>
        <div className="admin-actions">
          <button type="button" className="primary-button" disabled={!service.provisioning}
            onClick={() => { setSaved(false); setDraft({}) }}>Add certification</button>
          {!service.provisioning && <p className="empty-copy">Certification changes require the verified provisioning service.</p>}
        </div>
        <CertificationWorkspace {...state.data} today={today}
          onEdit={service.provisioning ? (row, achievement) => { setSaved(false); setDraft({ row, achievement }) } : undefined} />
      </>)}
  </>
}

function CertificationEditor({ row, achievement, provisioning, today, onFinish }: {
  row?: CertificationDetails
  achievement?: boolean
  provisioning: CertificationProvisioning
  today: string
  onFinish: (confirmed: boolean) => void
}) {
  const load = useCallback(() => row ? Promise.resolve([]) : provisioning.candidates(), [row, provisioning])
  const { state, retry } = useApprenticeRead(load)
  const [apprenticeId, setApprenticeId] = useState('')
  const [form, setForm] = useState<CertificationForm>({
    name: row?.name ?? '', provider: row?.provider ?? '', status: achievement ? 'achieved' : row?.status ?? 'planned',
    targetOn: row?.targetOn ?? '', achievedOn: achievement ? today : row?.achievedOn ?? '', expiresOn: row?.expiresOn ?? '',
  })
  const [errors, setErrors] = useState<Partial<Record<keyof CertificationForm | 'apprentice', string>>>({})
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const [pending, setPending] = useState<CertificationCommand>()
  const [mustReload, setMustReload] = useState(false)
  const running = useRef(false)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [])
  const candidates = state.kind === 'ready' ? state.data : []

  function change<K extends keyof CertificationForm>(key: K, value: CertificationForm[K]) {
    setForm(previous => ({ ...previous, [key]: value }))
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (running.current || mustReload) return
    let command = pending
    if (!command) {
      const { values, errors } = validateCertification(form, today, row)
      const candidate = candidates.find(item => item.id === apprenticeId)
      setErrors(!row && !candidate ? { ...errors, apprentice: 'Select an eligible apprentice.' } : errors)
      if (Object.keys(errors).length) return
      if (row?.revision) command = { kind: 'update', id: row.id, expectedRevision: row.revision, requestId: crypto.randomUUID(), values }
      else if (!row && candidate) command = { kind: 'create', apprenticeId: candidate.id, expectedRevision: candidate.revision, requestId: crypto.randomUUID(), values }
      else return
    }
    running.current = true
    setSaving(true)
    setPending(command)
    setMessage('')
    try {
      const result = await provisioning.save(command)
      if (result.kind === 'verified' && result.requestId === command.requestId && result.id &&
          (command.kind === 'create' || result.id === command.id)) {
        onFinish(true)
      } else if (result.kind === 'denied' || result.kind === 'conflict' || result.kind === 'rolled-back') {
        setPending(undefined)
        setMustReload(result.kind === 'conflict')
        setMessage({
          denied: 'You do not have permission to save this certification.',
          conflict: 'The certification or assignment changed. Return to the directory to reload it.',
          'rolled-back': 'The save was rolled back. You can try again.',
        }[result.kind])
      } else setMessage('The save could not be verified. Retry the same request.')
    } catch {
      setMessage('The save could not be verified. Retry the same request.')
    } finally {
      running.current = false
      setSaving(false)
    }
  }

  const dateFields = form.status === 'achieved'
    ? [['targetOn', 'Target date'], ['achievedOn', 'Achieved on'], ['expiresOn', 'Expiry date']] as const
    : [['targetOn', 'Target date']] as const

  return <Panel title={achievement ? 'Record achievement' : row ? 'Edit certification' : 'Add certification'} headingRef={heading}>
    {state.kind === 'loading' && <p role="status">Loading eligible apprentices…</p>}
    {state.kind !== 'ready' && state.kind !== 'loading' && <><p role="alert">Eligible apprentices are unavailable.</p>
      <button type="button" className="secondary-button" onClick={retry}>Try again</button></>}
    {state.kind === 'ready' && !row && !candidates.length && <p className="empty-copy">No verified apprentice assignments are available.</p>}
    {state.kind === 'ready' && (row || candidates.length > 0) && <form noValidate aria-busy={saving} onSubmit={event => void save(event)}>
      <fieldset className="admin-fields" disabled={saving || Boolean(pending) || mustReload}>
        <legend className="sr-only">Certification fields</legend>
        {!row && <label>Apprentice<select required value={apprenticeId} onChange={e => setApprenticeId(e.target.value)}
          aria-invalid={Boolean(errors.apprentice)} aria-describedby={errors.apprentice ? 'cert-apprentice-error' : undefined}>
          <option value="">Select an apprentice</option>
          {candidates.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select><FieldError name="apprentice" message={errors.apprentice} /></label>}
        {([['name', 'Certification title', 200], ['provider', 'Provider', 150]] as const).map(([key, label, limit]) => <label key={key}>{label}
          <input required value={form[key]} maxLength={limit} onChange={e => change(key, e.target.value)}
            aria-invalid={Boolean(errors[key])} aria-describedby={errors[key] ? `cert-${key}-error` : undefined} />
          <FieldError name={key} message={errors[key]} />
        </label>)}
        <label>Certification status<select value={form.status} disabled={achievement || row?.status === 'achieved'} onChange={e => {
          const status = e.target.value as CertificationForm['status']
          setForm(previous => status === 'achieved' ? { ...previous, status } : { ...previous, status, achievedOn: '', expiresOn: '' })
        }}>
          {Object.entries(certificationLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select><FieldError name="status" message={errors.status} /></label>
        {dateFields.map(([key, label]) => <label key={key}>{label}
          <input type="date" value={form[key]} readOnly={key !== 'targetOn' && row?.status === 'achieved' && Boolean(row[key])}
            required={key === 'achievedOn' && row?.status !== 'achieved'}
            max={key === 'achievedOn' ? today : undefined} min={key === 'expiresOn' && form.achievedOn ? form.achievedOn : '1753-01-01'}
            onChange={e => change(key, e.target.value)} aria-invalid={Boolean(errors[key])}
            aria-describedby={errors[key] ? `cert-${key}-error` : undefined} />
          <FieldError name={key} message={errors[key]} />
        </label>)}
      </fieldset>
      {row?.status === 'achieved' && <p className="empty-copy">Add a new certification record to track a renewal.</p>}
      {message && <p className="field-error" role="alert">{message}</p>}
      <div className="admin-actions">
        {!mustReload && <button type="submit" className="primary-button" disabled={saving}>
          {pending ? 'Retry same request' : 'Save certification'}
        </button>}
      </div>
    </form>}
    <button type="button" className="secondary-button" onClick={() => onFinish(false)} disabled={saving}>
      {mustReload || pending ? 'Return to certifications' : 'Cancel'}
    </button>
  </Panel>
}

function FieldError({ name, message }: { name: string; message?: string }) {
  return message ? <span className="field-error" role="alert" id={`cert-${name}-error`}>{message}</span> : null
}
