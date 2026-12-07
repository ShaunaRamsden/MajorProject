import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { certificationExpiry, certificationLabels, certificationSummary, certificationTarget, expiryLabels, expiryWarningDays } from '../utils/certifications'
import { formatDate } from '../utils/dates'
import type { CertificationDetails } from '../services/certificationAdministration'
import { ChartBar } from './ChartBar'
import { Panel } from './Panel'
import { RecordTable } from './RecordTable'
import { Status } from './Status'

const clear = { search: '', apprentice: '', provider: '', status: '', expiry: '', from: '', to: '' }
const day = (value?: string | null) => value ? <time dateTime={value}>{formatDate(value)}</time> : 'Not recorded'
type SortKey = 'name' | 'provider' | 'apprenticeName' | 'statusLabel' | 'targetOn' | 'achievedOn' | 'expiresOn' | 'expiryLabel'
type Row = CertificationDetails & { apprenticeName?: string; statusLabel: string; expiryLabel: string }

export function CertificationWorkspace({ records, today, apprentices, onEdit }: {
  records: readonly CertificationDetails[]
  today: string
  apprentices?: readonly { id: string; name: string }[]
  onEdit?: (row: CertificationDetails, achievement?: boolean) => void
}) {
  const [filters, setFilters] = useState(clear)
  const [sort, setSort] = useState<{ field: SortKey; ascending: boolean }>({ field: 'name', ascending: true })
  const [selectedId, setSelectedId] = useState<string>()
  const heading = useRef<HTMLHeadingElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const names = new Map(apprentices?.map(row => [row.id, row.name]))
  const providers = [...new Set(records.map(row => row.provider))].sort((a, b) => a.localeCompare(b, 'en-GB'))
  const selected = records.find(row => row.id === selectedId)
  const summary = certificationSummary(records, today)
  const term = filters.search.trim().toLocaleLowerCase('en-GB')
  const badRange = Boolean(filters.from && filters.to && filters.from > filters.to)
  const rows: Row[] = records.map(row => ({ ...row, apprenticeName: names.get(row.apprenticeId),
    statusLabel: certificationLabels[row.status], expiryLabel: expiryLabels[certificationExpiry(row, today)] }))
    .filter(row => !badRange && `${row.name} ${row.provider} ${row.apprenticeName ?? ''}`.toLocaleLowerCase('en-GB').includes(term)
      && (!filters.apprentice || row.apprenticeId === filters.apprentice) && (!filters.provider || row.provider === filters.provider)
      && (!filters.status || row.status === filters.status) && (!filters.expiry || certificationExpiry(row, today) === filters.expiry)
      && (!filters.from || Boolean(row.expiresOn && row.expiresOn >= filters.from)) && (!filters.to || Boolean(row.expiresOn && row.expiresOn <= filters.to)))
    .sort((a, b) => {
      const first = a[sort.field], second = b[sort.field]
      if (!first) return second ? 1 : 0
      if (!second) return -1
      return first.localeCompare(second, 'en-GB') * (sort.ascending ? 1 : -1)
    })
  const renewals = rows.filter(row => row.status === 'achieved' && row.expiresOn && row.expiresOn >= today)
    .sort((a, b) => (a.expiresOn ?? '').localeCompare(b.expiresOn ?? ''))
  const targets = rows.filter(row => row.status !== 'achieved' && row.targetOn)
    .sort((a, b) => (a.targetOn ?? '').localeCompare(b.targetOn ?? ''))
  const set = (key: keyof typeof clear, value: string) => setFilters(previous => ({ ...previous, [key]: value }))
  const sortBy = (field: SortKey) => ({
    direction: sort.field === field ? (sort.ascending ? 'ascending' : 'descending') as 'ascending' | 'descending' : undefined,
    onClick: () => setSort(previous => ({ field, ascending: field !== previous.field || !previous.ascending })),
  })
  useEffect(() => { if (selectedId) heading.current?.focus() }, [selectedId])

  function details(row: CertificationDetails, event: MouseEvent<HTMLButtonElement>) {
    trigger.current = event.currentTarget
    if (row.id === selectedId) heading.current?.focus()
    setSelectedId(row.id)
  }

  function closeDetails() {
    setSelectedId(undefined)
    if (trigger.current?.isConnected) trigger.current.focus()
    else search.current?.focus()
  }

  return <div className="page-stack">
    <Panel title="Certification summary" description={`The expiry warning covers today through the next ${expiryWarningDays} days.`}>
      <dl className="profile-details">
        <div><dt>Total certification records</dt><dd>{summary.total}</dd></div>
        <div><dt>Achieved</dt><dd>{summary.achieved}</dd></div>
        <div><dt>Planned</dt><dd>{summary.planned}</dd></div>
        <div><dt>In progress</dt><dd>{summary.inProgress}</dd></div>
        <div><dt>Expiring soon</dt><dd>{summary.expiring}</dd></div>
        <div><dt>Expired</dt><dd>{summary.expired}</dd></div>
        <div><dt>Achievement rate</dt><dd>{summary.rate === null ? '—' : `${summary.rate}%`}</dd></div>
      </dl>
      {summary.rate !== null && <>
        <label className="certification-progress">Achievement progress
          <progress value={summary.achieved} max={summary.total}>{summary.rate}%</progress>
          <span>{summary.achieved} of {summary.total} achieved</span>
        </label>
        <figure className="academic-chart certification-chart">
          <figcaption>Certification status distribution</figcaption>
          <ul className="chart-bars">
            {([[certificationLabels.planned, summary.planned], [certificationLabels['in-progress'], summary.inProgress],
              [certificationLabels.achieved, summary.achieved]] as const).map(([label, count]) => <li className="chart-column" key={label}>
              <ChartBar percentage={count * 100 / summary.total} label={String(count)} />
              <span className="chart-month">{label}<span className="sr-only"> {count}</span></span>
            </li>)}
          </ul>
        </figure>
      </>}
    </Panel>
    <Panel title="Certification records">
      <div className="filter-bar">
        <label>Search certifications<input ref={search} type="search" value={filters.search} onChange={e => set('search', e.target.value)} /></label>
        {apprentices && <label>Apprentice<select value={filters.apprentice} onChange={e => set('apprentice', e.target.value)}>
          <option value="">All apprentices</option>
          {apprentices.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
        </select></label>}
        <label>Provider<select value={filters.provider} onChange={e => set('provider', e.target.value)}>
          <option value="">All providers</option>{providers.map(provider => <option key={provider}>{provider}</option>)}
        </select></label>
        <label>Certification status<select value={filters.status} onChange={e => set('status', e.target.value)}>
          <option value="">All statuses</option>
          {Object.entries(certificationLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
        <label>Expiry status<select value={filters.expiry} onChange={e => set('expiry', e.target.value)}>
          <option value="">All expiry statuses</option>
          {Object.entries(expiryLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
        <label>Expiring from<input type="date" value={filters.from} onChange={e => set('from', e.target.value)} /></label>
        <label>Expiring through<input type="date" value={filters.to} onChange={e => set('to', e.target.value)} /></label>
        <button type="button" className="secondary-button" onClick={() => setFilters(clear)}>Clear filters</button>
      </div>
      {badRange && <p className="field-error" role="alert">The end date must be on or after the start date.</p>}
      <RecordTable<Row> label="Certifications" rows={rows} columns={[
        { title: 'Certification', sort: sortBy('name'), cell: row => <button type="button" className="text-link" onClick={event => details(row, event)}>{row.name}</button> },
        ...(apprentices ? [{ title: 'Apprentice', sort: sortBy('apprenticeName'), cell: (row: Row) => row.apprenticeName ?? '—' }] : []),
        { title: 'Provider', sort: sortBy('provider'), cell: row => row.provider },
        { title: 'Status', sort: sortBy('statusLabel'), cell: row => <Status tone={row.status === 'achieved' ? 'green' : 'neutral'}>{row.statusLabel}</Status> },
        { title: 'Target date', sort: sortBy('targetOn'), cell: row => day(row.targetOn) },
        { title: 'Achieved on', sort: sortBy('achievedOn'), cell: row => day(row.achievedOn) },
        { title: 'Expiry date', sort: sortBy('expiresOn'), cell: row => day(row.expiresOn) },
        { title: 'Expiry status', sort: sortBy('expiryLabel'), cell: row => <ExpiryStatus row={row} today={today} /> },
      ]} empty={records.length ? 'No certifications match these filters.' : 'No certifications have been recorded.'} />
    </Panel>
    {selected && <Panel title={selected.name} headingRef={heading}>
      <dl className="profile-details">
        {apprentices && <div><dt>Apprentice</dt><dd>{names.get(selected.apprenticeId) ?? '—'}</dd></div>}
        <div><dt>Provider</dt><dd>{selected.provider}</dd></div>
        <div><dt>Certification status</dt><dd>{certificationLabels[selected.status]}</dd></div>
        <div><dt>Target date</dt><dd>{day(selected.targetOn)} {certificationTarget(selected, today)}</dd></div>
        <div><dt>Achieved on</dt><dd>{day(selected.achievedOn)}</dd></div>
        <div><dt>Expiry date</dt><dd>{day(selected.expiresOn)}</dd></div>
        <div><dt>Expiry status</dt><dd><ExpiryStatus row={selected} today={today} /></dd></div>
      </dl>
      <div className="admin-actions">
        {onEdit && selected.active && selected.revision && <>
          <button className="secondary-button" type="button" onClick={() => onEdit(selected)}>Edit certification</button>
          {selected.status !== 'achieved' && <button className="primary-button" type="button" onClick={() => onEdit(selected, true)}>Record achievement</button>}
        </>}
        <button className="secondary-button" type="button" onClick={closeDetails}>Close certification details</button>
      </div>
    </Panel>}
    <Panel title="Certification targets">
      {targets.length ? <ul className="record-list">{targets.map(row => <li key={row.id} className="record-row">
        <div className="record-copy"><button type="button" className="text-link" onClick={event => details(row, event)}>{row.name}</button>
          <p>{day(row.targetOn)}{row.apprenticeName && ` · ${row.apprenticeName}`}</p></div>
        <Status tone={certificationTarget(row, today) === 'Overdue target' ? 'red' : 'neutral'}>{certificationTarget(row, today)}</Status>
      </li>)}</ul> : <p className="empty-copy">No open targets match these filters.</p>}
    </Panel>
    <Panel title="Upcoming expiry dates">
      {renewals.length ? <ul className="record-list">{renewals.map(row => <li key={row.id} className="record-row">
        <div className="record-copy"><button type="button" className="text-link" onClick={event => details(row, event)}>{row.name}</button>
          <p>{day(row.expiresOn)}{row.apprenticeName && ` · ${row.apprenticeName}`}</p></div>
        <ExpiryStatus row={row} today={today} />
      </li>)}</ul> : <p className="empty-copy">No upcoming expiry dates match these filters.</p>}
    </Panel>
  </div>
}

function ExpiryStatus({ row, today }: { row: CertificationDetails; today: string }) {
  const expiry = certificationExpiry(row, today)
  return <Status tone={expiry === 'expired' ? 'red' : expiry === 'expiring' ? 'amber' : 'neutral'}>{expiryLabels[expiry]}</Status>
}
