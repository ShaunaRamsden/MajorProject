import type { ReactNode } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'

interface Column<RecordType> {
  title: string
  key?: string
  cell: (record: RecordType) => ReactNode
  sort?: { direction?: 'ascending' | 'descending'; onClick: () => void }
}

export function RecordTable<RecordType extends { id: string }>({
  label, rows, columns, empty,
}: {
  label: string
  rows: readonly RecordType[]
  columns: readonly Column<RecordType>[]
  empty: string
}) {
  if (!rows.length) return <p className="empty-copy" role="status">{empty}</p>

  return (
    <div className="table-scroll" role="region" aria-label={`${label} table`} tabIndex={0}>
      <table>
        <caption className="sr-only">{label}</caption>
        <thead>
          <tr>{columns.map(({ title, key, sort }) => {
            const Icon = sort?.direction === 'ascending' ? ArrowUp : sort?.direction === 'descending' ? ArrowDown : ArrowUpDown
            return <th scope="col" key={key ?? title} aria-sort={sort?.direction}>{sort
              ? <button className="sort-button" type="button" onClick={sort.onClick}>{title}<Icon size={14} aria-hidden="true" /></button>
              : title}</th>
          })}</tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              {columns.map((column, index) => index === 0
                ? <th scope="row" key={column.key ?? column.title}>{column.cell(row)}</th>
                : <td key={column.key ?? column.title}>{column.cell(row)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
