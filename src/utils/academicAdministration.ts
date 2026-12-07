import type { AcademicRecord } from '../models/progress'
import type { AssessmentForm } from '../services/academicAdministration'
import { dateOnly } from '../services/dataverseReads'

export function assessmentForm(record: AcademicRecord): AssessmentForm {
  return {
    assessment: record.assessment, module: record.module, academicYear: record.academicYear ?? '',
    submissionDueOn: record.submissionDueOn ?? '', submittedOn: record.submittedOn ?? '',
    markedOn: record.markedOn ?? '', mark: record.mark?.toString() ?? '',
    moduleCredits: record.moduleCredits?.toString() ?? '', assessmentWeighting: record.assessmentWeighting?.toString() ?? '',
    assessmentAttempt: record.assessmentAttempt?.toString() ?? '',
  }
}

export function validateAssessment(form: AssessmentForm, original: AcademicRecord, secure = false) {
  const errors: Partial<AssessmentForm> = {}
  const assessment = form.assessment.trim()
  const module = form.module.trim()
  const academicYear = form.academicYear.trim() || null
  const markedOn = form.markedOn.trim() || null
  const year = academicYear?.match(/^(\d{4})\/(\d{2})$/)
  if (!assessment || assessment.length > 200) errors.assessment = 'Enter an assessment title of up to 200 characters.'
  if (!module || module.length > 150) errors.module = 'Enter a module name of up to 150 characters.'
  if (academicYear && (!year || (Number(year[1]) + 1) % 100 !== Number(year[2]))) {
    errors.academicYear = 'Enter consecutive academic years in YYYY/YY format, for example 2026/27.'
  }
  const submissionDueOn = form.submissionDueOn.trim() || null
  const submittedOn = form.submittedOn.trim() || null
  for (const [field, value] of [['markedOn', markedOn], ['submissionDueOn', submissionDueOn], ['submittedOn', submittedOn]] as const) {
    if (!value) continue
    try {
      if (dateOnly(value) !== value || value < '1753-01-01') throw new Error()
    } catch {
      errors[field] = 'Enter a valid calendar date on or after 1 January 1753.'
    }
  }
  function numeric(field: 'mark' | 'moduleCredits' | 'assessmentWeighting' | 'assessmentAttempt', minimum: number,
    maximum: number, whole: boolean, message: string) {
    const raw = form[field].trim()
    if (!raw) return null
    const validFormat = whole ? /^\d+$/.test(raw) : /^\d+(?:\.\d{1,2})?$/.test(raw)
    const value = Number(raw)
    if (!validFormat || !Number.isFinite(value) || value < minimum || value > maximum) errors[field] = message
    return value
  }
  const mark = numeric('mark', 0, 100, false, 'Enter a mark from 0 to 100 with up to two decimal places.')
  const assessmentWeighting = numeric('assessmentWeighting', 0, 100, false, 'Enter a weighting from 0 to 100 with up to two decimal places.')
  const moduleCredits = numeric('moduleCredits', 0, 2147483647, true, 'Enter a whole number of credits from 0 to 2,147,483,647.')
  const assessmentAttempt = numeric('assessmentAttempt', 1, 2147483647, true, 'Enter a whole attempt number from 1 to 2,147,483,647.')
  const markingChanged = mark !== original.mark || markedOn !== original.markedOn
  if ((secure ? markedOn !== null : markingChanged) && mark === null) errors.mark = 'Enter a mark and marking date together.'
  if ((secure ? mark !== null : markingChanged) && markedOn === null) errors.markedOn = 'Enter the date this assessment was marked.'
  return { errors, fields: { assessment, module, academicYear, mark, markedOn, submissionDueOn, submittedOn, moduleCredits, assessmentWeighting, assessmentAttempt } }
}

export function assessmentIdentity(record: Pick<AcademicRecord, 'module' | 'assessment' | 'academicYear' | 'assessmentAttempt'>) {
  const normalise = (value: string) => value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-GB')
  return JSON.stringify([normalise(record.module), normalise(record.assessment), record.academicYear ?? null,
    record.assessmentAttempt ?? null])
}
