import { useEffect, useRef, useState } from 'react'
import type { Milestone } from '../models/progress'
import { formatDate, shiftDays } from '../utils/dates'
import { calendarDays, milestoneStatus, monthStart } from '../utils/milestones'
import { MilestoneStatus } from './Status'

const monthLabel = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })

export function MilestoneCalendar({ records, today, onDetails }: {
  records: readonly Milestone[]; today: string; onDetails: (id: string, trigger: HTMLButtonElement) => void
}) {
  const [selected, setSelected] = useState(today)
  const grid = useRef<HTMLDivElement>(null)
  const moveFocus = useRef(false)
  const shownMonth = monthStart(selected)
  const days = calendarDays(shownMonth)
  const byDay = new Map<string, Milestone[]>()
  for (const item of records) {
    if (!item.dueOn) continue
    const entries = byDay.get(item.dueOn) ?? []
    entries.push(item)
    byDay.set(item.dueOn, entries)
  }
  useEffect(() => {
    if (moveFocus.current) grid.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus()
    moveFocus.current = false
  }, [selected])

  return <>
    <div className="admin-actions">
      <button className="secondary-button" type="button" onClick={() => setSelected(monthStart(selected, -1))}>Previous month</button>
      <button className="secondary-button" type="button" onClick={() => setSelected(today)}>Today</button>
      <button className="secondary-button" type="button" onClick={() => setSelected(monthStart(selected, 1))}>Next month</button>
    </div>
    <p className="calendar-month" aria-live="polite">{monthLabel.format(new Date(shownMonth))}</p>
    <div className="milestone-calendar" ref={grid} role="group" aria-label="Calendar dates">
      {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => <span key={day} aria-hidden="true">{day}</span>)}
      {days.map(day => {
        const count = byDay.get(day)?.length ?? 0
        return <button type="button" key={day} className="calendar-day" data-other-month={monthStart(day) !== shownMonth}
          aria-label={`${formatDate(day)}, ${count} ${count === 1 ? 'milestone' : 'milestones'}`}
          aria-current={day === today ? 'date' : undefined} aria-pressed={selected === day}
          tabIndex={selected === day ? 0 : -1} onClick={() => {
            moveFocus.current = monthStart(day) !== shownMonth
            setSelected(day)
          }}
          onKeyDown={(event) => {
            const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }
            const offset = offsets[event.key]
            if (offset === undefined) return
            event.preventDefault()
            moveFocus.current = true
            setSelected(shiftDays(day, offset))
          }}>
          {Number(day.slice(8))}{count > 0 && <span className="calendar-milestone-dot" aria-hidden="true" />}
        </button>
      })}
    </div>
    <p className="calendar-key"><span className="calendar-milestone-dot" aria-hidden="true" /> Milestones due on this date</p>
    <h3>Milestones on <time dateTime={selected}>{formatDate(selected)}</time></h3>
    {byDay.get(selected)?.length ? <ul className="record-list">
      {byDay.get(selected)?.map(row => <li className="record-row" key={row.id}>
        <button className="text-link" type="button" onClick={event => onDetails(row.id, event.currentTarget)}>{row.title}</button>
        <MilestoneStatus status={milestoneStatus(row, today)} />
      </li>)}
    </ul> : <p className="empty-copy">No milestones match this date.</p>}
  </>
}
