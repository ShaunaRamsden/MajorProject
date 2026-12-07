import { beforeEach, expect, it, vi } from 'vitest'
import { dataverseCertificationAdministration as administration } from '../services/dataverseCertificationAdministration'
import { readCertificationRecords } from '../services/dataverseCertificationRecords'

const reads = vi.hoisted(() => ({ profiles: vi.fn(), certifications: vi.fn() }))
vi.mock('../generated/services/Shaunar_apprenticesService', () => ({ Shaunar_apprenticesService: { getAll: reads.profiles } }))
vi.mock('../generated/services/Shaunar_certificationrecordsService', () => ({ Shaunar_certificationrecordsService: { getAll: reads.certifications } }))

const id = (number: number) => `00000000-0000-0000-0000-${String(number).padStart(12, '0')}`
const page = (data: object[], skipToken?: string) => ({ success: true, data, skipToken })
const row = {
  shaunar_certificationrecordid: id(2), _shaunar_apprentice_value: id(1),
  shaunar_certificationname: 'Fictional Certification', shaunar_provider: 'Fictional Institute',
  shaunar_certificationstatus: 587780002, statecode: 0, versionnumber: 13,
  shaunar_targetcompletiondate: '2028-02-29T00:00:00Z', shaunar_achievedon: '2028-03-25', shaunar_expirydate: null,
}

beforeEach(() => {
  vi.resetAllMocks()
  reads.profiles.mockResolvedValue(page([{ shaunar_apprenticeid: id(1), shaunar_fullname: 'Fictional Learner' }]))
})

it('follows SDK continuation, projects existing date fields and exposes reads only', async () => {
  reads.certifications.mockResolvedValueOnce(page([row], 'next')).mockResolvedValueOnce(page([
    { ...row, shaunar_certificationrecordid: id(3), statecode: 1, shaunar_expirydate: '2029-03-25' },
  ]))
  const result = await administration.list()
  expect(result.records).toMatchObject([
    { status: 'achieved', targetOn: '2028-02-29', achievedOn: '2028-03-25', expiresOn: null, active: true, revision: '13' },
    { expiresOn: '2029-03-25', active: false },
  ])
  expect(reads.certifications).toHaveBeenLastCalledWith(expect.objectContaining({
    filter: `_shaunar_apprentice_value eq ${id(1)}`, skipToken: 'next',
    select: expect.arrayContaining(['shaunar_targetcompletiondate', 'shaunar_achievedon', 'shaunar_expirydate']),
  }))
  expect(administration.provisioning).toBeUndefined()
})

it('fails closed on cross-apprentice rows and permission errors, and skips empty scopes', async () => {
  expect(await readCertificationRecords([])).toEqual([])
  expect(reads.certifications).not.toHaveBeenCalled()
  reads.certifications.mockResolvedValueOnce(page([{ ...row, _shaunar_apprentice_value: id(9) }]))
    .mockResolvedValueOnce({ success: false, error: { status: 403 } })
  await expect(readCertificationRecords([id(1)])).rejects.toThrow('outside the requested apprentice scope')
  await expect(administration.list()).rejects.toEqual({ status: 403 })
})
