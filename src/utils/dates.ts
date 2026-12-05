const ukDay = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Europe/London',
})
const displayDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
})
const displayMonth = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' })

export function ukToday(now = new Date()) {
  const parts = Object.fromEntries(ukDay.formatToParts(now).map(({ type, value }) => [type, value]))
  return `${parts.year}-${parts.month}-${parts.day}`
}

export function shiftDays(day: string, offset: number) {
  const date = new Date(day)
  date.setUTCDate(date.getUTCDate() + offset)
  return date.toISOString().slice(0, 10)
}

export function formatDate(day: string) {
  return displayDate.format(new Date(day))
}

export function formatMonth(day: string) {
  return displayMonth.format(new Date(day))
}
