import { Shaunar_apprenticereviewsshaunar_reviewstatus as statuses, Shaunar_apprenticereviewsshaunar_reviewoutcome as outcomes } from '../generated/models/Shaunar_apprenticereviewsModel'
import { Shaunar_apprenticereviewsService as Reviews } from '../generated/services/Shaunar_apprenticereviewsService'
import { ApprenticeAdministrationError } from './apprenticeAdministration'
import { choice, dateOnly, guid, listDataverseRows, text } from './dataverseReads'
import { readManagerIdentities } from './dataverseManagerAssignments'
import type { ReviewAdministration, ReviewApprentice, ReviewDetails } from './reviewAdministration'

const statusMap = { Scheduled: 'scheduled', Complete: 'complete' } as const
const outcomeMap = { 'Follow-up required': 'follow-up', 'No follow-up required': 'no-follow-up' } as const
const parent = '_shaunar_apprentice_value'

export async function readReviewRecords(ids: readonly string[], management = false) {
  const records: ReviewDetails[] = []
  const columns = [parent, 'shaunar_apprenticereviewid', 'shaunar_title', 'shaunar_reviewerdisplayname',
    'shaunar_scheduledon', 'shaunar_reviewstatus', 'shaunar_completedon', 'shaunar_reviewoutcome', 'shaunar_nextreviewdate']
  if (management) columns.push('statecode', 'versionnumber')
  for (let offset = 0; offset < ids.length; offset += 40) {
    const scope = new Set(ids.slice(offset, offset + 40).map(guid))
    const rows = await listDataverseRows(Reviews.getAll, columns, [...scope].map(id => `${parent} eq ${id}`).join(' or '))
    for (const row of rows) {
      const apprenticeId = guid(row[parent])
      if (!scope.has(apprenticeId)) throw new Error('Dataverse returned a review outside the requested apprentice scope.')
      records.push({
        apprenticeId, id: guid(row.shaunar_apprenticereviewid), title: text(row.shaunar_title),
        reviewer: row.shaunar_reviewerdisplayname?.trim() || '',
        scheduledOn: row.shaunar_scheduledon == null ? null : dateOnly(row.shaunar_scheduledon),
        status: statusMap[choice(statuses, row.shaunar_reviewstatus)],
        completedOn: row.shaunar_completedon == null ? null : dateOnly(row.shaunar_completedon),
        outcome: row.shaunar_reviewoutcome == null ? null : outcomeMap[choice(outcomes, row.shaunar_reviewoutcome)],
        nextReviewOn: row.shaunar_nextreviewdate == null ? null : dateOnly(row.shaunar_nextreviewdate),
        ...(management ? { active: row.statecode === 0, revision: row.versionnumber == null ? undefined : String(row.versionnumber) } : {}),
      })
    }
  }
  return records
}

export function createReviewReader(
  profiles: () => Promise<ReviewApprentice[]>, readProgress: ReviewAdministration['readProgress'], includeManagers: boolean,
): ReviewAdministration {
  async function scopedProfiles(id?: string) {
    const rows = await profiles()
    const accessible = id ? rows.filter(row => row.id === id) : rows
    if (id && !accessible.length) throw new ApprenticeAdministrationError('denied', 'This apprentice is outside the review workspace.')
    return accessible
  }

  return {
    async list(id) {
      const apprentices = await scopedProfiles(id)
      const ids = apprentices.map(row => row.id)
      const [records, managers] = await Promise.all([
        readReviewRecords(ids, true),
        includeManagers ? readManagerIdentities(ids).catch(() => undefined) : undefined,
      ])
      return { records, apprentices: apprentices.map(row => ({ ...row, managers: managers?.get(row.id) })) }
    },
    async readProgress(id) {
      await scopedProfiles(id)
      return readProgress(id)
    },
  }
}
