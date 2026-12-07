import type { Milestone } from '../models/progress'
import { milestoneStatus } from '../utils/milestones'
import { MilestoneStatus } from './Status'
import { ScheduleCalendar } from './ScheduleCalendar'

export function MilestoneCalendar({ records, today, onDetails }: {
  records: readonly Milestone[]; today: string; onDetails: (id: string, trigger: HTMLButtonElement) => void
}) {
  return <ScheduleCalendar records={records} today={today} onDetails={onDetails} getDate={row => row.dueOn}
    renderStatus={row => <MilestoneStatus status={milestoneStatus(row, today)} />}
    singular="milestone" plural="milestones" dateKey="Milestones due on this date" />
}
