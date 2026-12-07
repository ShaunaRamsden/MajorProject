import type { AcademicRecord, ApprenticeProgress, Milestone, MilestoneState } from '../models/progress'
import { shiftDays } from './dates'

export function academicSummary(records: readonly Pick<AcademicRecord, 'mark'>[]) {
  let total = 0
  let marked = 0
  for (const { mark } of records) {
    if (mark === null) continue
    total += mark
    marked++
  }
  return { marked, pending: records.length - marked, average: marked ? Math.round(total / marked) : null }
}

export function averageMark(records: readonly Pick<AcademicRecord, 'mark'>[]) {
  return academicSummary(records).average
}

export function hasDatedMark(record: AcademicRecord): record is AcademicRecord & { mark: number; markedOn: string } {
  return record.mark !== null && record.markedOn !== null
}

export function milestoneStatus(milestone: Pick<Milestone, 'dueOn' | 'completedOn'>, today: string): MilestoneState {
  if (milestone.completedOn) return 'Complete'
  if (milestone.dueOn < today) return 'Overdue'
  return 'Upcoming'
}

export function summariseProgress(progress: ApprenticeProgress, today: string) {
  const open = progress.milestones.filter((milestone) => milestone.completedOn === null)
  const windowEnd = shiftDays(today, 14)
  return {
    ...academicSummary(progress.academicRecords),
    achieved: progress.certifications.filter((item) => item.status === 'achieved').length,
    evidenced: progress.apprenticeSkills.filter((item) => item.stage === 'evidenced').length,
    due: open.filter((item) => item.dueOn >= today && item.dueOn < windowEnd).length,
    overdue: open.filter((item) => item.dueOn < today).length,
    openMilestones: open.sort((first, second) => first.dueOn.localeCompare(second.dueOn)),
    upcomingReviews: progress.reviews
      .filter((review) => review.status === 'scheduled' && review.scheduledOn >= today)
      .sort((first, second) => first.scheduledOn.localeCompare(second.scheduledOn)),
  }
}

export function recentActivity(progress: ApprenticeProgress) {
  return [
    ...progress.academicRecords.filter(hasDatedMark).map((item) => ({
      id: item.id, title: `${item.assessment} marked`, detail: item.module, date: item.markedOn,
    })),
    ...progress.milestones.flatMap((item) => item.completedOn ? [{
      id: item.id, title: item.title, detail: 'Milestone completed', date: item.completedOn,
    }] : []),
    ...progress.apprenticeSkills.filter((item) => item.stage === 'evidenced').map((item) => ({
      id: item.id,
      title: progress.skills.find((skill) => skill.id === item.skillId)?.name ?? 'Skill evidence',
      detail: 'Skill evidenced',
      date: item.updatedOn,
    })),
  ].sort((first, second) => second.date.localeCompare(first.date)).slice(0, 3)
}
