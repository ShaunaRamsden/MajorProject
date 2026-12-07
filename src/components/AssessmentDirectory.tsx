import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { AcademicRecord } from '../models/progress'
import { formatDate, ukToday } from '../utils/dates'
import { submissionStatus } from '../utils/assessmentSubmission'
import { RecordTable } from './RecordTable'
import { Status } from './Status'

type SortKey = 'assessment' | 'module' | 'academicYear' | 'markedOn' | 'mark' | 'status' | 'apprentice'
const blankFilters = { query: '', module: '', academicYear: '', status: '', apprentice: '' }
const collator = new Intl.Collator('en-GB', { numeric: true, sensitivity: 'base' })

export function AssessmentDirectory({ records, apprentices }: {
  records: readonly AcademicRecord[]
  apprentices?: readonly { id: string; name: string }[]
}) {
  const today = ukToday()
  const [filters, setFilters] = useState(blankFilters)
  const [sort, setSort] = useState<{ key: SortKey; direction: 'ascending' | 'descending' }>({ key: 'markedOn', direction: 'descending' })
  const names = new Map(apprentices?.map(({ id, name }) => [id, name]))
  const options = (values: readonly (string | null | undefined)[]) =>
    [...new Set(values.filter((value): value is string => Boolean(value)))].sort(collator.compare)
  const term = filters.query.trim().toLocaleLowerCase('en-GB')
  const status = (record: AcademicRecord) => record.mark === null ? 'Unmarked' : 'Marked'
  function sortValue(record: AcademicRecord) {
    if (sort.key === 'apprentice') return names.get(record.apprenticeId)
    if (sort.key === 'status') return status(record)
    return record[sort.key]
  }
  const rows = records.filter((record) =>
    `${record.module} ${record.assessment} ${names.get(record.apprenticeId) ?? ''}`.toLocaleLowerCase('en-GB').includes(term) &&
    (!filters.module || record.module === filters.module) &&
    (!filters.academicYear || (filters.academicYear === 'unreported' ? !record.academicYear : record.academicYear === filters.academicYear)) &&
    (!filters.status || status(record) === filters.status) &&
    (!filters.apprentice || record.apprenticeId === filters.apprentice),
  ).sort((first, second) => {
    const a = sortValue(first)
    const b = sortValue(second)
    if (a == null) return b == null ? collator.compare(first.assessment, second.assessment) : 1
    if (b == null) return -1
    const comparison = typeof a === 'number' && typeof b === 'number' ? a - b : collator.compare(String(a), String(b))
    return comparison * (sort.direction === 'ascending' ? 1 : -1) || collator.compare(first.assessment, second.assessment)
  })
  const sortBy = (key: SortKey) => ({
    direction: sort.key === key ? sort.direction : undefined,
    onClick: () => setSort({ key, direction: sort.key === key && sort.direction === 'ascending' ? 'descending' : 'ascending' }),
  })
  const set = (key: keyof typeof blankFilters, value: string) => setFilters((previous) => ({ ...previous, [key]: value }))
  const hasFilters = Object.values(filters).some(Boolean)

  return (
    <>
      <div className="filter-bar">
        <label>Search assessments
          <input type="search" value={filters.query} placeholder={apprentices ? 'Assessment, module or apprentice' : 'Module or assessment'}
            onChange={(event) => set('query', event.target.value)} />
        </label>
        {apprentices && <label>Apprentice
          <select value={filters.apprentice} onChange={(event) => set('apprentice', event.target.value)}>
            <option value="">All apprentices</option>
            {[...apprentices].sort((a, b) => collator.compare(a.name, b.name)).map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>}
        <label>Module
          <select value={filters.module} onChange={(event) => set('module', event.target.value)}>
            <option value="">All modules</option>
            {options(records.map((item) => item.module)).map((module) => <option key={module}>{module}</option>)}
          </select>
        </label>
        <label>Academic year
          <select value={filters.academicYear} onChange={(event) => set('academicYear', event.target.value)}>
            <option value="">All years</option>
            {options(records.map((item) => item.academicYear)).map((year) => <option key={year}>{year}</option>)}
            {records.some((record) => !record.academicYear) && <option value="unreported">Unreported year</option>}
          </select>
        </label>
        <label>Marking status
          <select value={filters.status} onChange={(event) => set('status', event.target.value)}>
            <option value="">All statuses</option>
            <option>Marked</option>
            <option>Unmarked</option>
          </select>
        </label>
        <button type="button" className="secondary-button" disabled={!hasFilters} onClick={() => setFilters(blankFilters)}>Clear filters</button>
      </div>
      {rows.length > 0 && <p className="empty-copy">{rows.length} of {records.length} assessments</p>}
      <RecordTable label="Assessment records" rows={rows} columns={[
        { title: 'Assessment', sort: sortBy('assessment'), cell: (row) => apprentices
          ? <Link to={`/admin/academic/${row.id}`} className="text-link">{row.assessment}</Link> : row.assessment },
        ...(apprentices ? [{ title: 'Apprentice', sort: sortBy('apprentice'), cell: (row: AcademicRecord) => names.get(row.apprenticeId) }] : []),
        { title: 'Module', sort: sortBy('module'), cell: (row) => row.module },
        { title: 'Academic year', sort: sortBy('academicYear'), cell: (row) => row.academicYear ?? '—' },
        { title: 'Status', sort: sortBy('status'), cell: (row) => <Status tone={row.mark === null ? 'neutral' : 'green'}>{status(row)}</Status> },
        { title: 'Submission deadline', cell: (row) => row.submissionDueOn
          ? <time dateTime={row.submissionDueOn}>{formatDate(row.submissionDueOn)}</time> : '—' },
        { title: 'Submission status', cell: (row) => {
          const submission = submissionStatus(row, today)
          return <Status tone={submission === 'Overdue' ? 'red' : submission === 'Submitted late' ? 'amber'
            : submission === 'Submitted' ? 'green' : 'neutral'}>{submission}</Status>
        } },
        { title: 'Marked on', sort: sortBy('markedOn'), cell: (row) => row.markedOn
          ? <time dateTime={row.markedOn}>{formatDate(row.markedOn)}</time> : '—' },
        { title: 'Mark', sort: sortBy('mark'), cell: (row) => row.mark === null ? '—' : `${row.mark}%` },
        { title: 'Attempt', cell: (row) => row.assessmentAttempt ?? '—' },
      ]} empty={hasFilters ? 'No assessments match your search.' : 'No assessment records are available.'} />
    </>
  )
}
