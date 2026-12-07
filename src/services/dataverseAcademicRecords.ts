import type { Shaunar_academicassessmentrecords as AssessmentRow } from '../generated/models/Shaunar_academicassessmentrecordsModel'
import type { AcademicRecord } from '../models/progress'
import { dateOnly, guid, number, text } from './dataverseReads'

export const academicColumns = [
  'shaunar_academicassessmentrecordid', '_shaunar_apprentice_value', 'shaunar_module',
  'shaunar_assessment', 'shaunar_markedon', 'shaunar_mark', 'shaunar_academicyear',
  'shaunar_submissiondueon', 'shaunar_submittedon',
  'shaunar_modulecredits', 'shaunar_assessmentweighting', 'shaunar_assessmentattempt',
]

export function readMark(value: unknown) {
  return value == null ? null : number(value, 0, 100)
}

export function mapAcademicRecord(row: AssessmentRow): AcademicRecord {
  return {
    id: guid(row.shaunar_academicassessmentrecordid), apprenticeId: guid(row._shaunar_apprentice_value),
    module: text(row.shaunar_module), assessment: text(row.shaunar_assessment),
    mark: readMark(row.shaunar_mark), markedOn: row.shaunar_markedon == null ? null : dateOnly(row.shaunar_markedon),
    submissionDueOn: row.shaunar_submissiondueon == null ? null : dateOnly(row.shaunar_submissiondueon),
    submittedOn: row.shaunar_submittedon == null ? null : dateOnly(row.shaunar_submittedon),
    academicYear: row.shaunar_academicyear ?? null,
    moduleCredits: row.shaunar_modulecredits ?? null,
    assessmentWeighting: row.shaunar_assessmentweighting ?? null,
    assessmentAttempt: row.shaunar_assessmentattempt ?? null,
  }
}
