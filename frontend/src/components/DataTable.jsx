import EmptyState from './EmptyState.jsx'

export default function DataTable({ columns, rows, emptyTitle, emptyDescription }) {
  return (
    <div className="table-wrap">
      <table className="data-table">
        <thead><tr>{columns.map((column) => <th key={column.key} scope="col">{column.label}</th>)}</tr></thead>
        <tbody>
          {rows.length ? rows.map((row) => (
            <tr key={row.id}>{columns.map((column) => <td key={column.key}>{row[column.key]}</td>)}</tr>
          )) : (
            <tr><td className="table-empty-cell" colSpan={columns.length}>
              <EmptyState icon="database" eyebrow="Awaiting source data" title={emptyTitle} description={emptyDescription} compact />
            </td></tr>
          )}
        </tbody>
      </table>
    </div>
  )
}
