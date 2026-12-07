import type { Milestone, MilestoneState } from '../models/progress'
import { shiftDays } from './dates'

export function milestoneStatus({ dueOn, completedOn }: Pick<Milestone, 'dueOn' | 'completedOn'>, today: string): MilestoneState {
  if (completedOn) return 'Complete'
  if (!dueOn) return 'No due date'
  if (dueOn < today) return 'Overdue'
  return dueOn === today ? 'Due today' : 'Upcoming'
}

export function milestoneSummary(records: readonly Pick<Milestone, 'dueOn' | 'completedOn'>[], today: string) {
  const day = new Date(today).getUTCDay()
  const monday = shiftDays(today, -((day + 6) % 7))
  const nextMonday = shiftDays(monday, 7)
  const nextFortnight = shiftDays(today, 14)
  const total = records.length
  let completed = 0, overdue = 0, upcoming = 0, dueToday = 0, dueThisWeek = 0, dueSoon = 0
  for (const record of records) {
    const status = milestoneStatus(record, today)
    if (status === 'Complete') { completed++; continue }
    if (status === 'Overdue') overdue++
    if (status === 'Due today') dueToday++
    if (status === 'Upcoming') upcoming++
    if (record.dueOn && record.dueOn >= monday && record.dueOn < nextMonday) dueThisWeek++
    if (record.dueOn && record.dueOn >= today && record.dueOn < nextFortnight) dueSoon++
  }
  return { total, completed, overdue, upcoming, dueToday, dueThisWeek, dueSoon,
    completionRate: total ? Math.round(completed * 100 / total) : null }
}

export function monthStart(date: string, offset = 0) {
  const month = new Date(date.slice(0, 7) + '-01T00:00:00Z')
  month.setUTCMonth(month.getUTCMonth() + offset)
  return month.toISOString().slice(0, 10)
}

export function calendarDays(month: string) {
  const start = monthStart(month)
  const next = monthStart(start, 1)
  const first = shiftDays(start, -((new Date(start).getUTCDay() + 6) % 7))
  const days: string[] = []
  for (let date = first; date < next || days.length % 7; date = shiftDays(date, 1)) days.push(date)
  return days
}
