import { useCallback } from 'react'
import type { ApprenticeProgress } from '../models/progress'
import { useApprenticeRead } from '../hooks/useApprenticeRead'
import { currentReviewSummary } from '../utils/reviewSummary'
import { Panel } from './Panel'

export function ReviewProgressSummary({ apprenticeId, read, today }: {
  apprenticeId: string; read: (id: string) => Promise<ApprenticeProgress>; today: string
}) {
  const load = useCallback(() => read(apprenticeId), [apprenticeId, read])
  const { state, retry } = useApprenticeRead(load)
  const progress = state.kind === 'ready' ? state.data : undefined
  const summary = progress && currentReviewSummary(progress, today)
  return <Panel title="Current apprentice progress" description="Calculated from current records. Historical review snapshots are unavailable.">
    {state.kind === 'loading' && <p role="status">Loading current progress…</p>}
    {state.kind === 'error' && <><p role="alert">Current progress could not be loaded.</p>
      <button type="button" className="secondary-button" onClick={retry}>Try again</button></>}
    {(state.kind === 'denied' || state.kind === 'not-found') && <p role="alert">Current progress is unavailable for this apprentice.</p>}
    {summary && <dl className="profile-details">
      <div><dt>Academic marks</dt><dd>{summary.academic.average === null ? 'No marked assessments' : `${summary.academic.average}% across ${summary.academic.marked} marked`}</dd></div>
      <div><dt>Unmarked assessments</dt><dd>{summary.academic.pending}</dd></div>
      <div><dt>Submission deadlines</dt><dd>{summary.submissions.dated ? `${summary.submissions.overdue} overdue · dates recorded for ${summary.submissions.dated} of ${summary.submissions.records}` : 'No submission deadlines recorded'}</dd></div>
      <div><dt>Milestones</dt><dd>{summary.milestones.total ? `${summary.milestones.completed} of ${summary.milestones.total} completed · ${summary.milestones.overdue} overdue` : 'No milestones recorded'}</dd></div>
      <div><dt>Certifications</dt><dd>{summary.certifications.total ? `${summary.certifications.achieved} of ${summary.certifications.total} achieved` : 'No certifications recorded'}</dd></div>
      <div><dt>Skills evidence coverage</dt><dd>{summary.skills.rate === null ? 'No assigned skills' : `${summary.skills.evidenced} of ${summary.skills.assigned} evidenced (${summary.skills.rate}%)`}</dd></div>
      <div><dt>Recorded reviews</dt><dd>{summary.reviews.total ? `${summary.reviews.completed} completed · ${summary.reviews.overdue} overdue` : 'No reviews recorded'}</dd></div>
    </dl>}
  </Panel>
}
