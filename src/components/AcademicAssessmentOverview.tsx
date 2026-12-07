import { formatDate, ukToday } from '../utils/dates'
import { RecordTable } from './RecordTable'
import { useState } from 'react'
import type { AcademicRecord } from '../models/progress'
import { academicSummary, hasDatedMark } from '../utils/progress'
import { AcademicChart } from './AcademicChart'
import { AssessmentDirectory } from './AssessmentDirectory'
import { Panel } from './Panel'

export const averageMethod = 'The average gives each numeric mark equal weight and rounds to the nearest whole percentage. It includes zero marks and excludes unmarked assessments.'

export function AcademicAssessmentOverview({ records, manager = false }: {
  records: readonly AcademicRecord[]
  manager?: boolean
}) {
  const [module, setModule] = useState('')
  const summary = academicSummary(records)
  const today = ukToday()
  const upcoming = records.flatMap((record) => {
    const date = record.submissionDueOn
    return date && !record.submittedOn && date >= today ? [{ ...record, date }] : []
  }).sort((first, second) => first.date.localeCompare(second.date))
  const byModule = new Map<string, AcademicRecord[]>()
  for (const record of records.filter(hasDatedMark)) {
    const entries = byModule.get(record.module) ?? []
    entries.push(record)
    byModule.set(record.module, entries)
  }
  const comparable = [...byModule].filter(([, entries]) =>
    new Set(entries.map((record) => record.markedOn)).size >= 2,
  ).map(([name]) => name).sort((a, b) => a.localeCompare(b, 'en-GB'))
  const selected = comparable.includes(module) ? module : comparable[0]

  return (
    <>
      <Panel title="Academic performance" description={summary.average === null
        ? 'No marked assessments' : `Individual average of ${summary.average}% across ${summary.marked} marked assessments`}>
        <p>{averageMethod}</p>
        <dl className="profile-details">
          <div><dt>Marked assessments</dt><dd>{summary.marked}</dd></div>
          <div><dt>Unmarked assessments</dt><dd>{summary.pending}</dd></div>
        </dl>
        {selected ? (
          <>
            <div className="filter-bar">
              <label>Module trend
                <select value={selected} onChange={(event) => setModule(event.target.value)}>
                  {comparable.map((name) => <option key={name}>{name}</option>)}
                </select>
              </label>
            </div>
            <AcademicChart records={byModule.get(selected) ?? []} />
            <p className="empty-copy">Marks are grouped by module and shown by marking date. Assessment difficulty can vary.</p>
          </>
        ) : <p className="empty-copy">A module trend needs marks on at least two different dates.</p>}
        {manager && <p><strong>Marking to review</strong>{' '}
          {summary.pending ? `${summary.pending} ${summary.pending === 1 ? 'assessment has' : 'assessments have'} no recorded mark. Check progress with the apprentice.`
            : 'Every available assessment has a recorded mark.'}</p>}
      </Panel>
      <Panel title="Upcoming submission deadlines">
        {upcoming.length ? <RecordTable label="Upcoming submission deadlines" rows={upcoming} columns={[
          { title: 'Assessment', cell: (row) => row.assessment },
          { title: 'Module', cell: (row) => row.module },
          { title: 'Due date', cell: (row) => <time dateTime={row.date}>{formatDate(row.date)}</time> },
        ]} empty="No upcoming assessment submission deadlines are recorded." /> :
          <p className="empty-copy">No upcoming assessment submission deadlines are recorded.</p>}
      </Panel>
      <Panel title="Assessment records">
        <AssessmentDirectory records={records} />
      </Panel>
    </>
  )
}
