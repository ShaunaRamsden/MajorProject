import type { ReactNode } from 'react'
import type { MilestoneState } from '../models/progress'

export function Status({ children, tone = 'neutral' }: {
  children: ReactNode
  tone?: 'neutral' | 'green' | 'amber' | 'red'
}) {
  return <span className={`status status-${tone}`}>{children}</span>
}

export function MilestoneStatus({ status }: { status: MilestoneState }) {
  const tone = { Overdue: 'red', Upcoming: 'amber', Complete: 'green', 'Due today': 'amber', 'No due date': 'neutral' } as const
  return <Status tone={tone[status]}>{status}</Status>
}
