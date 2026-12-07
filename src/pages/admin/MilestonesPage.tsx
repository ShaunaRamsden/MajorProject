import { useCallback, useState, type FormEvent } from 'react'
import { LoadingSkeleton } from '../../components/LoadingSkeleton'
import { MilestoneWorkspace } from '../../components/MilestoneWorkspace'
import { PageHeading } from '../../components/PageHeading'
import { Panel } from '../../components/Panel'
import { useApprenticeRead } from '../../hooks/useApprenticeRead'
import type { MilestoneAdministration, MilestoneCommand, MilestoneDetails, MilestoneForm, MilestoneProvisioning } from '../../services/milestoneAdministration'
import { ukToday } from '../../utils/dates'
import { milestoneCategories, validateMilestone } from '../../utils/milestoneForm'

export function MilestonesPage({ service }: { service: MilestoneAdministration }) {
  const load = useCallback(() => service.list(), [service])
  const { state, retry } = useApprenticeRead(load)
  const [draft, setDraft] = useState<{ row?: MilestoneDetails; complete?: boolean }>()
  const [saved, setSaved] = useState(false)
  const today = ukToday()

  return <>
    <PageHeading title="Deadlines and milestones" description="Review the milestones you can access and track their completion." />
    {saved && <p className="admin-notice" role="status">Milestone saved.</p>}
    {state.kind === 'loading' && <div className="panel" role="status">Loading milestones<LoadingSkeleton /></div>}
    {(state.kind === 'denied' || state.kind === 'not-found') && <p role="alert">Milestones are not available to this account.</p>}
    {state.kind === 'error' && <Panel title="Milestones unavailable"><p role="alert">Dataverse could not return the milestones.</p>
      <button type="button" className="secondary-button" onClick={retry}>Try again</button></Panel>}
    {state.kind === 'ready' && (draft && service.provisioning
      ? <MilestoneEditor provisioning={service.provisioning} {...draft} today={today} onCancel={() => setDraft(undefined)}
          onSaved={() => { setDraft(undefined); setSaved(true); retry() }} />
      : <>
          <div className="admin-actions">
            <button type="button" className="primary-button" disabled={!service.provisioning}
              onClick={() => { setSaved(false); setDraft({}) }}>Add milestone</button>
            {!service.provisioning && <p className="empty-copy">Milestone changes require the verified provisioning service.</p>}
          </div>
          <MilestoneWorkspace {...state.data} today={today}
            onEdit={service.provisioning ? (row, complete) => { setSaved(false); setDraft({ row, complete }) } : undefined} />
        </>)}
  </>
}

function MilestoneEditor({ provisioning, row, complete, today, onSaved, onCancel }: {
  provisioning: MilestoneProvisioning; row?: MilestoneDetails; complete?: boolean; today: string
  onSaved: () => void; onCancel: () => void
}) {
  const load = useCallback(() => row ? Promise.resolve([]) : provisioning.candidates(), [row, provisioning])
  const { state, retry } = useApprenticeRead(load)
  const [apprenticeId, setApprenticeId] = useState('')
  const [form, setForm] = useState<MilestoneForm>({
    title: row?.title ?? '', description: row?.description ?? '', category: row?.category ?? 'Academic', dueOn: row?.dueOn ?? '',
    completedOn: complete ? today : row?.completedOn ?? '',
  })
  const [errors, setErrors] = useState<Partial<Record<keyof MilestoneForm, string>>>({})
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const [pending, setPending] = useState<MilestoneCommand>()
  const options = state.kind === 'ready' ? state.data : []

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    const validation = validateMilestone(form, today)
    if (complete && !form.completedOn) validation.errors.completedOn = 'Enter the completion date.'
    setErrors(validation.errors)
    if (Object.keys(validation.errors).length) return
    const apprentice = options.find(item => item.id === apprenticeId)
    if (!pending && (row ? !row.revision : !apprentice)) {
      setMessage('Select a verified apprentice or reload the milestone revision.')
      return
    }
    const command = pending ?? (row?.revision
      ? { kind: 'update', requestId: crypto.randomUUID(), id: row.id, expectedRevision: row.revision, values: validation.values } as const
      : { kind: 'create', requestId: crypto.randomUUID(), apprenticeId, expectedRevision: apprentice!.revision, values: validation.values } as const)
    setSaving(true)
    setPending(command)
    setMessage('')
    try {
      const result = await provisioning.save(command)
      if (result.kind === 'verified' && result.requestId === command.requestId && result.id &&
          (command.kind === 'create' || result.id === command.id)) {
        onSaved()
      } else if (result.kind === 'denied' || result.kind === 'conflict' || result.kind === 'rolled-back') {
        setPending(undefined)
        setMessage({ denied: 'You do not have permission to save this milestone.',
          conflict: 'The record or assignment changed. Return to the milestones and reload before trying again.',
          'rolled-back': 'The operation failed and was rolled back.' }[result.kind])
      } else setMessage('The save could not be verified. Retry the same request.')
    } catch {
      setMessage('The save could not be verified. Retry the same request.')
    } finally {
      setSaving(false)
    }
  }

  function change<K extends keyof MilestoneForm>(field: K, value: MilestoneForm[K]) {
    setForm(previous => ({ ...previous, [field]: value }))
  }

  return <Panel title={complete ? 'Complete milestone' : row ? 'Edit milestone' : 'Add milestone'}>
    {state.kind === 'loading' && <p role="status">Loading eligible apprentices…</p>}
    {state.kind !== 'ready' && state.kind !== 'loading' && <><p role="alert">Eligible apprentices are unavailable.</p>
      <button type="button" className="secondary-button" onClick={retry}>Try again</button></>}
    {state.kind === 'ready' && !row && options.length === 0 && <p className="empty-copy">No verified apprentice assignments are available.</p>}
    {state.kind === 'ready' && (row || options.length > 0) && <form onSubmit={event => void save(event)} noValidate aria-busy={saving}>
      <fieldset className="admin-fields" disabled={saving || Boolean(pending)}>
        <legend className="sr-only">Milestone fields</legend>
        {!row && <label>Apprentice<select required value={apprenticeId} onChange={e => setApprenticeId(e.target.value)}>
          <option value="">Select an apprentice</option>
          {options.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
        </select></label>}
        <label>Title<input required value={form.title} maxLength={200} onChange={e => change('title', e.target.value)}
          aria-invalid={Boolean(errors.title)} aria-describedby={errors.title ? 'milestone-title-error' : undefined} />
          {errors.title && <span className="field-error" role="alert" id="milestone-title-error">{errors.title}</span>}
        </label>
        <label>Category<select value={form.category} onChange={e => {
          const category = milestoneCategories.find(item => item === e.target.value)
          if (category) change('category', category)
        }}>{milestoneCategories.map(item => <option key={item}>{item}</option>)}</select></label>
        <label>Description<textarea value={form.description} maxLength={1000} onChange={e => change('description', e.target.value)} /></label>
        {(['dueOn', 'completedOn'] as const).map(field => <label key={field}>{field === 'dueOn' ? 'Due date' : 'Completed on'}
          <input type="date" required={field === 'dueOn' || complete} value={form[field]} onChange={e => change(field, e.target.value)}
            aria-invalid={Boolean(errors[field])} aria-describedby={errors[field] ? `milestone-${field}-error` : undefined} />
          {errors[field] && <span className="field-error" role="alert" id={`milestone-${field}-error`}>{errors[field]}</span>}
        </label>)}
      </fieldset>
      {message && <p className="field-error" role="alert">{message}</p>}
      <div className="admin-actions"><button type="submit" className="primary-button" disabled={saving}>
        {pending ? 'Retry same request' : 'Save milestone'}</button></div>
    </form>}
    <button type="button" className="secondary-button" onClick={onCancel} disabled={saving}>Cancel</button>
  </Panel>
}
