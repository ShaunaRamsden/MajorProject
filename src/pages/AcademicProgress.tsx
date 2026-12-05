import { useState } from 'react'
import { AcademicChart } from '../components/AcademicChart'
import { PageHeading } from '../components/PageHeading'
import { Panel } from '../components/Panel'
import { RecordTable } from '../components/RecordTable'
import type { ApprenticeProgress } from '../models/progress'
import { formatDate } from '../utils/dates'
import { averageMark } from '../utils/progress'

export function AcademicProgress({ progress }: { progress: ApprenticeProgress }) {
  const [query, setQuery] = useState('')
  const { academicRecords } = progress
  const term = query.toLocaleLowerCase('en-GB').trim()
  const filtered = academicRecords
    .filter(({ module, assessment }) => `${module} ${assessment}`.toLocaleLowerCase('en-GB').includes(term))
    .sort((first, second) => second.markedOn.localeCompare(first.markedOn))
  const average = averageMark(academicRecords)

  return (
    <>
      <PageHeading title="Academic progress" description="Review assessment marks and how they have changed over time." />
      <div className="page-stack">
        <Panel title="Academic performance" description={average === null
          ? 'No marks available' : `Unweighted average of ${average}% across ${academicRecords.length} marked assessments`}>
          <AcademicChart records={academicRecords} />
        </Panel>
        <Panel title="Assessment records">
          <div className="filter-bar">
            <label htmlFor="assessment-search">Search assessments
              <input id="assessment-search" type="search" value={query}
                placeholder="Module or assessment" onChange={(event) => setQuery(event.target.value)} />
            </label>
          </div>
          <RecordTable label="Assessment records" rows={filtered} columns={[
            { title: 'Assessment', cell: (row) => row.assessment },
            { title: 'Module', cell: (row) => row.module },
            { title: 'Marked on', cell: (row) => <time dateTime={row.markedOn}>{formatDate(row.markedOn)}</time> },
            { title: 'Mark', cell: (row) => `${row.mark}%` },
          ]} empty={term ? 'No assessments match your search.' : 'No assessment marks have been recorded.'} />
        </Panel>
      </div>
    </>
  )
}
