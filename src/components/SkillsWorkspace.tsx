import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { Link } from 'react-router-dom'
import { ChartBar } from './ChartBar'
import { Panel } from './Panel'
import { RecordTable } from './RecordTable'
import { Status } from './Status'
import { evidenceByKind, evidenceCoverage, evidenceLabels, skillKinds } from '../utils/skills'
import { formatDate } from '../utils/dates'
import type { CatalogueSkill, SkillAssignment, SkillsSnapshot } from '../services/skillsAdministration'

const initialFilters = { search: '', apprentice: '', kind: '', stage: '' }
type Row = SkillAssignment & { skill?: CatalogueSkill; apprenticeName?: string }
type SortKey = 'skill' | 'apprentice' | 'kind' | 'stage' | 'updatedOn'
const matrixPageSize = 8

export function SkillsWorkspace({ skills, assignments, apprentices, manager = false, onUpdate }: {
  skills: readonly CatalogueSkill[]
  assignments: readonly SkillAssignment[]
  apprentices?: SkillsSnapshot['apprentices']
  manager?: boolean
  onUpdate?: (assignment: SkillAssignment) => void
}) {
  const [filters, setFilters] = useState(initialFilters)
  const [sort, setSort] = useState<{ key: SortKey; ascending: boolean }>({ key: 'skill', ascending: true })
  const [selected, setSelected] = useState<string>()
  const [matrix, setMatrix] = useState(false)
  const [matrixPage, setMatrixPage] = useState(0)
  const heading = useRef<HTMLHeadingElement>(null)
  const openedBy = useRef<HTMLButtonElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const bySkill = new Map(skills.map(skill => [skill.id, skill]))
  const names = new Map(apprentices?.map(row => [row.id, row.name]))
  const summary = evidenceCoverage(assignments)
  const categories = evidenceByKind(assignments, skills)
  const term = filters.search.trim().toLocaleLowerCase('en-GB')
  const toRow = (row: SkillAssignment): Row => ({ ...row, skill: bySkill.get(row.skillId), apprenticeName: names.get(row.apprenticeId) })
  const rows = assignments.map(toRow)
    .filter(row => (!filters.apprentice || filters.apprentice === row.apprenticeId) && (!filters.stage || filters.stage === row.stage)
      && (!filters.kind || filters.kind === (row.skill?.kind ?? 'Catalogue unavailable'))
      && `${row.skill?.name ?? 'Catalogue entry unavailable'} ${row.skill?.reference ?? ''} ${row.apprenticeName ?? ''}`.toLocaleLowerCase('en-GB').includes(term))
    .sort((a, b) => {
      const value = (row: Row) => ({
        skill: row.skill?.name ?? '', apprentice: row.apprenticeName ?? '', kind: row.skill?.kind ?? '',
        stage: evidenceLabels[row.stage], updatedOn: row.updatedOn,
      })[sort.key]
      return value(a).localeCompare(value(b), 'en-GB') * (sort.ascending ? 1 : -1)
    })
  const selectedRecord = assignments.find(row => row.id === selected)
  const detail = selectedRecord && toRow(selectedRecord)
  const matrixSkills = [...new Map(rows.map(row => [row.skillId, row])).values()]
    .sort((a, b) => (a.skill?.name ?? '').localeCompare(b.skill?.name ?? '', 'en-GB') || a.skillId.localeCompare(b.skillId))
  const matrixPages = Math.ceil(matrixSkills.length / matrixPageSize)
  const page = Math.min(matrixPage, Math.max(0, matrixPages - 1))
  const matrixColumns = matrixSkills.slice(page * matrixPageSize, (page + 1) * matrixPageSize)
  const pairs = new Map(assignments.map(row => [`${row.apprenticeId}/${row.skillId}`, row]))
  const byApprentice = new Map<string, SkillAssignment[]>()
  for (const row of assignments) {
    const entries = byApprentice.get(row.apprenticeId) ?? []
    entries.push(row)
    byApprentice.set(row.apprenticeId, entries)
  }
  const visibleApprentices = (apprentices ?? []).filter(row => !filters.apprentice || row.id === filters.apprentice)
  const setFilter = (key: keyof typeof initialFilters, value: string) => {
    setMatrixPage(0)
    setFilters(previous => ({ ...previous, [key]: value }))
  }
  const sortBy = (key: SortKey) => ({
    direction: sort.key === key ? (sort.ascending ? 'ascending' : 'descending') as 'ascending' | 'descending' : undefined,
    onClick: () => setSort(previous => ({ key, ascending: previous.key !== key || !previous.ascending })),
  })
  useEffect(() => { if (selected) heading.current?.focus() }, [selected])

  function showDetails(row: Row, event: MouseEvent<HTMLButtonElement>) {
    openedBy.current = event.currentTarget
    if (row.id === selected) heading.current?.focus()
    setSelected(row.id)
  }

  return <div className="page-stack">
    <Panel title="Evidence coverage" description="Coverage is the share of assigned skills at the Evidenced stage. Formal competency assessment is separate.">
      <dl className="profile-details">
        <div><dt>Total assigned skills</dt><dd>{summary.assigned}</dd></div>
        <div><dt>Evidenced</dt><dd>{summary.evidenced}</dd></div>
        <div><dt>Developing</dt><dd>{summary.developing}</dd></div>
        <div><dt>Planned</dt><dd>{summary.planned}</dd></div>
        <div><dt>Not yet evidenced</dt><dd>{summary.gap}</dd></div>
        <div><dt>Evidence coverage</dt><dd>{summary.rate === null ? '—' : `${summary.rate}%`}</dd></div>
      </dl>
      {summary.rate !== null && <label className="certification-progress">Evidence progress
        <progress value={summary.evidenced} max={summary.assigned}>{summary.rate}%</progress>
        <span>{summary.evidenced} of {summary.assigned} assigned skills evidenced</span>
      </label>}
      <p className="empty-copy">Official KSB coverage is unavailable because standard and version mappings are unverified.</p>
      {summary.assigned > 0 && <figure className="academic-chart skill-coverage-chart">
        <figcaption>Evidence coverage by catalogue classification</figcaption>
        <ul className="chart-bars">
          {categories.filter(row => row.assigned > 0).map(row => <li className="chart-column" key={row.kind}>
            <ChartBar percentage={row.rate ?? 0} label={`${row.rate}%`} />
            <span className="chart-month">{row.kind} <span className="skill-chart-count">{row.evidenced} of {row.assigned}</span></span>
          </li>)}
        </ul>
      </figure>}
    </Panel>
    {apprentices && <Panel title="Evidence coverage by apprentice">
      <RecordTable label="Evidence coverage by apprentice" rows={visibleApprentices.map(row => ({
        ...row, summary: evidenceCoverage(byApprentice.get(row.id) ?? []),
      }))} columns={[
        { title: 'Apprentice', cell: row => manager ? <Link className="text-link" to={`/manager/apprentices/${row.id}/skills`}>{row.name}</Link> : row.name },
        { title: 'Assigned', cell: row => row.summary.assigned },
        { title: 'Developing', cell: row => row.summary.developing },
        { title: 'Evidenced', cell: row => row.summary.evidenced },
        { title: 'Not yet evidenced', cell: row => row.summary.gap },
        { title: 'Coverage', cell: row => row.summary.rate === null ? '—' : `${row.summary.rate}%` },
      ]} empty="No apprentice profiles are available." />
    </Panel>}
    <Panel title="Assigned skills">
      <div className="filter-bar">
        <label>Search assigned skills<input ref={search} type="search" value={filters.search} onChange={e => setFilter('search', e.target.value)} /></label>
        {apprentices && <label>Apprentice<select value={filters.apprentice} onChange={e => setFilter('apprentice', e.target.value)}>
          <option value="">All apprentices</option>{apprentices.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
        </select></label>}
        <label>Classification<select value={filters.kind} onChange={e => setFilter('kind', e.target.value)}>
          <option value="">All classifications</option>{skillKinds.map(kind => <option key={kind}>{kind}</option>)}
          {categories.some(row => row.kind === 'Catalogue unavailable' && row.assigned) && <option>Catalogue unavailable</option>}
        </select></label>
        <label>Evidence stage<select value={filters.stage} onChange={e => setFilter('stage', e.target.value)}>
          <option value="">All stages</option>{Object.entries(evidenceLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
        <button className="secondary-button" type="button" onClick={() => { setFilters(initialFilters); setMatrixPage(0) }}>Clear filters</button>
      </div>
      <RecordTable<Row> label="Skills records" rows={rows} columns={[
        { title: 'Skill', sort: sortBy('skill'), cell: row => <button className="text-link" type="button" onClick={e => showDetails(row, e)}>{row.skill?.name ?? 'Catalogue entry unavailable'}</button> },
        ...(apprentices ? [{ title: 'Apprentice', sort: sortBy('apprentice'), cell: (row: Row) => row.apprenticeName ?? '—' }] : []),
        { title: 'Classification', sort: sortBy('kind'), cell: row => row.skill?.kind ?? 'Unavailable' },
        { title: 'Evidence stage', sort: sortBy('stage'), cell: row => <EvidenceStatus row={row} /> },
        { title: 'Stage updated', sort: sortBy('updatedOn'), cell: row => <time dateTime={row.updatedOn}>{formatDate(row.updatedOn)}</time> },
      ]} empty={assignments.length ? 'No assignments match these filters.' : 'No skills have been assigned.'} />
    </Panel>
    {detail && <Panel title={detail.skill?.name ?? 'Catalogue entry unavailable'} headingRef={heading}>
      {detail.skill?.description && <p className="skill-description">{detail.skill.description}</p>}
      <dl className="profile-details">
        {apprentices && <div><dt>Apprentice</dt><dd>{detail.apprenticeName ?? '—'}</dd></div>}
        <div><dt>Catalogue reference</dt><dd>{detail.skill?.reference ?? 'Unavailable'}</dd></div>
        <div><dt>Classification</dt><dd>{detail.skill?.kind ?? 'Unavailable'}</dd></div>
        <div><dt>Latest evidence stage</dt><dd><EvidenceStatus row={detail} /></dd></div>
        <div><dt>Stage updated</dt><dd><time dateTime={detail.updatedOn}>{formatDate(detail.updatedOn)}</time></dd></div>
      </dl>
      <div className="admin-actions">
        {onUpdate && detail.active && detail.revision && <button className="primary-button" type="button" onClick={() => onUpdate(detail)}>Update evidence stage</button>}
        <button className="secondary-button" type="button" onClick={() => {
          setSelected(undefined)
          if (openedBy.current?.isConnected) openedBy.current.focus()
          else search.current?.focus()
        }}>Close skill details</button>
      </div>
    </Panel>}
    <Panel title="Skills requiring further evidence">
      <RecordTable<Row> label="Skills requiring further evidence" rows={rows.filter(row => row.stage !== 'evidenced')} columns={[
        { title: 'Skill', cell: row => <button className="text-link" type="button" onClick={event => showDetails(row, event)}>{row.skill?.name ?? 'Catalogue entry unavailable'}</button> },
        ...(apprentices ? [{ title: 'Apprentice', cell: (row: Row) => row.apprenticeName ?? '—' }] : []),
        { title: 'Evidence stage', cell: row => <EvidenceStatus row={row} /> },
      ]} empty="No assigned skills requiring further evidence match these filters." />
    </Panel>
    {apprentices && <Panel title="Cohort evidence matrix" description="Columns match the assignment filters. Cells show the recorded stage for each apprentice and skill.">
      <button className="secondary-button" type="button" aria-expanded={matrix} onClick={() => setMatrix(current => !current)}>
        {matrix ? 'Hide evidence matrix' : 'Show evidence matrix'}
      </button>
      {matrix && (matrixColumns.length ? <>
        <div className="admin-actions">
          <button type="button" className="secondary-button" disabled={page === 0} onClick={() => setMatrixPage(page - 1)}>Previous skills</button>
          <p role="status">Skills page {page + 1} of {matrixPages}</p>
          <button type="button" className="secondary-button" disabled={page + 1 >= matrixPages} onClick={() => setMatrixPage(page + 1)}>Next skills</button>
        </div>
        <RecordTable label="Cohort evidence matrix" rows={visibleApprentices} columns={[
          { title: 'Apprentice', cell: row => row.name },
          ...matrixColumns.map(column => ({
            title: column.skill?.reference ? `${column.skill.name} (${column.skill.reference})` : column.skill?.name ?? 'Catalogue entry unavailable',
            key: column.skillId,
            cell: (row: { id: string }) => {
              const entry = pairs.get(`${row.id}/${column.skillId}`)
              return entry ? <EvidenceStatus row={entry} /> : 'Not assigned'
            },
          })),
        ]} empty="No apprentice profiles are available." />
      </> : <p className="empty-copy" role="status">No assigned skills match these filters.</p>)}
    </Panel>}
  </div>
}

function EvidenceStatus({ row }: { row: Pick<SkillAssignment, 'stage'> }) {
  return <Status tone={row.stage === 'evidenced' ? 'green' : row.stage === 'developing' ? 'amber' : 'neutral'}>{evidenceLabels[row.stage]}</Status>
}
