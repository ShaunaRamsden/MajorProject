import { readReviewRecords } from './dataverseReviews'
import { readAssignedSkills } from './dataverseSkillRecords'
import { readCertificationRecords } from './dataverseCertificationRecords'
import { academicColumns, mapAcademicRecord } from './dataverseAcademicRecords'
import { choice, dateOnly, denied, guid, listDataverseRows, number, text } from './dataverseReads'
import { Shaunar_apprenticemilestonesshaunar_category as categories } from '../generated/models/Shaunar_apprenticemilestonesModel'
import { Shaunar_academicassessmentrecordsService as Academic } from '../generated/services/Shaunar_academicassessmentrecordsService'
import { Shaunar_apprenticemilestonesService as Milestones } from '../generated/services/Shaunar_apprenticemilestonesService'
import { Shaunar_apprenticesService as Apprentices } from '../generated/services/Shaunar_apprenticesService'
import type { ApprenticeProgress } from '../models/progress'
import { ukToday } from '../utils/dates'
import type { ProgressResult } from './progressService'


export async function readProgress(apprentice: ApprenticeProgress['apprentice']): Promise<ApprenticeProgress> {
  const filter = `_shaunar_apprentice_value eq ${apprentice.id}`
  function apprenticeId(value: unknown) {
    const id = guid(value)
    if (id !== apprentice.id) throw new Error('Dataverse returned a row for another profile.')
    return id
  }

  const [academic, milestones, certs, skillData, schedule] = await Promise.all([
    listDataverseRows(Academic.getAll, academicColumns, filter),
    listDataverseRows(Milestones.getAll, ['shaunar_apprenticemilestoneid', '_shaunar_apprentice_value', 'shaunar_title',
      'shaunar_category', 'shaunar_dueon', 'shaunar_completedon', 'shaunar_description'], filter),
    readCertificationRecords([apprentice.id]),
    readAssignedSkills([apprentice.id]),
    readReviewRecords([apprentice.id]),
  ])

  return {
    apprentice,
    academicRecords: academic.map((row) => {
      apprenticeId(row._shaunar_apprentice_value)
      return mapAcademicRecord(row)
    }),
    milestones: milestones.map((row) => ({
      id: guid(row.shaunar_apprenticemilestoneid), apprenticeId: apprenticeId(row._shaunar_apprentice_value),
      title: text(row.shaunar_title), category: choice(categories, row.shaunar_category),
      description: row.shaunar_description, dueOn: row.shaunar_dueon == null ? null : dateOnly(row.shaunar_dueon), completedOn: row.shaunar_completedon == null ? null : dateOnly(row.shaunar_completedon),
    })),
    certifications: certs,
    skills: skillData.skills,
    apprenticeSkills: skillData.assignments,
    reviews: schedule,
  }
}

export async function readPersonalProgress(verifiedUserId?: string): Promise<ProgressResult> {
  try {
    if (!verifiedUserId) return { kind: 'denied' }
    const userId = guid(verifiedUserId)
    const profiles = await listDataverseRows(Apprentices.getAll, [
      'shaunar_apprenticeid', '_shaunar_dataverseuser_value', 'shaunar_fullname', 'shaunar_preferredname',
      'shaunar_programme', 'shaunar_level',
    ], `_shaunar_dataverseuser_value eq ${userId}`)
    if (!profiles.length) return { kind: 'empty' }
    const [profile] = profiles
    if (profiles.length !== 1 || !profile || guid(profile._shaunar_dataverseuser_value) !== userId) {
      throw new Error('Dataverse profile resolution is inconsistent.')
    }
    const progress = await readProgress({
      id: guid(profile.shaunar_apprenticeid), fullName: text(profile.shaunar_fullname),
      preferredName: text(profile.shaunar_preferredname), programme: text(profile.shaunar_programme),
      level: number(profile.shaunar_level, 1, 2147483647),
    })
    return { kind: 'ready', progress, today: ukToday() }
  } catch (error) {
    if (denied(error)) return { kind: 'denied' }
    throw error
  }
}
