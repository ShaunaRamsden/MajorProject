import { AcademicAssessmentOverview } from '../components/AcademicAssessmentOverview'
import { PageHeading } from '../components/PageHeading'
import type { ApprenticeProgress } from '../models/progress'

export function AcademicProgress({ progress }: { progress: ApprenticeProgress }) {
  return (
    <>
      <PageHeading title="Academic progress" description="Review your assessment history, marking status and module trends." />
      <div className="page-stack">
        <AcademicAssessmentOverview records={progress.academicRecords} />
      </div>
    </>
  )
}
