import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { LoadingSkeleton } from '../../components/LoadingSkeleton'
import { PageHeading } from '../../components/PageHeading'
import { Panel } from '../../components/Panel'
import { SkillCatalogue } from '../../components/SkillCatalogue'
import { SkillsWorkspace } from '../../components/SkillsWorkspace'
import { useApprenticeRead } from '../../hooks/useApprenticeRead'
import type { CatalogueSkill, SkillAssignment, SkillCommand, SkillForm, SkillStage, SkillsAdministration, SkillsProvisioning, SkillsSnapshot } from '../../services/skillsAdministration'
import { evidenceLabels, skillKinds, validateSkill } from '../../utils/skills'

type Draft = { kind: 'add-skill' } | { kind: 'edit-skill'; row: CatalogueSkill } |
  { kind: 'assign-skill' } | { kind: 'update-stage'; row: SkillAssignment }

const titles: Record<Draft['kind'], string> = {
  'add-skill': 'Add catalogue skill', 'edit-skill': 'Edit catalogue skill',
  'assign-skill': 'Assign skill', 'update-stage': 'Update evidence stage',
}

export function SkillsPage({ service }: { service: SkillsAdministration }) {
  const load = useCallback(() => service.list(), [service])
  const { state, retry } = useApprenticeRead(load)
  const [draft, setDraft] = useState<Draft>()
  const [saved, setSaved] = useState('')
  function edit(value: Draft) {
    setSaved('')
    setDraft(value)
  }
  function finish(confirmed: boolean) {
    setSaved(confirmed ? draft?.kind === 'assign-skill' ? 'Skill assigned.' : 'Skill saved.' : '')
    setDraft(undefined)
    retry()
  }

  return <>
    <PageHeading title="Skills & KSBs" description="Manage the catalogue, assign skills and record evidence stages." />
    {saved && <p className="admin-notice" role="status">{saved}</p>}
    {state.kind === 'loading' && <div className="panel" role="status">Loading skills<LoadingSkeleton /></div>}
    {state.kind === 'error' && <Panel title="Skills unavailable">
      <p role="alert">Dataverse could not return the skills records.</p>
      <button type="button" className="secondary-button" onClick={retry}>Try again</button>
    </Panel>}
    {(state.kind === 'denied' || state.kind === 'not-found') && <p role="alert">Skills records are unavailable to this account.</p>}
    {state.kind === 'ready' && (draft && service.provisioning
      ? <SkillEditor draft={draft} data={state.data} provisioning={service.provisioning} onFinish={finish} />
      : <div className="page-stack">
        <div className="admin-actions">
          <button type="button" className="primary-button" disabled={!service.provisioning} onClick={() => edit({ kind: 'add-skill' })}>Add catalogue skill</button>
          <button type="button" className="secondary-button" disabled={!service.provisioning} onClick={() => edit({ kind: 'assign-skill' })}>Assign skill</button>
          {!service.provisioning && <p className="empty-copy">Skill changes require the verified provisioning service.</p>}
        </div>
        <SkillCatalogue {...state.data} onEdit={service.provisioning ? row => edit({ kind: 'edit-skill', row }) : undefined} />
        <SkillsWorkspace {...state.data} onUpdate={service.provisioning ? row => edit({ kind: 'update-stage', row }) : undefined} />
      </div>)}
  </>
}

function SkillEditor({ draft, data, provisioning, onFinish }: {
  draft: Draft
  data: SkillsSnapshot
  provisioning: SkillsProvisioning
  onFinish: (confirmed: boolean) => void
}) {
  const catalogue = draft.kind === 'add-skill' || draft.kind === 'edit-skill'
  const assigning = draft.kind === 'assign-skill'
  const existing = draft.kind === 'edit-skill' ? draft.row : undefined
  const assigned = draft.kind === 'update-stage' ? draft.row : undefined
  const load = useCallback(() => assigning ? provisioning.candidates() : Promise.resolve([]), [assigning, provisioning])
  const { state, retry } = useApprenticeRead(load)
  const [values, setValues] = useState<SkillForm>({
    name: existing?.name ?? '', reference: existing?.reference ?? '', description: existing?.description ?? '', kind: existing?.kind ?? 'Knowledge',
  })
  const [stage, setStage] = useState<SkillStage>(assigned?.stage ?? 'planned')
  const [apprenticeId, setApprenticeId] = useState('')
  const [skillId, setSkillId] = useState('')
  const [errors, setErrors] = useState<Partial<Record<keyof SkillForm | 'apprentice' | 'skill', string>>>({})
  const [message, setMessage] = useState('')
  const [pending, setPending] = useState<SkillCommand>()
  const [saving, setSaving] = useState(false)
  const [mustReload, setMustReload] = useState(false)
  const running = useRef(false)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [])
  const candidates = state.kind === 'ready' ? state.data : []
  const assignedIds = new Set(data.assignments.filter(row => row.apprenticeId === apprenticeId).map(row => row.skillId))
  const available = data.skills.filter(row => row.active !== false && !assignedIds.has(row.id))
    .sort((a, b) => a.name.localeCompare(b.name, 'en-GB'))

  function makeCommand(): SkillCommand | undefined {
    if (catalogue) {
      const validation = validateSkill(values)
      setErrors(validation.errors)
      if (Object.keys(validation.errors).length) return
      const requestId = crypto.randomUUID()
      if (!existing) return { kind: 'add-skill', requestId, values: validation.values }
      if (existing.revision) return { kind: 'edit-skill', requestId, id: existing.id, expectedRevision: existing.revision, values: validation.values }
    } else if (assigning) {
      const apprentice = candidates.find(row => row.id === apprenticeId)
      const skill = available.find(row => row.id === skillId)
      setErrors({ apprentice: apprentice ? undefined : 'Select an eligible apprentice.', skill: skill ? undefined : 'Select an available skill.' })
      if (apprentice && skill) return { kind: 'assign-skill', requestId: crypto.randomUUID(), apprenticeId, skillId, expectedRevision: apprentice.revision, stage }
    } else if (assigned?.revision && stage !== assigned.stage) {
      return { kind: 'update-stage', requestId: crypto.randomUUID(), id: assigned.id, expectedRevision: assigned.revision, stage }
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (running.current || mustReload) return
    const command = pending ?? makeCommand()
    if (!command) return
    running.current = true
    setPending(command)
    setSaving(true)
    setMessage('')
    try {
      const result = await provisioning.save(command)
      if (result.kind === 'verified' && result.requestId === command.requestId && result.id &&
          (!('id' in command) || result.id === command.id)) onFinish(true)
      else if (result.kind === 'verified' || result.kind === 'unverified') setMessage('The save could not be verified. Retry the same request.')
      else {
        setPending(undefined)
        setMustReload(result.kind === 'conflict' || (assigning && result.kind === 'duplicate'))
        setMessage({
          denied: 'You do not have permission to save this change.',
          conflict: 'The skill or assignment changed. Return to the directory to reload it.',
          duplicate: assigning ? 'This skill is already assigned to the apprentice.' : 'This catalogue reference is already in use.',
          'rolled-back': 'The save was rolled back. You can try again.',
        }[result.kind])
      }
    } catch {
      setMessage('The save could not be verified. Retry the same request.')
    } finally {
      running.current = false
      setSaving(false)
    }
  }

  return <Panel title={titles[draft.kind]} headingRef={heading}>
    {assigning && state.kind === 'loading' && <p role="status">Loading eligible apprentices…</p>}
    {assigning && state.kind !== 'ready' && state.kind !== 'loading' && <><p role="alert">Eligible apprentices are unavailable.</p>
      <button type="button" className="secondary-button" onClick={retry}>Try again</button></>}
    {assigning && state.kind === 'ready' && !candidates.length && <p className="empty-copy">No verified apprentice assignments are available.</p>}
    {(!assigning || candidates.length > 0) && <form noValidate aria-busy={saving} onSubmit={event => void save(event)}>
      <fieldset className="admin-fields" disabled={saving || Boolean(pending) || mustReload}>
        <legend className="sr-only">Skill fields</legend>
        {catalogue ? <>
          {([['name', 'Skill name', 160], ['reference', 'Catalogue reference', 80]] as const).map(([key, label, limit]) =>
            <label key={key}>{label}<input required readOnly={key === 'reference' && Boolean(existing)} value={values[key]} maxLength={limit}
              aria-invalid={Boolean(errors[key])} aria-describedby={errors[key] ? `skill-${key}-error` : undefined}
              onChange={event => setValues(previous => ({ ...previous, [key]: event.target.value }))} />
              <SkillFieldError name={key} message={errors[key]} /></label>)}
          <label>Classification<select value={values.kind} onChange={event => setValues(previous => ({ ...previous, kind: event.target.value as SkillForm['kind'] }))}>
            {skillKinds.map(kind => <option key={kind}>{kind}</option>)}
          </select><SkillFieldError name="kind" message={errors.kind} /></label>
          <label><span id="catalogue-description-label">Catalogue description</span>
            <textarea value={values.description} maxLength={1000} aria-labelledby="catalogue-description-label"
              aria-invalid={Boolean(errors.description)}
              aria-describedby={errors.description ? 'catalogue-description-note skill-description-error' : 'catalogue-description-note'}
            onChange={event => setValues(previous => ({ ...previous, description: event.target.value }))} />
            <span id="catalogue-description-note">Use approved catalogue wording. The description is shared across the organisation.</span>
            <SkillFieldError name="description" message={errors.description} /></label>
        </> : <>
          {assigning ? <>
            <label>Apprentice<select required value={apprenticeId} aria-invalid={Boolean(errors.apprentice)} aria-describedby={errors.apprentice ? 'skill-apprentice-error' : undefined}
              onChange={event => { setApprenticeId(event.target.value); setSkillId('') }}>
              <option value="">Select an apprentice</option>{candidates.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
            </select><SkillFieldError name="apprentice" message={errors.apprentice} /></label>
            <label>Catalogue skill<select required disabled={!apprenticeId || !available.length} value={skillId} onChange={event => setSkillId(event.target.value)}
              aria-invalid={Boolean(errors.skill)} aria-describedby={errors.skill ? 'skill-skill-error' : undefined}>
              <option value="">Select a skill</option>{available.map(row => <option key={row.id} value={row.id}>{row.name}{row.reference ? ` (${row.reference})` : ''}</option>)}
            </select><SkillFieldError name="skill" message={errors.skill} /></label>
            {apprenticeId && !available.length && <p className="empty-copy" role="status">No unassigned catalogue skills are available.</p>}
          </> : <p>{data.skills.find(row => row.id === assigned?.skillId)?.name ?? 'Catalogue entry unavailable'}</p>}
          <label>Evidence stage<select value={stage} onChange={event => setStage(event.target.value as SkillStage)}>
            {Object.entries(evidenceLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
        </>}
      </fieldset>
      {message && <p className="field-error" role="alert">{message}</p>}
      {!mustReload && <div className="admin-actions"><button type="submit" className="primary-button"
        disabled={saving || (!pending && Boolean(assigned && assigned.stage === stage))}>
        {pending ? 'Retry same request' : 'Save skill'}
      </button></div>}
    </form>}
    <button type="button" className="secondary-button" disabled={saving} onClick={() => onFinish(false)}>
      {mustReload || pending ? 'Return to skills' : 'Cancel'}
    </button>
  </Panel>
}

function SkillFieldError({ name, message }: { name: string; message?: string }) {
  return message ? <span className="field-error" role="alert" id={`skill-${name}-error`}>{message}</span> : null
}
