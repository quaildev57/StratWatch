import Icon from './Icon.jsx'

function checkedTime(value) {
  if (!value) return 'Not checked yet'
  return new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(value)
}

export default function Topbar({ pageTitle, query, onQueryChange, onSearch, connection, checkedAt, onRetry }) {
  return (
    <header className="topbar">
      <div className="breadcrumb"><span>StratWatch</span><span className="breadcrumb-divider">/</span><strong>{pageTitle}</strong></div>
      <form className="global-search" role="search" onSubmit={onSearch}>
        <Icon name="search" size={17} />
        <input
          type="search"
          aria-label="Search public intelligence records"
          placeholder="Search records, sources, or identifiers"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
        />
        <kbd>ENTER</kbd>
      </form>
      <div className="topbar-status">
        <div className={`connection-state connection-state--${connection}`} role="status">
          <span className="status-light" />
          <span>{connection === 'checking' ? 'Checking' : connection === 'connected' ? 'Connected' : connection === 'degraded' ? 'Degraded' : 'Unavailable'}</span>
          {(connection === 'error' || connection === 'degraded') && <button className="retry-link" type="button" onClick={onRetry}>Retry</button>}
        </div>
        <div className="sync-meta"><span>Last check</span><time>{checkedTime(checkedAt)}</time></div>
      </div>
    </header>
  )
}
