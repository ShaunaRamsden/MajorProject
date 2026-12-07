import { CertificationWorkspace } from '../components/CertificationWorkspace'
import { PageHeading } from '../components/PageHeading'
import { Panel } from '../components/Panel'
import { RecordTable } from '../components/RecordTable'
import { Status } from '../components/Status'
import type { ApprenticeProgress } from '../models/progress'
import { formatDate } from '../utils/dates'

type PageProps = { progress: ApprenticeProgress }

export function Certifications({ progress, today }: PageProps & { today: string }) {
  return <>
    <PageHeading title="Certifications" description="Review your achievements, targets and upcoming expiry dates." />
    <CertificationWorkspace records={progress.certifications} today={today} />
  </>
}

export function Skills({ progress }: PageProps) {
  const labels = { evidenced: 'Evidenced', developing: 'Developing', planned: 'Planned' }
  const skills = new Map(progress.skills.map((skill) => [skill.id, skill]))

  return (
    <>
      <PageHeading title="Skills & KSBs" description="Review progress against your knowledge, skills and behaviours." />
      <Panel title="Skills records">
        <RecordTable label="Skills and KSBs" rows={progress.apprenticeSkills} columns={[
          { title: 'Competency', cell: (row) => skills.get(row.skillId)?.name ?? 'Competency unavailable' },
          { title: 'Type', cell: (row) => skills.get(row.skillId)?.kind ?? '—' },
          { title: 'Stage', cell: (row) => <Status tone={row.stage === 'evidenced' ? 'green' : 'neutral'}>{labels[row.stage]}</Status> },
          { title: 'Updated', cell: (row) => <time dateTime={row.updatedOn}>{formatDate(row.updatedOn)}</time> },
        ]} empty="No skills progress has been recorded." />
      </Panel>
    </>
  )
}

export function Reviews({ progress }: PageProps) {
  const reviews = [...progress.reviews].sort((first, second) => second.scheduledOn.localeCompare(first.scheduledOn))

  return (
    <>
      <PageHeading title="Progress reviews" description="View scheduled and completed apprenticeship reviews." />
      <Panel title="Review schedule">
        <RecordTable label="Progress reviews" rows={reviews} columns={[
          { title: 'Review', cell: (row) => row.title },
          { title: 'Reviewer', cell: (row) => row.reviewer },
          { title: 'Date', cell: (row) => <time dateTime={row.scheduledOn}>{formatDate(row.scheduledOn)}</time> },
          { title: 'Status', cell: (row) => row.status === 'complete'
            ? <Status tone="green">Complete</Status> : <Status>Scheduled</Status> },
        ]} empty="No progress reviews have been recorded." />
      </Panel>
    </>
  )
}
