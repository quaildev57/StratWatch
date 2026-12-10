export default function FilterBar({ topic, onTopicChange, dateRange, onDateRangeChange }) {
  return (
    <div className="filter-bar" aria-label="Intelligence filters">
      <label>
        <span>Topic</span>
        <select value={topic} onChange={(event) => onTopicChange(event.target.value)}>
          <option value="all">All topics</option>
          <option value="cyber">Cybersecurity</option>
          <option value="geopolitics">Geopolitics</option>
        </select>
      </label>
      <label>
        <span>Period</span>
        <select value={dateRange} onChange={(event) => onDateRangeChange(event.target.value)}>
          <option value="all">Any date</option>
          <option value="7">Past 7 days</option>
          <option value="30">Past 30 days</option>
        </select>
      </label>
    </div>
  )
}
