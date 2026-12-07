import type { ApprenticeProgress } from '../models/progress'
import { shiftDays } from '../utils/dates'

export function makeDemoProgress(today: string): ApprenticeProgress {
  const apprenticeId = 'demo-apprentice-1'
  const on = (offset: number) => shiftDays(today, offset)

  return {
    apprentice: {
      id: apprenticeId, preferredName: 'Alex', fullName: 'Alex Morgan',
      programme: 'Digital and Technology Solutions', level: 6,
    },
    academicRecords: [
      { id: 'a1', apprenticeId, module: 'Software Engineering', assessment: 'Design portfolio', markedOn: on(-162), mark: 64 },
      { id: 'a2', apprenticeId, module: 'Data Management', assessment: 'Relational database design', markedOn: on(-130), mark: 69 },
      { id: 'a3', apprenticeId, module: 'Cloud Computing', assessment: 'Architecture case study', markedOn: on(-98), mark: 66 },
      { id: 'a4', apprenticeId, module: 'Secure Development', assessment: 'Secure coding evaluation', markedOn: on(-66), mark: 75 },
      { id: 'a5', apprenticeId, module: 'Applied Research', assessment: 'Research methods report', markedOn: on(-34), mark: 74 },
      { id: 'a6', apprenticeId, module: 'Major Project', assessment: 'Project proposal', markedOn: on(-2), mark: 84 },
    ],
    certifications: [
      { id: 'c1', apprenticeId, name: 'Azure Fundamentals', provider: 'Microsoft', status: 'achieved', achievedOn: on(-98) },
      { id: 'c2', apprenticeId, name: 'Security, Compliance, and Identity Fundamentals', provider: 'Microsoft', status: 'achieved', achievedOn: on(-220) },
      { id: 'c3', apprenticeId, name: 'Power Platform Fundamentals', provider: 'Microsoft', status: 'in-progress', targetOn: on(18) },
      { id: 'c4', apprenticeId, name: 'Azure Developer Associate', provider: 'Microsoft', status: 'planned', targetOn: on(50) },
    ],
    skills: [
      { id: 's1', reference: 'DEMO-S01', name: 'Software design principles', kind: 'Knowledge' },
      { id: 's2', reference: 'DEMO-S02', name: 'Version control', kind: 'Skill' },
      { id: 's3', reference: 'DEMO-S03', name: 'Automated testing', kind: 'Skill' },
      { id: 's4', reference: 'DEMO-S04', name: 'Stakeholder communication', kind: 'Behaviour' },
      { id: 's5', reference: 'DEMO-S05', name: 'Inclusive design', kind: 'Knowledge' },
      { id: 's6', reference: 'DEMO-S06', name: 'Reflective practice', kind: 'Behaviour' },
    ],
    apprenticeSkills: [
      { id: 'as1', apprenticeId, skillId: 's1', stage: 'evidenced', updatedOn: on(-21) },
      { id: 'as2', apprenticeId, skillId: 's2', stage: 'evidenced', updatedOn: on(-14) },
      { id: 'as3', apprenticeId, skillId: 's3', stage: 'evidenced', updatedOn: on(-12) },
      { id: 'as4', apprenticeId, skillId: 's4', stage: 'evidenced', updatedOn: on(-4) },
      { id: 'as5', apprenticeId, skillId: 's5', stage: 'developing', updatedOn: on(-7) },
      { id: 'as6', apprenticeId, skillId: 's6', stage: 'planned', updatedOn: on(-31) },
    ],
    milestones: [
      { id: 'm1', apprenticeId, title: 'Submit sprint evidence', category: 'Portfolio', dueOn: on(-3), completedOn: null },
      { id: 'm2', apprenticeId, title: 'Major project literature review', category: 'Academic', dueOn: on(4), completedOn: null },
      { id: 'm3', apprenticeId, title: 'Book PL-900 practice exam', category: 'Certification', dueOn: on(9), completedOn: null },
      { id: 'm4', apprenticeId, title: 'Upload accessibility evaluation', category: 'Academic', dueOn: on(22), completedOn: null },
      { id: 'm5', apprenticeId, title: 'Submit project proposal', category: 'Academic', dueOn: on(-10), completedOn: on(-11) },
    ],
    reviews: [
      { id: 'r1', apprenticeId, title: 'Tripartite progress review', reviewer: 'Taylor Reed', scheduledOn: on(12), status: 'scheduled' },
      { id: 'r2', apprenticeId, title: 'Quarterly progress review', reviewer: 'Taylor Reed', scheduledOn: on(-29), status: 'complete' },
    ],
  }
}
