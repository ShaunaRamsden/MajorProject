import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createAcademicAdministration } from '../services/dataverseAcademicAdministration'
import { assessmentForm, validateAssessment } from '../utils/academicAdministration'
import { academicSummary } from '../utils/progress'

const sdk = vi.hoisted(() => ({
  profiles: vi.fn(), profile: vi.fn(), records: vi.fn(), record: vi.fn(), update: vi.fn(), create: vi.fn(),
}))
vi.mock('../generated/services/Shaunar_apprenticesService', () => ({
  Shaunar_apprenticesService: { getAll: sdk.profiles, get: sdk.profile },
}))
vi.mock('../generated/services/Shaunar_academicassessmentrecordsService', () => ({
  Shaunar_academicassessmentrecordsService: {
    getAll: sdk.records, get: sdk.record, update: sdk.update, create: sdk.create,
  },
}))

const id = (suffix: number) => `00000000-0000-4000-8000-${String(suffix).padStart(12, '0')}`
const profile = {
  shaunar_apprenticeid: id(1), shaunar_fullname: 'Fictional Learner',
  _shaunar_dataverseuser_value: id(2), _ownerid_value: id(2),
}
const first = {
  shaunar_academicassessmentrecordid: id(3), _shaunar_apprentice_value: id(1), _ownerid_value: id(2),
  statecode: 0, versionnumber: 10, shaunar_assessment: 'Prototype review', shaunar_module: 'Software design',
  shaunar_mark: 50, shaunar_markedon: '2026-11-01', shaunar_academicyear: '2026/27', shaunar_assessmentattempt: 1,
}
const second = {
  ...first, shaunar_academicassessmentrecordid: id(4), shaunar_assessment: 'Design review',
  shaunar_mark: null, shaunar_markedon: null,
}
const ok = <T>(data: T, skipToken?: string) => ({ success: true, data, skipToken })

describe('Dataverse academic administration with a simulated SDK', () => {
  const service = createAcademicAdministration(true)

  beforeEach(() => {
    vi.resetAllMocks()
    sdk.profiles.mockResolvedValue(ok([profile]))
    sdk.profile.mockResolvedValue(ok(profile))
    sdk.records.mockResolvedValue(ok([first, second]))
    sdk.record.mockResolvedValue(ok(first))
    sdk.update.mockResolvedValue({ success: true })
  })

  it('loads all scoped pages and preserves a null mark and zero as different values', async () => {
    sdk.records.mockResolvedValueOnce(ok([{ ...first, shaunar_mark: 0 }], 'next')).mockResolvedValueOnce(ok([second]))
    const { records } = await service.list()
    expect(academicSummary(records)).toEqual({ marked: 1, pending: 1, average: 0 })
    expect(records[1]).toMatchObject({ mark: null, markedOn: null, apprenticeName: 'Fictional Learner' })
    expect(sdk.records).toHaveBeenNthCalledWith(2, expect.objectContaining({
      skipToken: 'next', filter: `_shaunar_apprentice_value eq ${id(1)}`,
    }))
  })

  it('returns an empty cohort and exposes no creation operation before secure provisioning is available', async () => {
    sdk.profiles.mockResolvedValue(ok([]))
    await expect(service.list()).resolves.toEqual({ records: [], apprentices: [] })
    expect(sdk.records).not.toHaveBeenCalled()
    expect(service).not.toHaveProperty('create')
    expect(sdk.create).not.toHaveBeenCalled()
    expect(createAcademicAdministration(false).update).toBeUndefined()
  })

  it('rejects an out-of-scope parent, invalid record identifier or a native read denial', async () => {
    sdk.records.mockResolvedValue(ok([{ ...first, _shaunar_apprentice_value: id(99) }]))
    await expect(service.list()).rejects.toThrow('permitted apprentice scope')
    await expect(service.get('invalid')).rejects.toThrow('Invalid Dataverse record ID')
    expect(sdk.record).not.toHaveBeenCalled()
    sdk.record.mockResolvedValue({ success: false, error: { status: 403 } })
    await expect(service.get(id(3))).rejects.toEqual({ status: 403 })
    expect(sdk.profile).not.toHaveBeenCalled()
  })

  it('sends only editable changes, preserves ownership and recalculates from subsequent reads', async () => {
    const original = await service.get(id(3))
    sdk.update.mockImplementation(async () => {
      const saved = { ...first, shaunar_mark: 0, shaunar_academicyear: null }
      sdk.record.mockResolvedValue(ok(saved))
      sdk.records.mockResolvedValue(ok([saved, second]))
      return { success: true }
    })
    await service.update?.(original, { ...assessmentForm(original), mark: '0', academicYear: '' })
    expect(sdk.update).toHaveBeenCalledExactlyOnceWith(id(3), { shaunar_mark: 0, shaunar_academicyear: null })
    await expect(service.get(id(3))).resolves.toMatchObject({ mark: 0, academicYear: null })
    expect(academicSummary((await service.list()).records)).toEqual({ marked: 1, pending: 1, average: 0 })
  })

  it('handles a legacy unmarked record without rewriting its marking fields', async () => {
    sdk.record.mockResolvedValue(ok(second))
    const original = await service.get(id(4))
    sdk.record.mockResolvedValueOnce(ok(second)).mockResolvedValueOnce(ok(second))
      .mockResolvedValueOnce(ok({ ...second, shaunar_modulecredits: 0 }))
    await service.update?.(original, { ...assessmentForm(original), moduleCredits: '0' })
    expect(sdk.update).toHaveBeenCalledExactlyOnceWith(id(4), { shaunar_modulecredits: 0 })
  })

  it('detects a probable duplicate across pages and permits a subsequent attempt', async () => {
    const original = await service.get(id(3))
    sdk.records.mockResolvedValueOnce(ok([first], 'continued')).mockResolvedValueOnce(ok([second]))
    await expect(service.update?.(original, { ...assessmentForm(original), assessment: '  DESIGN   review  ' }))
      .rejects.toThrow('already has an assessment')
    expect(sdk.update).not.toHaveBeenCalled()
    sdk.record.mockResolvedValueOnce(ok(first)).mockResolvedValueOnce(ok(first))
      .mockResolvedValueOnce(ok({ ...first, shaunar_assessment: 'Design review', shaunar_assessmentattempt: 2 }))
    await service.update?.(original, { ...assessmentForm(original), assessment: 'Design review', assessmentAttempt: '2' })
    expect(sdk.update).toHaveBeenCalledExactlyOnceWith(id(3), { shaunar_assessment: 'Design review', shaunar_assessmentattempt: 2 })
  })

  it('blocks a mismatched owner and an assessment changed during validation', async () => {
    const original = await service.get(id(3))
    const changes = { ...assessmentForm(original), mark: '66' }
    sdk.record.mockResolvedValueOnce(ok({ ...first, _ownerid_value: id(99) }))
    await expect(service.update?.(original, changes)).rejects.toThrow('ownership could not be verified')
    sdk.record.mockResolvedValueOnce(ok(first)).mockResolvedValueOnce(ok({ ...first, versionnumber: 11 }))
    await expect(service.update?.(original, changes)).rejects.toThrow('changed while')
    expect(sdk.update).not.toHaveBeenCalled()
  })

  it.each([
    { label: 'an unchanged mark', row: first },
    { label: 'unexpected ownership', row: { ...first, shaunar_mark: 66, _ownerid_value: id(99) } },
    { label: 'a different apprentice', row: { ...first, shaunar_mark: 66, _shaunar_apprentice_value: id(99) } },
  ])('does not confirm a successful update with $label', async ({ row }) => {
    const original = await service.get(id(3))
    sdk.record.mockResolvedValueOnce(ok(first)).mockResolvedValueOnce(ok(first)).mockResolvedValueOnce(ok(row))
    await expect(service.update?.(original, { ...assessmentForm(original), mark: '66' })).rejects.toThrow('did not confirm')
    expect(sdk.update).toHaveBeenCalledExactlyOnceWith(id(3), { shaunar_mark: 66 })
  })

  it('does not retry a write when post-update verification cannot reach Dataverse', async () => {
    const original = await service.get(id(3))
    sdk.record.mockResolvedValueOnce(ok(first)).mockResolvedValueOnce(ok(first)).mockRejectedValueOnce(new Error('Offline'))
    await expect(service.update?.(original, { ...assessmentForm(original), mark: '66' })).rejects.toThrow('Offline')
    expect(sdk.update).toHaveBeenCalledTimes(1)
  })

  it('surfaces Dataverse write denial even when editing appears available', async () => {
    const original = await service.get(id(3))
    sdk.update.mockResolvedValue({ success: false, error: { status: 403 } })
    await expect(service.update?.(original, { ...assessmentForm(original), mark: '66' })).rejects.toThrow('Dataverse denied')
  })

  it('validates titles, academic year, marks, marking date, weighting, credits and attempt bounds', async () => {
    const original = await service.get(id(3))
    const form = assessmentForm(original)
    expect(Object.keys(validateAssessment({
      ...form, assessment: '', module: '', academicYear: '2026/28', mark: '100.01', markedOn: '2026-02-29',
      moduleCredits: '1.5', assessmentWeighting: '-1', assessmentAttempt: '0',
    }, original).errors)).toHaveLength(8)
    expect(validateAssessment({ ...form, mark: '', markedOn: '' }, original).errors).toMatchObject({
      mark: expect.any(String), markedOn: expect.any(String),
    })
    expect(validateAssessment({ ...form, mark: '0', moduleCredits: '0', assessmentWeighting: '100' }, original).errors).toEqual({})
  })
})
