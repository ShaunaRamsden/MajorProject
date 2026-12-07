import { PageHeading } from '../components/PageHeading'
import { MilestoneWorkspace } from '../components/MilestoneWorkspace'
import type { ApprenticeProgress } from '../models/progress'

export function Deadlines({ progress, today }: { progress: ApprenticeProgress; today: string }) {
  return <>
    <PageHeading title="Deadlines & milestones" description="Check due dates and track which milestones need attention." />
    <MilestoneWorkspace records={progress.milestones} today={today} />
  </>
}
