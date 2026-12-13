import { useEffect, useState } from 'react'
import { evidenceCoverage } from '../utils/skills'
import { submissionStatus } from '../utils/assessmentSubmission'
import type { SelfService, Submission } from '../services/selfService'
import { DashboardBanner } from '../components/DashboardBanner'
import { ArrowRight, Award, CalendarDays, CalendarRange, GraduationCap, ListChecks } from 'lucide-react'
import { Link } from 'react-router-dom'
import { AcademicChart } from '../components/AcademicChart'
import { Panel } from '../components/Panel'
import { MilestoneStatus } from '../components/Status'
import type { ApprenticeProgress } from '../models/progress'
import { formatDate } from '../utils/dates'
import { milestoneStatus, recentActivity, summariseProgress } from '../utils/progress'

export function Dashboard({ progress, today, firstName, selfService }: { progress: ApprenticeProgress; today: string; firstName?: string; selfService?: SelfService }) {
  const { apprentice, academicRecords, certifications, apprenticeSkills } = progress
  const summary = summariseProgress(progress, today)
  const activity = recentActivity(progress)
  const [submissions, setSubmissions] = useState<Submission[]>()
  const [submissionError, setSubmissionError] = useState(false)
  useEffect(() => {
    if (!selfService) return
    let current = true
    void selfService.own().then(result => { if (current) setSubmissions(result?.submissions) },
      () => { if (current) setSubmissionError(true) })
    return () => { current = false }
  }, [selfService])
  const awaitingAssessments = academicRecords.filter(row => row.submissionDueOn && !row.submittedOn)
    .sort((a, b) => a.submissionDueOn!.localeCompare(b.submissionDueOn!))
  const certificationTargets = certifications.filter(row => row.status !== 'achieved')
    .sort((a, b) => (a.targetOn ?? '9999').localeCompare(b.targetOn ?? '9999'))
  const evidenceNeeded = evidenceCoverage(apprenticeSkills).gap
  const pending = submissions?.filter(row => row.status === 'Submitted' || row.status === 'Under review').length
  const toAmend = submissions?.filter(row => row.status === 'Returned for amendment').length
  const metrics = [
    {
      title: 'Average mark', value: summary.average === null ? '—' : `${summary.average}%`,
      detail: `Across ${summary.marked} marked assessments`, icon: GraduationCap, colour: 'mint', to: '/academic',
    },
    {
      title: 'Certifications', value: `${summary.achieved} / ${certifications.length}`,
      detail: 'Certifications achieved', icon: Award, colour: 'lavender', to: '/certifications',
    },
    {
      title: 'Upcoming deadlines', value: summary.due, detail: 'Due in the next 14 days',
      icon: CalendarDays, colour: 'sand', to: '/deadlines',
    },
    {
      title: 'Skills & KSBs', value: `${summary.evidenced} / ${apprenticeSkills.length}`,
      detail: 'Skills evidenced', icon: ListChecks, colour: 'blue', to: '/skills',
    },
  ]

  return (
    <>
      <DashboardBanner label={`Level ${apprentice.level} · ${apprentice.programme}`}
        name={firstName ?? apprentice.preferredName} description="See how you’re progressing and what’s coming up next." />

      <section className="metric-grid" aria-label="Apprenticeship at a glance">
        {metrics.map(({ title, value, detail, icon: Icon, colour, to }) => (
          <Link className="metric" to={to} key={title}>
            <div className="metric-top"><span className={`icon-tile ${colour}`}><Icon size={20} aria-hidden="true" /></span><ArrowRight size={16} aria-hidden="true" /></div>
            <h2>{title}</h2>
            <p className="metric-value">{value}</p>
            <p className="metric-detail">{detail}</p>
          </Link>
        ))}
      </section>

      <div className="dashboard-grid">
        <Panel title="Outstanding actions" link={{ to: '/self-service', label: 'View profile and submissions' }}>
          <ul className="record-list">
            {awaitingAssessments.slice(0, 3).map(row => <li className="record-row" key={row.id}>
              <div className="record-copy"><strong>{row.assessment}</strong>
                <p>{submissionStatus(row, today)} · Due {formatDate(row.submissionDueOn!)}</p></div>
            </li>)}
            <li className="record-row"><Link to="/skills">{evidenceNeeded} assigned {evidenceNeeded === 1 ? 'skill needs' : 'skills need'} evidence</Link></li>
            {selfService && submissions && <li className="record-row">
              <Link to="/self-service">{pending} awaiting review · {toAmend} returned for amendment</Link>
            </li>}
          </ul>
          {selfService && submissionError && <p role="status">Submission counts are unavailable.</p>}
          {selfService && <div className="admin-actions">
            <Link className="secondary-button" to="/self-service?type=academic">Record submission</Link>
            <Link className="secondary-button" to="/self-service?type=skill">Prepare evidence</Link>
            <Link className="secondary-button" to="/self-service?type=reflection">Prepare for review</Link>
          </div>}
        </Panel>
        <Panel title="Certification targets" link={{ to: '/certifications', label: 'View certifications' }}>
          {certificationTargets.length ? <ul className="record-list">{certificationTargets.slice(0, 3).map(row =>
            <li className="record-row" key={row.id}><div className="record-copy"><strong>{row.name}</strong>
              <p>{row.targetOn ? `Target ${formatDate(row.targetOn)}` : 'No target date'}</p></div></li>)}</ul>
            : <p className="empty-copy">You have no outstanding certification targets.</p>}
        </Panel>
        <Panel title="Academic performance" description="Marks from your latest assessments"
          link={{ to: '/academic', label: 'View academics' }}>
          <AcademicChart records={academicRecords} />
        </Panel>
        <Panel title="Deadlines & milestones" description={summary.overdue
          ? `${summary.overdue} overdue ${summary.overdue === 1 ? 'milestone' : 'milestones'}`
          : 'Your next open milestones'} link={{ to: '/deadlines', label: 'View deadlines' }}>
          {summary.openMilestones.length ? (
            <ul className="record-list">
              {summary.openMilestones.slice(0, 3).map((item) => (
                <li className="record-row" key={item.id}>
                  <span className="row-icon"><CalendarDays size={17} aria-hidden="true" /></span>
                  <div className="record-copy">
                    <strong>{item.title}</strong>
                    <p>{item.category} · {item.dueOn ? <time dateTime={item.dueOn}>{formatDate(item.dueOn)}</time> : 'No due date'}</p>
                  </div>
                  <MilestoneStatus status={milestoneStatus(item, today)} />
                </li>
              ))}
            </ul>
          ) : <p className="empty-copy">You have no open milestones.</p>}
        </Panel>
        <Panel title="Recent activity" description="The latest updates to your progress">
          {activity.length ? (
            <ul className="record-list">
              {activity.map((item) => (
                <li className="record-row" key={item.id}>
                  <div className="record-copy"><strong>{item.title}</strong><p>{item.detail}</p></div>
                  <time className="row-date" dateTime={item.date}>{formatDate(item.date)}</time>
                </li>
              ))}
            </ul>
          ) : <p className="empty-copy">No activity recorded yet.</p>}
        </Panel>
        <Panel title="Upcoming progress reviews" description="Scheduled reviews with your reviewer"
          link={{ to: '/reviews', label: 'View reviews' }}>
          {summary.upcomingReviews.length ? (
            <ul className="record-list">
              {summary.upcomingReviews.slice(0, 3).map((item) => (
                <li className="record-row" key={item.id}>
                  <span className="row-icon"><CalendarRange size={17} aria-hidden="true" /></span>
                  <div className="record-copy"><strong>{item.title}</strong><p>With {item.reviewer}</p></div>
                  {item.scheduledOn && <time className="row-date" dateTime={item.scheduledOn}>{formatDate(item.scheduledOn)}</time>}
                </li>
              ))}
            </ul>
          ) : <p className="empty-copy">No upcoming reviews are scheduled.</p>}
        </Panel>
      </div>
    </>
  )
}
