import type { ApprenticeProgress } from '../models/progress'
import { academicSummary } from './progress'
import { submissionStatus } from './assessmentSubmission'
import { milestoneSummary } from './milestones'
import { certificationSummary } from './certifications'
import { evidenceCoverage } from './skills'
import { reviewMetrics } from './reviews'

export function currentReviewSummary(progress: ApprenticeProgress, today: string) {
  const submissions = progress.academicRecords.map(row => submissionStatus(row, today))
  return {
    academic: academicSummary(progress.academicRecords),
    submissions: {
      dated: progress.academicRecords.filter(row => row.submissionDueOn).length,
      overdue: submissions.filter(state => state === 'Overdue').length,
      records: progress.academicRecords.length,
    },
    milestones: milestoneSummary(progress.milestones, today),
    certifications: certificationSummary(progress.certifications, today),
    skills: evidenceCoverage(progress.apprenticeSkills),
    reviews: reviewMetrics(progress.reviews, today),
  }
}
