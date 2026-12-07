import type { AcademicRecord } from '../models/progress'
import { formatDate, formatMonth } from '../utils/dates'
import { hasDatedMark } from '../utils/progress'

export function AcademicChart({ records }: { records: readonly AcademicRecord[] }) {
  const recent = records.filter(hasDatedMark)
    .sort((first, second) => first.markedOn.localeCompare(second.markedOn))
    .slice(-6)

  if (!recent.length) return <p className="empty-copy">No dated marks to display.</p>

  return (
    <figure className="academic-chart">
      <figcaption className="sr-only">Marks for up to six most recently marked assessments, in date order.</figcaption>
      <div className="chart-axis" aria-hidden="true">
        <span>100%</span><span>75%</span><span>50%</span><span>25%</span><span>0%</span>
      </div>
      <div className="chart-grid" aria-hidden="true" />
      <ol className="chart-bars">
        {recent.map((record) => (
          <li key={record.id} className="chart-column">
            <span className="sr-only">{record.assessment}, {record.module}, {formatDate(record.markedOn)}: {record.mark}%</span>
            <div className="chart-track" aria-hidden="true">
              <div className="chart-bar" style={{ height: `${record.mark}%` }}>
                <span>{record.mark}%</span>
              </div>
            </div>
            <span className="chart-month" aria-hidden="true">{formatMonth(record.markedOn)}</span>
          </li>
        ))}
      </ol>
      <div className="chart-legend">
        {recent.length > 1 && <span>Earlier marks</span>}<span>Latest mark</span>
      </div>
    </figure>
  )
}
