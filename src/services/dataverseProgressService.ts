import { getContext } from '@microsoft/power-apps/app'
import type { IOperationResult } from '@microsoft/power-apps/data'
import type { IGetAllOptions } from '../generated/models/CommonModels'
import { Shaunar_apprenticemilestonesshaunar_category as categories } from '../generated/models/Shaunar_apprenticemilestonesModel'
import { Shaunar_skillsshaunar_skillkind as kinds } from '../generated/models/Shaunar_skillsModel'
import { Shaunar_apprenticeskillsshaunar_evidencestage as stages } from '../generated/models/Shaunar_apprenticeskillsModel'
import { Shaunar_certificationrecordsshaunar_certificationstatus as certifications } from '../generated/models/Shaunar_certificationrecordsModel'
import { Shaunar_apprenticereviewsshaunar_reviewstatus as reviews } from '../generated/models/Shaunar_apprenticereviewsModel'
import { Shaunar_academicassessmentrecordsService as Academic } from '../generated/services/Shaunar_academicassessmentrecordsService'
import { Shaunar_apprenticemilestonesService as Milestones } from '../generated/services/Shaunar_apprenticemilestonesService'
import { Shaunar_apprenticereviewsService as Reviews } from '../generated/services/Shaunar_apprenticereviewsService'
import { Shaunar_apprenticesService as Apprentices } from '../generated/services/Shaunar_apprenticesService'
import { Shaunar_apprenticeskillsService as ApprenticeSkills } from '../generated/services/Shaunar_apprenticeskillsService'
import { Shaunar_certificationrecordsService as Certifications } from '../generated/services/Shaunar_certificationrecordsService'
import { Shaunar_skillsService as Skills } from '../generated/services/Shaunar_skillsService'
import type { ApprenticeProgress, Skill } from '../models/progress'
import { ukToday } from '../utils/dates'
import type { ProgressService } from './progressService'

const guidPattern = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i

function guid(value: unknown) {
  if (typeof value !== 'string' || !guidPattern.test(value)) throw new Error('Invalid Dataverse record ID.')
  return value.toLowerCase()
}

function text(value: unknown) {
  if (typeof value !== 'string' || !value.trim()) throw new Error('Missing Dataverse text value.')
  return value
}

function number(value: unknown, minimum: number, maximum: number) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < minimum || value > maximum) {
    throw new Error('Invalid Dataverse number.')
  }
  return value
}

function dateOnly(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:T00:00:00(?:\.0+)?Z)?$/.test(value)) {
    throw new Error('Invalid Dataverse calendar date.')
  }
  const day = value.slice(0, 10)
  const parsed = new Date(day)
  if (!Number.isFinite(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== day) {
    throw new Error('Invalid Dataverse calendar date.')
  }
  return day
}

function choice<T extends string>(values: Readonly<Record<number, T>>, value: number): T {
  const label = values[value]
  if (typeof value !== 'number' || label === undefined) throw new Error('Unknown Dataverse Choice value.')
  return label
}

function denied(error: unknown) {
  return typeof error === 'object' && error !== null && 'status' in error &&
    (error.status === 401 || error.status === 403)
}

async function list<T>(
  read: (options: IGetAllOptions) => Promise<IOperationResult<T[]>>,
  select: string[],
  filter: string,
) {
  const rows: T[] = []
  const seen = new Set<string>()
  let skipToken: string | undefined

  do {
    const page = await read({ select, filter, skipToken, maxPageSize: 100 })
    if (!page.success) throw page.error ?? new Error('Dataverse query failed.')
    if (!Array.isArray(page.data)) throw new Error('Invalid Dataverse page.')
    rows.push(...page.data)
    skipToken = page.skipToken
    if (skipToken) {
      if (seen.has(skipToken)) throw new Error('Dataverse repeated a continuation token.')
      seen.add(skipToken)
    } else if (page.nextLink) {
      throw new Error('Dataverse returned an unsupported continuation for this query.')
    }
  } while (skipToken)

  return rows
}

const certificationStatus = { Planned: 'planned', 'In progress': 'in-progress', Achieved: 'achieved' } as const
const evidenceStage = { Planned: 'planned', Developing: 'developing', Evidenced: 'evidenced' } as const
const reviewStatus = { Scheduled: 'scheduled', Complete: 'complete' } as const

async function readProgress(apprentice: ApprenticeProgress['apprentice']): Promise<ApprenticeProgress> {
  const filter = `_shaunar_apprentice_value eq ${apprentice.id}`
  function apprenticeId(value: unknown) {
    const id = guid(value)
    if (id !== apprentice.id) throw new Error('Dataverse returned a row for another profile.')
    return id
  }

  const [academic, milestones, certs, assignments, schedule] = await Promise.all([
    list(Academic.getAll, ['shaunar_academicassessmentrecordid', '_shaunar_apprentice_value', 'shaunar_module',
      'shaunar_assessment', 'shaunar_markedon', 'shaunar_mark'], filter),
    list(Milestones.getAll, ['shaunar_apprenticemilestoneid', '_shaunar_apprentice_value', 'shaunar_title',
      'shaunar_category', 'shaunar_dueon', 'shaunar_completedon'], filter),
    list(Certifications.getAll, ['shaunar_certificationrecordid', '_shaunar_apprentice_value', 'shaunar_certificationname',
      'shaunar_provider', 'shaunar_certificationstatus'], filter),
    list(ApprenticeSkills.getAll, ['shaunar_apprenticeskillid', '_shaunar_apprentice_value', '_shaunar_skill_value',
      'shaunar_evidencestage', 'shaunar_stageupdatedon'], filter),
    list(Reviews.getAll, ['shaunar_apprenticereviewid', '_shaunar_apprentice_value', 'shaunar_title',
      'shaunar_reviewerdisplayname', 'shaunar_scheduledon', 'shaunar_reviewstatus'], filter),
  ])

  const apprenticeSkills = assignments.map((row) => ({
    id: guid(row.shaunar_apprenticeskillid), apprenticeId: apprenticeId(row._shaunar_apprentice_value),
    skillId: guid(row._shaunar_skill_value), stage: evidenceStage[choice(stages, row.shaunar_evidencestage)],
    updatedOn: dateOnly(row.shaunar_stageupdatedon),
  }))
  const skillIds = [...new Set(apprenticeSkills.map((row) => row.skillId))]
  const skills: Skill[] = []
  for (let offset = 0; offset < skillIds.length; offset += 40) {
    const skillFilter = skillIds.slice(offset, offset + 40).map((id) => `shaunar_skillid eq ${id}`).join(' or ')
    const rows = await list(Skills.getAll, ['shaunar_skillid', 'shaunar_skillname', 'shaunar_skillkind'], skillFilter)
    skills.push(...rows.map((row) => ({
      id: guid(row.shaunar_skillid), name: text(row.shaunar_skillname), kind: choice(kinds, row.shaunar_skillkind),
    })))
  }
  const loadedSkills = new Set(skills.map((skill) => skill.id))
  if (loadedSkills.size !== skills.length || loadedSkills.size !== skillIds.length || skillIds.some((id) => !loadedSkills.has(id))) {
    throw new Error('Dataverse did not return the expected skill catalogue records.')
  }

  return {
    apprentice,
    academicRecords: academic.map((row) => ({
      id: guid(row.shaunar_academicassessmentrecordid), apprenticeId: apprenticeId(row._shaunar_apprentice_value),
      module: text(row.shaunar_module), assessment: text(row.shaunar_assessment),
      mark: number(row.shaunar_mark, 0, 100), markedOn: dateOnly(row.shaunar_markedon),
    })),
    milestones: milestones.map((row) => ({
      id: guid(row.shaunar_apprenticemilestoneid), apprenticeId: apprenticeId(row._shaunar_apprentice_value),
      title: text(row.shaunar_title), category: choice(categories, row.shaunar_category),
      dueOn: dateOnly(row.shaunar_dueon), completedOn: row.shaunar_completedon == null ? null : dateOnly(row.shaunar_completedon),
    })),
    certifications: certs.map((row) => ({
      id: guid(row.shaunar_certificationrecordid), apprenticeId: apprenticeId(row._shaunar_apprentice_value),
      name: text(row.shaunar_certificationname), provider: text(row.shaunar_provider),
      status: certificationStatus[choice(certifications, row.shaunar_certificationstatus)],
    })),
    skills,
    apprenticeSkills,
    reviews: schedule.map((row) => ({
      id: guid(row.shaunar_apprenticereviewid), apprenticeId: apprenticeId(row._shaunar_apprentice_value),
      title: text(row.shaunar_title), reviewer: text(row.shaunar_reviewerdisplayname),
      scheduledOn: dateOnly(row.shaunar_scheduledon), status: reviewStatus[choice(reviews, row.shaunar_reviewstatus)],
    })),
  }
}

export const dataverseProgressService: ProgressService = {
  async getCurrentProgress() {
    try {
      const { user } = await getContext()
      if (!user?.systemUserId || !guidPattern.test(user.systemUserId)) return { kind: 'denied' }
      const userId = guid(user.systemUserId)
      const profiles = await list(Apprentices.getAll, [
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
  },
}
