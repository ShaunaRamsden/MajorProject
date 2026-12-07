import type { ApprenticeProgress } from '../models/progress'
import { formatDate, ukToday } from '../utils/dates'
import { milestoneStatus, summariseProgress } from '../utils/progress'
import { AcademicChart } from './AcademicChart'
import { Panel } from './Panel'
import { RecordTable } from './RecordTable'
import { MilestoneStatus } from './Status'

export function ApprenticeProgressOverview({ progress, includeChart = false }: { progress: ApprenticeProgress; includeChart?: boolean }) {
  const today = ukToday()
  const summary = summariseProgress(progress, today)
  return (
    <>
      <Panel title="Progress summary">
        <dl className="profile-details">
          <div><dt>Academic average</dt><dd>{summary.average === null ? 'No marked assessments' : `${summary.average}% across ${progress.academicRecords.length} marked assessments`}</dd></div>
          <div><dt>Certifications achieved</dt><dd>{summary.achieved} of {progress.certifications.length}</dd></div>
          <div><dt>Upcoming milestones</dt><dd>{summary.due} due in the next 14 days</dd></div>
          <div><dt>Overdue milestones</dt><dd>{summary.overdue}</dd></div>
          <div><dt>Skills and KSBs evidenced</dt><dd>{summary.evidenced} of {progress.apprenticeSkills.length}</dd></div>
        </dl>
      </Panel>
      <Panel title="Open milestones">
        <RecordTable label="Open milestones" rows={summary.openMilestones} columns={[
          { title: 'Milestone', cell: (row) => row.title },
          { title: 'Due date', cell: (row) => <time dateTime={row.dueOn}>{formatDate(row.dueOn)}</time> },
          { title: 'Status', cell: (row) => <MilestoneStatus status={milestoneStatus(row, today)} /> },
        ]} empty="No open milestones." />
      </Panel>
      <Panel title="Progress reviews">
        <RecordTable label="Progress reviews" rows={progress.reviews} columns={[
          { title: 'Review', cell: (row) => row.title },
          { title: 'Reviewer', cell: (row) => row.reviewer },
          { title: 'Scheduled date', cell: (row) => <time dateTime={row.scheduledOn}>{formatDate(row.scheduledOn)}</time> },
          { title: 'Status', cell: (row) => row.status === 'complete' ? 'Complete' : 'Scheduled' },
        ]} empty="No progress reviews have been recorded." />
      </Panel>
      {includeChart && <Panel title="Academic performance" description="Latest marked assessments">
        <AcademicChart records={progress.academicRecords} />
      </Panel>}
    </>
  )
}
