export function ChartBar({ percentage, label }: { percentage: number; label: string }) {
  return <div className="chart-track" aria-hidden="true">
    <div className="chart-bar" style={{ height: `${percentage}%` }}><span>{label}</span></div>
  </div>
}
