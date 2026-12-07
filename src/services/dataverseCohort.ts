import { certificationMetricsColumns, mapCertificationDates } from './dataverseCertificationRecords'
import { certificationSummary } from '../utils/certifications'
import { readMark } from './dataverseAcademicRecords'
import { mapEvidenceStage } from './dataverseSkillRecords'
import { evidenceCoverage } from '../utils/skills'
import { Shaunar_academicassessmentrecordsService as Academic } from '../generated/services/Shaunar_academicassessmentrecordsService'
import { Shaunar_apprenticemilestonesService as Milestones } from '../generated/services/Shaunar_apprenticemilestonesService'
import { Shaunar_apprenticeskillsService as Skills } from '../generated/services/Shaunar_apprenticeskillsService'
import { Shaunar_certificationrecordsService as Certifications } from '../generated/services/Shaunar_certificationrecordsService'
import { shiftDays, ukToday } from '../utils/dates'
import { averageMark, milestoneStatus } from '../utils/progress'
import { readManagerAssignments } from './dataverseManagerAssignments'
import { dateOnly, guid, listDataverseRows } from './dataverseReads'
import type { CohortApprentice, CohortOverview } from './workspaceService'

type Profile = Pick<CohortApprentice, 'id' | 'name' | 'programme'>

export async function readCohort(profiles: Profile[], includeAssignments: boolean): Promise<CohortOverview> {
  const today = ukToday()
  const windowEnd = shiftDays(today, 14)
  const apprentices = profiles.map((profile) => ({
    ...profile, average: null as number | null, upcoming: 0, overdue: 0, completedMilestones: 0,
    certificates: [] as ReturnType<typeof mapCertificationDates>[], skillStages: [] as { stage: ReturnType<typeof mapEvidenceStage> }[], marks: [] as { mark: number }[],
  }))
  const byId = new Map(apprentices.map((apprentice) => [apprentice.id, apprentice]))
  const parent = '_shaunar_apprentice_value'
  function requireApprentice(id: unknown, scopedIds: Set<string>) {
    const key = guid(id)
    const apprentice = byId.get(key)
    if (!apprentice || !scopedIds.has(key)) throw new Error('Dataverse returned a row outside the cohort.')
    return apprentice
  }

  for (let offset = 0; offset < apprentices.length; offset += 40) {
    const scopedIds = new Set(apprentices.slice(offset, offset + 40).map((apprentice) => apprentice.id))
    const filter = [...scopedIds].map((id) => `${parent} eq ${id}`).join(' or ')
    const [marks, milestones, certifications, skills] = await Promise.all([
      listDataverseRows(Academic.getAll, [parent, 'shaunar_mark'], filter),
      listDataverseRows(Milestones.getAll, [parent, 'shaunar_dueon', 'shaunar_completedon'], filter),
      listDataverseRows(Certifications.getAll, certificationMetricsColumns, filter),
      listDataverseRows(Skills.getAll, [parent, 'shaunar_evidencestage'], filter),
    ])
    for (const row of marks) {
      const apprentice = requireApprentice(row[parent], scopedIds)
      const mark = readMark(row.shaunar_mark)
      if (mark !== null) apprentice.marks.push({ mark })
    }
    for (const row of milestones) {
      const apprentice = requireApprentice(row[parent], scopedIds)
      const dueOn = row.shaunar_dueon == null ? null : dateOnly(row.shaunar_dueon)
      const completedOn = row.shaunar_completedon == null ? null : dateOnly(row.shaunar_completedon)
      const status = milestoneStatus({ dueOn, completedOn }, today)
      if (status === 'Overdue') apprentice.overdue++
      if (status === 'Complete') apprentice.completedMilestones++
      if ((status === 'Upcoming' || status === 'Due today') && dueOn && dueOn < windowEnd) apprentice.upcoming++
    }
    for (const row of certifications) {
      const apprentice = requireApprentice(row[parent], scopedIds)
      apprentice.certificates.push(mapCertificationDates(row))
    }
    for (const row of skills) {
      const apprentice = requireApprentice(row[parent], scopedIds)
      apprentice.skillStages.push({ stage: mapEvidenceStage(row.shaunar_evidencestage) })
    }
  }

  const assignments = includeAssignments
    ? await readManagerAssignments([...byId.keys()]).catch(() => undefined)
    : undefined
  const marks = apprentices.flatMap((row) => row.marks)
  return {
    assessments: marks.length,
    average: averageMark(marks),
    assignmentsUnavailable: includeAssignments && !assignments,
    apprentices: apprentices.map(({ marks, certificates, skillStages, ...row }) => {
      const summary = certificationSummary(certificates, today)
      const coverage = evidenceCoverage(skillStages)
      return { ...row, average: averageMark(marks), managers: assignments?.get(row.id),
        achieved: summary.achieved, certifications: summary.total, certificationSummary: summary, skills: coverage.assigned, evidenced: coverage.evidenced, skillCoverage: coverage }
    }),
  }
}
