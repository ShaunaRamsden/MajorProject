export interface Apprentice {
  id: string
  preferredName: string
  fullName: string
  programme: string
  level: number
}

export interface AcademicRecord {
  id: string
  apprenticeId: string
  module: string
  assessment: string
  markedOn: string | null
  mark: number | null
  submissionDueOn?: string | null
  submittedOn?: string | null
  academicYear?: string | null
  moduleCredits?: number | null
  assessmentWeighting?: number | null
  assessmentAttempt?: number | null
}

export interface Certification {
  id: string
  apprenticeId: string
  name: string
  provider: string
  status: 'achieved' | 'in-progress' | 'planned'
  targetOn?: string | null
  achievedOn?: string | null
  expiresOn?: string | null
}

export interface Skill {
  id: string
  name: string
  kind: 'Knowledge' | 'Skill' | 'Behaviour'
  reference?: string
  description?: string
}

export interface ApprenticeSkill {
  id: string
  apprenticeId: string
  skillId: string
  stage: 'evidenced' | 'developing' | 'planned'
  updatedOn: string
}

export interface Milestone {
  id: string
  apprenticeId: string
  title: string
  category: 'Academic' | 'Certification' | 'Portfolio'
  description?: string | null
  dueOn: string | null
  completedOn: string | null
}

export type MilestoneState = 'Complete' | 'Overdue' | 'Upcoming' | 'Due today' | 'No due date'

export interface ProgressReview {
  id: string
  apprenticeId: string
  title: string
  reviewer: string
  scheduledOn: string | null
  status: 'scheduled' | 'complete'
  completedOn?: string | null
  outcome?: 'follow-up' | 'no-follow-up' | null
  nextReviewOn?: string | null
}

export interface ApprenticeProgress {
  apprentice: Apprentice
  academicRecords: readonly AcademicRecord[]
  certifications: readonly Certification[]
  skills: readonly Skill[]
  apprenticeSkills: readonly ApprenticeSkill[]
  milestones: readonly Milestone[]
  reviews: readonly ProgressReview[]
}
