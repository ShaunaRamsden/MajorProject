import type { IOperationResult } from '@microsoft/power-apps/data'
import {
  Shaunar_apprenticesshaunar_apprenticeshipstatus as statusChoices,
  type Shaunar_apprentices, type Shaunar_apprenticesBase,
} from '../generated/models/Shaunar_apprenticesModel'
import { RetrieveUserPrivilegesService } from '../generated/services/RetrieveUserPrivilegesService'
import { Shaunar_apprenticesService as Apprentices } from '../generated/services/Shaunar_apprenticesService'
import { SystemusersService as Users } from '../generated/services/SystemusersService'
import type { ApprenticeFormValues, ApprenticeProfile, OrganisationalAccount, StoredApprenticeshipStatus } from '../models/apprenticeAdministration'
import { normaliseApprentice, profileToForm, validateApprentice } from '../utils/apprenticeAdministration'
import { ApprenticeAdministrationError, type ApprenticeAdministration } from './apprenticeAdministration'
import { readManagerAssignments } from './dataverseManagerAssignments'
import { readProgress } from './dataverseProgressService'
import { choice, dateOnly, denied, guid, listDataverseRows, number, text } from './dataverseReads'

const fields = [
  'shaunar_apprenticeid', 'shaunar_fullname', 'shaunar_preferredname', 'shaunar_apprenticereference', 'shaunar_programme',
  'shaunar_pathway', 'shaunar_level', 'shaunar_startdate', 'shaunar_expectedcompletiondate',
  'shaunar_apprenticeshipstatus', 'statecode', 'versionnumber',
]
const accountFields = ['systemuserid', 'fullname', 'domainname', 'internalemailaddress']
const eligibilityFilter = 'isdisabled eq false and islicensed eq true and accessmode eq 0 and applicationid eq null and azureactivedirectoryobjectid ne null'
const businessStatuses = {
  Planned: 'Planned', 'In progress': 'Active', 'On hold': 'On Hold', Completed: 'Completed', Withdrawn: 'Withdrawn',
} satisfies Record<typeof statusChoices[keyof typeof statusChoices], StoredApprenticeshipStatus>
const statusCodes = new Map(Object.entries(statusChoices).map(([value, label]) => [
  businessStatuses[label as keyof typeof businessStatuses], Number(value) as Shaunar_apprenticesBase['shaunar_apprenticeshipstatus'],
]))

type ProfileRow = Shaunar_apprentices & { '@odata.etag'?: string; _ownerid_value?: string }
type UserRow = { systemuserid: string; fullname?: string; domainname?: string; internalemailaddress?: string }

function responseStatus(error: unknown) {
  return error && typeof error === 'object' && 'status' in error ? error.status : undefined
}

function readData<T>(result: IOperationResult<T>, write?: 'create' | 'update') {
  if (result.success) return result.data
  const error = result.error
  if (denied(error)) throw new ApprenticeAdministrationError('denied', 'Dataverse did not grant access for this operation.')
  const status = responseStatus(error)
  if (status === 404) throw new ApprenticeAdministrationError('not-found', 'The apprentice profile is unavailable.')
  if (write) {
    const code = error && 'code' in error ? String(error.code).toLowerCase() : ''
    if (status === 409 || (write === 'create' && status === 412) || code === '0x80060892' || code === '0x80040237' ||
        /unique constraint|matching key values|duplicate key/i.test(error?.message ?? '')) {
      throw new ApprenticeAdministrationError('duplicate', 'An apprentice already uses this reference or organisational account.')
    }
    if (status === 412) throw new ApprenticeAdministrationError('conflict', 'This profile has changed. Reload it before editing again.')
  }
  throw error ?? new Error('Dataverse request failed.')
}

function mapProfile(row: ProfileRow): ApprenticeProfile {
  const version = row['@odata.etag'] ?? (Number.isSafeInteger(row.versionnumber) ? String(row.versionnumber) : '')
  return {
    id: guid(row.shaunar_apprenticeid), fullName: text(row.shaunar_fullname), preferredName: text(row.shaunar_preferredname),
    reference: text(row.shaunar_apprenticereference), programme: text(row.shaunar_programme),
    pathway: row.shaunar_pathway?.trim() ?? '', level: number(row.shaunar_level, 1, 2147483647),
    startDate: dateOnly(row.shaunar_startdate), expectedCompletionDate: dateOnly(row.shaunar_expectedcompletiondate),
    status: businessStatuses[choice(statusChoices, row.shaunar_apprenticeshipstatus)], active: row.statecode === 0, version,
  }
}

function mapAccount(row: UserRow, matchedEmail?: string): OrganisationalAccount {
  return { id: guid(row.systemuserid), name: text(row.fullname), email: matchedEmail ?? text(row.domainname || row.internalemailaddress) }
}

function odataText(value: string) {
  return `'${value.replace(/'/g, "''")}'`
}

function validateValues(input: ApprenticeFormValues, creating: boolean, preservePlanned = false) {
  const data = normaliseApprentice(input)
  const firstError = Object.values(validateApprentice(data, creating, preservePlanned)).find(Boolean)
  if (firstError) throw new ApprenticeAdministrationError('invalid', firstError)
  return data
}

function toFields(values: ApprenticeFormValues) {
  const status = statusCodes.get(values.status)
  if (status === undefined) throw new ApprenticeAdministrationError('invalid', 'Select a valid apprenticeship status.')
  return {
    shaunar_fullname: values.fullName, shaunar_preferredname: values.preferredName,
    shaunar_programme: values.programme, shaunar_level: Number(values.level),
    shaunar_startdate: values.startDate, shaunar_expectedcompletiondate: values.expectedCompletionDate,
    shaunar_apprenticeshipstatus: status,
  }
}

async function findByReferenceOrAccount(reference: string, userId: string) {
  const result = await Apprentices.getAll<ProfileRow>({
    select: ['shaunar_apprenticeid', 'shaunar_apprenticereference', '_shaunar_dataverseuser_value', '_ownerid_value'],
    filter: `shaunar_apprenticereference eq ${odataText(reference)} or _shaunar_dataverseuser_value eq ${userId}`,
    top: 2,
  })
  return readData(result)
}

async function readProfile(id: string, select = fields) {
  let key: string
  try { key = guid(id) } catch {
    throw new ApprenticeAdministrationError('not-found', 'The apprentice profile is unavailable.')
  }
  const result = await Apprentices.get<ProfileRow>(key, { select })
  const row = readData(result)
  if (!row || guid(row.shaunar_apprenticeid) !== key) throw new Error('Dataverse returned an unexpected profile.')
  return row
}

export function createApprenticeAdministration(canOnboard: boolean): ApprenticeAdministration {
  async function findAccount(input: string) {
    if (!canOnboard) {
      throw new ApprenticeAdministrationError('denied', 'This administrator does not have Dataverse account provisioning permissions.')
    }
    const email = input.trim().toLocaleLowerCase('en-GB')
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new ApprenticeAdministrationError('invalid', 'Enter the existing organisational work email address.')
    }
    const match = odataText(email)
    const result = await Users.getAll<UserRow>({
      select: accountFields,
      filter: `(domainname eq ${match} or internalemailaddress eq ${match}) and ${eligibilityFilter}`, top: 2,
    })
    const rows = readData(result)
    const [row] = rows
    if (rows.length !== 1 || !row || ![row.domainname, row.internalemailaddress]
      .some((value) => value?.toLocaleLowerCase('en-GB') === email)) {
      throw new ApprenticeAdministrationError('not-found', 'No single eligible Dataverse user matches that work email.')
    }
    const account = mapAccount(row, email)
    const [profiles, effective] = await Promise.all([
      Apprentices.getAll({ select: ['shaunar_apprenticeid'], filter: `_shaunar_dataverseuser_value eq ${account.id}`, top: 1 }),
      RetrieveUserPrivilegesService.RetrieveUserPrivileges(account.id),
    ])
    if (readData(profiles).length) {
      throw new ApprenticeAdministrationError('duplicate', 'This organisational account already has an apprentice profile.')
    }
    const privileges = readData(effective)?.RolePrivileges
    if (!Array.isArray(privileges) || !privileges.some((p) => p?.PrivilegeName === 'prvReadshaunar_Apprentice' &&
      ['Basic', 'Local', 'Deep', 'Global'].includes(p.Depth))) {
      throw new ApprenticeAdministrationError('invalid', 'This account needs existing Dataverse Apprentice Read access before onboarding.')
    }
    return account
  }

  return {
    canOnboard,
    async list() { return (await listDataverseRows(Apprentices.getAll<ProfileRow>, fields)).map(mapProfile) },
    async getProfile(id) { return mapProfile(await readProfile(id)) },
    async getDetail(id) {
      const row = await readProfile(id, [...fields, '_shaunar_dataverseuser_value'])
      const profile = mapProfile(row)
      const [account, managers, progress] = await Promise.all([
        row._shaunar_dataverseuser_value
          ? Users.get<UserRow>(guid(row._shaunar_dataverseuser_value), { select: accountFields })
              .then((result) => {
                const user = readData(result)
                if (guid(user.systemuserid) !== guid(row._shaunar_dataverseuser_value)) throw new Error('Unexpected linked user.')
                return mapAccount(user)
              }).catch(() => undefined)
          : undefined,
        readManagerAssignments([profile.id]).then((assignments) => assignments.get(profile.id)).catch(() => undefined),
        readProgress(profile),
      ])
      return { profile, account, managers, progress }
    },
    findAccount,
    async create(input, selected) {
      const values = validateValues(input, true)
      const account = await findAccount(selected.email)
      if (account.id !== selected.id) {
        throw new ApprenticeAdministrationError('conflict', 'The account matching this email changed. Select the account again.')
      }
      if ((await findByReferenceOrAccount(values.reference, account.id)).length) {
        throw new ApprenticeAdministrationError('duplicate', 'An apprentice already uses this reference or organisational account.')
      }
      const binding = `/systemusers(${account.id})`
      const payload = {
        ...toFields(values), shaunar_apprenticereference: values.reference, shaunar_pathway: values.pathway || undefined,
        'shaunar_DataverseUser@odata.bind': binding, 'ownerid@odata.bind': binding, statecode: 0 as const,
      }
      readData(await Apprentices.create(payload), 'create')
      const created = await findByReferenceOrAccount(values.reference, account.id)
      const [row] = created
      if (created.length !== 1 || !row || row.shaunar_apprenticereference !== values.reference ||
          row._shaunar_dataverseuser_value?.toLowerCase() !== account.id || row._ownerid_value?.toLowerCase() !== account.id) {
        throw new ApprenticeAdministrationError('unavailable', 'The save could not be verified. Check the apprentice directory before trying again.')
      }
      return guid(row.shaunar_apprenticeid)
    },
    async update(original, input) {
      const latest = await readProfile(original.id)
      const current = mapProfile(latest)
      if (!current.active) throw new ApprenticeAdministrationError('conflict', 'Inactive profiles are read-only.')
      if (!original.version || original.version !== current.version) {
        throw new ApprenticeAdministrationError('conflict', 'This profile has changed or its version could not be checked. Reload it before editing again.')
      }
      const values = validateValues({ ...input, reference: current.reference }, false, current.status === 'Planned')
      const before = toFields(profileToForm(current))
      const after = toFields(values)
      const changed = Object.fromEntries(Object.entries(after).filter(([key, value]) => value !== before[key as keyof typeof before]))
      const pathway = current.pathway === values.pathway ? {} : { shaunar_pathway: values.pathway || null }
      const patch = { ...changed, ...pathway }
      // Dataverse clears the nullable pathway with null, which the generated optional type omits.
      if (Object.keys(patch).length) {
        readData(await Apprentices.update(current.id, patch as Parameters<typeof Apprentices.update>[1]), 'update')
      }
    },
  }
}
