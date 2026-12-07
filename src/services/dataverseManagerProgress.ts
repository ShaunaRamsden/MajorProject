import { Shaunar_apprenticesService as Apprentices } from '../generated/services/Shaunar_apprenticesService'
import { ApprenticeAdministrationError } from './apprenticeAdministration'
import { readProgress } from './dataverseProgressService'
import { denied, guid, number, text } from './dataverseReads'

export async function readManagerProgress(id: string, scopedIds: ReadonlySet<string>, userId: string) {
  if (!scopedIds.has(id)) throw new ApprenticeAdministrationError('denied', 'This profile is outside the manager workspace.')
  const result = await Apprentices.get(guid(id), { select: [
    'shaunar_apprenticeid', 'shaunar_fullname', 'shaunar_preferredname', 'shaunar_programme', 'shaunar_level',
    '_shaunar_dataverseuser_value',
  ] })
  if (!result.success) {
    if (denied(result.error) || (result.error && 'status' in result.error && result.error.status === 404)) {
      throw new ApprenticeAdministrationError('denied', 'Dataverse did not grant access to this profile.')
    }
    throw result.error ?? new Error('Dataverse profile read failed.')
  }
  const row = result.data
  if (guid(row.shaunar_apprenticeid) !== id || guid(row._shaunar_dataverseuser_value) === userId) {
    throw new ApprenticeAdministrationError('denied', 'This profile is outside the manager workspace.')
  }
  return readProgress({
    id, fullName: text(row.shaunar_fullname), preferredName: text(row.shaunar_preferredname),
    programme: text(row.shaunar_programme), level: number(row.shaunar_level, 1, 2147483647),
  })
}
