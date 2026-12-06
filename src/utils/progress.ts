import type { AcademicRecord, ApprenticeProgress, Milestone, MilestoneState } from '../models/progress'
import { shiftDays } from './dates'

export function averageMark(records: readonly Pick<AcademicRecord, 'mark'>[]) {
  if (!records.length) return null
  return Math.round(records.reduce((total, record) => total + record.mark, 0) / records.length)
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
    average: averageMark(progress.academicRecords),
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
    ...progress.academicRecords.map((item) => ({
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
