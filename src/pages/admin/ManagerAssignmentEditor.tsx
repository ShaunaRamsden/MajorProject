import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Panel } from '../../components/Panel'
import { planAssignment, submitAssignment, type AssignmentCommand, type ManagerAdministration, type ManagerDirectorySnapshot } from '../../services/managerAdministration'

const failureMessages = {
  denied: 'Dataverse did not authorise this assignment change.',
  conflict: 'The assignment changed since it was loaded. Refresh before making another change.',
  'rolled-back': 'The operation failed and the previous access was restored.',
  unverified: 'The final access could not be verified. Retry this same request or refresh before making another change.',
}

export function ManagerAssignmentEditor({ directory, change, onVerified, onRefresh }: {
  directory: ManagerDirectorySnapshot
  change: NonNullable<ManagerAdministration['change']>
  onVerified: () => void
  onRefresh: () => void
}) {
  const [apprenticeId, setApprenticeId] = useState('')
  const [managerId, setManagerId] = useState('')
  const [command, setCommand] = useState<AssignmentCommand>()
  const [notice, setNotice] = useState('')
  const [failure, setFailure] = useState<keyof typeof failureMessages>()
  const [submitting, setSubmitting] = useState(false)
  const pending = useRef(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const review = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const element = dialog.current
    if (!element) return
    if (command && !element.open) {
      element.showModal()
      cancel.current?.focus()
    } else if (!command && element.open) {
      element.close()
      review.current?.focus()
    }
  }, [command])

  function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setNotice('')
    setFailure(undefined)
    if (!managerId) {
      setNotice('Select a manager or choose to remove the existing assignment.')
      return
    }
    const proposed = planAssignment(directory, apprenticeId, managerId === 'remove-assignment' ? null : managerId, crypto.randomUUID())
    if ('error' in proposed) setNotice(proposed.error)
    else setCommand(proposed)
  }

  async function confirm() {
    if (!command || pending.current) return
    pending.current = true
    setSubmitting(true)
    const outcome = await submitAssignment(change, command)
    pending.current = false
    setSubmitting(false)
    if (outcome === 'verified') {
      setCommand(undefined)
      onVerified()
    } else setFailure(outcome)
  }

  function close() {
    if (pending.current) return
    setCommand(undefined)
    if (failure) onRefresh()
  }

  const canRemove = directory.apprentices.some((row) => row.id === apprenticeId && row.state === 'assigned')
  const apprentice = directory.apprentices.find((row) => row.id === command?.apprenticeId)
  const previous = directory.managers.find((row) => row.id === command?.previousManagerId)
  const target = directory.managers.find((row) => row.id === command?.managerId)
  const blocked = failure !== undefined && failure !== 'unverified'

  return (
    <Panel title="Change manager assignment">
      <form className="filter-bar" onSubmit={prepare}>
        <label>Apprentice<select required value={apprenticeId} onChange={(event) => { setApprenticeId(event.target.value); setManagerId('') }}>
          <option value="">Select apprentice</option>
          {directory.apprentices.filter((row) => row.active && row.state !== 'review' && row.revision).map((row) =>
            <option key={row.id} value={row.id}>{row.name} ({row.reference})</option>)}
        </select></label>
        <label>Manager<select value={managerId} onChange={(event) => setManagerId(event.target.value)}>
          <option value="">Select a manager</option>
          {canRemove && <option value="remove-assignment">Remove existing assignment</option>}
          {directory.managers.filter((manager) => manager.eligible).map((manager) =>
            <option key={manager.id} value={manager.id}>{manager.name}</option>)}
        </select></label>
        <button ref={review} type="submit" className="secondary-button">Review assignment change</button>
      </form>
      {notice && <p role="alert" className="field-error">{notice}</p>}
      <dialog ref={dialog} className="assignment-dialog" aria-labelledby="assignment-confirm-title"
        aria-describedby="assignment-confirm-description" onCancel={(event) => {
          event.preventDefault()
          close()
        }}>
        <h2 id="assignment-confirm-title">Confirm manager assignment change</h2>
        <div id="assignment-confirm-description">
          {previous && <p>Remove APSI-managed read access for {previous.name} to {apprentice?.name} and related records.</p>}
          {target && <p>Grant APSI-managed read access to {target.name} for {apprentice?.name} and related records.</p>}
        </div>
        {failure && <p role="alert" className="field-error">{failureMessages[failure]}</p>}
        <div className="admin-actions">
          <button ref={cancel} className="secondary-button" type="button" disabled={submitting} onClick={close}>
            {failure ? 'Close and refresh' : 'Cancel'}
          </button>
          <button className="primary-button" type="button" disabled={submitting || blocked} onClick={() => void confirm()}>
            {submitting ? 'Verifying access…' : failure === 'unverified' ? 'Retry same request' : 'Confirm change'}
          </button>
        </div>
      </dialog>
    </Panel>
  )
}
