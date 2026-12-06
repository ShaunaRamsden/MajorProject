import { ArrowRight, Award, CalendarDays, CalendarRange, GraduationCap, ListChecks } from 'lucide-react'
import { Link } from 'react-router-dom'
import { AcademicChart } from '../components/AcademicChart'
import { Panel } from '../components/Panel'
import { MilestoneStatus } from '../components/Status'
import type { ApprenticeProgress } from '../models/progress'
import { formatDate } from '../utils/dates'
import { milestoneStatus, recentActivity, summariseProgress } from '../utils/progress'

export function Dashboard({ progress, today, firstName }: { progress: ApprenticeProgress; today: string; firstName?: string }) {
  const { apprentice, academicRecords, certifications, apprenticeSkills } = progress
  const summary = summariseProgress(progress, today)
  const activity = recentActivity(progress)
  const metrics = [
    {
      title: 'Average mark', value: summary.average === null ? '—' : `${summary.average}%`,
      detail: `Across ${academicRecords.length} marked assessments`, icon: GraduationCap, colour: 'mint', to: '/academic',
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
      <section className="welcome" aria-labelledby="welcome-title">
        <div className="welcome-copy">
          <p>Level {apprentice.level} · {apprentice.programme}</p>
          <h1 id="welcome-title">Welcome back, {firstName ?? apprentice.preferredName}</h1>
          <p>See how you’re progressing and what’s coming up next.</p>
        </div>
        <div className="welcome-art" aria-hidden="true"><span /><span /><span /><span /></div>
      </section>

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
                    <p>{item.category} · <time dateTime={item.dueOn}>{formatDate(item.dueOn)}</time></p>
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
                  <time className="row-date" dateTime={item.scheduledOn}>{formatDate(item.scheduledOn)}</time>
                </li>
              ))}
            </ul>
          ) : <p className="empty-copy">No upcoming reviews are scheduled.</p>}
        </Panel>
      </div>
    </>
  )
}
