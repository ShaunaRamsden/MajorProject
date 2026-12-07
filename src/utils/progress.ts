import { reviewState } from './reviews'
import { evidenceCoverage } from './skills'
import type { AcademicRecord, ApprenticeProgress } from '../models/progress'
import { milestoneSummary } from './milestones'
export { milestoneStatus } from './milestones'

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

export function summariseProgress(progress: ApprenticeProgress, today: string) {
  const open = progress.milestones.filter((milestone) => milestone.completedOn === null)
  const milestones = milestoneSummary(progress.milestones, today)
  return {
    ...academicSummary(progress.academicRecords),
    achieved: progress.certifications.filter((item) => item.status === 'achieved').length,
    evidenced: evidenceCoverage(progress.apprenticeSkills).evidenced,
    due: milestones.dueSoon,
    overdue: milestones.overdue,
    openMilestones: open.sort((first, second) => (first.dueOn ?? '9999-12-31').localeCompare(second.dueOn ?? '9999-12-31')),
    upcomingReviews: progress.reviews
      .filter(review => {
        const state = reviewState(review, today)
        return state === 'Upcoming' || state === 'Due today'
      })
      .sort((first, second) => (first.scheduledOn ?? '').localeCompare(second.scheduledOn ?? '')),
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
