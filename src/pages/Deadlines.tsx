import { useState } from 'react'
import { PageHeading } from '../components/PageHeading'
import { Panel } from '../components/Panel'
import { RecordTable } from '../components/RecordTable'
import { MilestoneStatus } from '../components/Status'
import type { ApprenticeProgress } from '../models/progress'
import { formatDate } from '../utils/dates'
import { milestoneStatus, summariseProgress } from '../utils/progress'

export function Deadlines({ progress, today }: { progress: ApprenticeProgress; today: string }) {
  const [filter, setFilter] = useState('All')
  const milestones = progress.milestones
    .map((milestone) => ({ ...milestone, status: milestoneStatus(milestone, today) }))
    .filter((milestone) => filter === 'All' || filter === milestone.status)
    .sort((first, second) => first.dueOn.localeCompare(second.dueOn))
  const { overdue, due } = summariseProgress(progress, today)

  return (
    <>
      <PageHeading title="Deadlines & milestones" description="Check due dates and track which milestones need attention." />
      <Panel title="Milestones" description={`${overdue} overdue · ${due} due in the next 14 days`}>
        <div className="filter-bar">
          <label htmlFor="milestone-status">Filter by status
            <select id="milestone-status" value={filter} onChange={(event) => setFilter(event.target.value)}>
              <option value="All">All statuses</option>
              <option>Overdue</option>
              <option>Upcoming</option>
              <option>Complete</option>
            </select>
          </label>
        </div>
        <RecordTable label="Milestones" rows={milestones} columns={[
          { title: 'Milestone', cell: (row) => row.title },
          { title: 'Category', cell: (row) => row.category },
          { title: 'Due date', cell: (row) => <time dateTime={row.dueOn}>{formatDate(row.dueOn)}</time> },
          { title: 'Status', cell: (row) => <MilestoneStatus status={row.status} /> },
        ]} empty="No milestones match this status." />
      </Panel>
    </>
  )
}
