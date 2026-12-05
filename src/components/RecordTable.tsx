import type { ReactNode } from 'react'

interface Column<RecordType> {
  title: string
  cell: (record: RecordType) => ReactNode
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
          <tr>{columns.map((column) => <th scope="col" key={column.title}>{column.title}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              {columns.map((column, index) => index === 0
                ? <th scope="row" key={column.title}>{column.cell(row)}</th>
                : <td key={column.title}>{column.cell(row)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
