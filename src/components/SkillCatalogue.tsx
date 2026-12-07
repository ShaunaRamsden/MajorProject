import { useEffect, useRef, useState } from 'react'
import { Panel } from './Panel'
import { RecordTable } from './RecordTable'
import { skillKinds } from '../utils/skills'
import type { CatalogueSkill, SkillAssignment } from '../services/skillsAdministration'

type Row = CatalogueSkill & { assigned: number }
type SortKey = 'name' | 'kind' | 'reference' | 'assigned'

export function SkillCatalogue({ skills, assignments, onEdit }: {
  skills: readonly CatalogueSkill[]
  assignments: readonly SkillAssignment[]
  onEdit?: (row: CatalogueSkill) => void
}) {
  const [search, setSearch] = useState('')
  const [kind, setKind] = useState('')
  const [sort, setSort] = useState<{ field: SortKey; ascending: boolean }>({ field: 'name', ascending: true })
  const [selected, setSelected] = useState<string>()
  const heading = useRef<HTMLHeadingElement>(null)
  const opener = useRef<HTMLButtonElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const assigned = new Map<string, Set<string>>()
  for (const row of assignments) {
    const ids = assigned.get(row.skillId) ?? new Set<string>()
    ids.add(row.apprenticeId)
    assigned.set(row.skillId, ids)
  }
  const query = search.trim().toLocaleLowerCase('en-GB')
  const rows: Row[] = skills.map(row => ({ ...row, assigned: assigned.get(row.id)?.size ?? 0 }))
    .filter(row => (!kind || row.kind === kind) &&
      `${row.name} ${row.reference ?? ''} ${row.description ?? ''}`.toLocaleLowerCase('en-GB').includes(query))
    .sort((a, b) => (sort.field === 'assigned' ? a.assigned - b.assigned :
      (a[sort.field] ?? '').localeCompare(b[sort.field] ?? '', 'en-GB')) * (sort.ascending ? 1 : -1))
  const detail = skills.find(row => row.id === selected)
  const sortBy = (field: SortKey) => ({
    direction: sort.field === field ? (sort.ascending ? 'ascending' : 'descending') as 'ascending' | 'descending' : undefined,
    onClick: () => setSort(previous => ({ field, ascending: field !== previous.field || !previous.ascending })),
  })
  useEffect(() => { if (selected) heading.current?.focus() }, [selected])

  return <>
    <Panel title="Skills catalogue" description="Assigned apprentice counts use the records you can access.">
      <div className="filter-bar">
        <label>Search catalogue<input ref={searchInput} type="search" value={search} onChange={event => setSearch(event.target.value)} /></label>
        <label>Classification<select value={kind} onChange={event => setKind(event.target.value)}>
          <option value="">All classifications</option>{skillKinds.map(item => <option key={item}>{item}</option>)}
        </select></label>
        <button type="button" className="secondary-button" onClick={() => { setSearch(''); setKind('') }}>Clear catalogue filters</button>
      </div>
      <RecordTable<Row> label="Skills catalogue" rows={rows} columns={[
        { title: 'Skill', sort: sortBy('name'), cell: row => <button type="button" className="text-link" onClick={event => {
          opener.current = event.currentTarget
          if (row.id === selected) heading.current?.focus()
          setSelected(row.id)
        }}>{row.name}</button> },
        { title: 'Reference', sort: sortBy('reference'), cell: row => row.reference ?? 'Unavailable' },
        { title: 'Classification', sort: sortBy('kind'), cell: row => row.kind },
        { title: 'Assigned apprentices', sort: sortBy('assigned'), cell: row => row.assigned },
      ]} empty={skills.length ? 'No catalogue skills match these filters.' : 'The catalogue has no skills.'} />
    </Panel>
    {detail && <Panel title={detail.name} headingRef={heading}>
      <dl className="profile-details">
        <div><dt>Catalogue reference</dt><dd>{detail.reference ?? 'Unavailable'}</dd></div>
        <div><dt>Classification</dt><dd>{detail.kind}</dd></div>
        <div><dt>Assigned apprentices</dt><dd>{assigned.get(detail.id)?.size ?? 0}</dd></div>
      </dl>
      <p className="skill-description">{detail.description || 'No catalogue description recorded.'}</p>
      <div className="admin-actions">
        {onEdit && detail.active && detail.revision && <button type="button" className="primary-button" onClick={() => onEdit(detail)}>Edit catalogue skill</button>}
        <button type="button" className="secondary-button" onClick={() => {
          setSelected(undefined)
          if (opener.current?.isConnected) opener.current.focus()
          else searchInput.current?.focus()
        }}>Close catalogue details</button>
      </div>
    </Panel>}
  </>
}
