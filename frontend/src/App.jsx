import { useCallback, useEffect, useMemo, useState } from 'react'
import { getHealth } from './api.js'
import DataTable from './components/DataTable.jsx'
import EmptyState from './components/EmptyState.jsx'
import FilterBar from './components/FilterBar.jsx'
import Icon from './components/Icon.jsx'
import Panel from './components/Panel.jsx'
import Sidebar, { pageTitles } from './components/Sidebar.jsx'
import Topbar from './components/Topbar.jsx'

const pageContent = {
  cyber: { eyebrow: 'Cyber intelligence', title: 'Vulnerability and advisory monitoring', description: 'Source-attributed vulnerability records, official advisories, and ATT&CK references.', icon: 'cyber', emptyTitle: 'Cyber records are not connected yet', emptyDescription: 'CISA KEV, official advisories, and ATT&CK references will appear here after source ingestion is configured.' },
  geopolitics: { eyebrow: 'Geopolitical monitor', title: 'Reported developments, with context', description: 'A research feed for public reporting, official statements, and source metadata.', icon: 'globe', emptyTitle: 'No articles have been collected', emptyDescription: 'Articles will retain their publisher and original URL. Reporting will remain distinct from confirmed events.' },
  map: { eyebrow: 'Geographic intelligence', title: 'Locations supported by evidence', description: 'Only records with source-supported event locations belong on this map.', icon: 'map', emptyTitle: 'No located records are available', emptyDescription: 'A record will appear here only when reliable source information supports its event location. Unknown locations stay unknown.' },
  reports: { eyebrow: 'Intelligence reports', title: 'Research outputs', description: 'Structured reports that keep evidence, analysis, confidence, and limitations distinct.', icon: 'report', emptyTitle: 'No reports have been saved', emptyDescription: 'Reports created from stored records and researcher notes will be listed here.' },
  sources: { eyebrow: 'Source registry', title: 'Collection sources', description: 'Public source endpoints and their most recent collection status.', icon: 'sources', emptyTitle: 'No source syncs have been recorded', emptyDescription: 'Source details and last successful sync times will appear after ingestion services are configured.' },
  saved: { eyebrow: 'Saved investigations', title: 'Research in progress', description: 'Saved evidence, researcher notes, confidence assessments, and open questions.', icon: 'saved', emptyTitle: 'No investigations have been saved', emptyDescription: 'Articles and vulnerabilities can be attached to investigations once research storage is available.' },
}

const tableColumns = [
  { key: 'record', label: 'Record' },
  { key: 'source', label: 'Source' },
  { key: 'published', label: 'Published' },
  { key: 'classification', label: 'Classification' },
]

function SectionHeading({ eyebrow, title, description, action }) {
  return (
    <div className="section-heading">
      <div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p className="section-description">{description}</p></div>
      {action}
    </div>
  )
}

function StatusRow({ icon, label, value, state = 'neutral' }) {
  return (
    <div className="status-row">
      <span className="status-row-icon"><Icon name={icon} size={16} /></span>
      <span className="status-row-label">{label}</span>
      <span className={`status-value status-value--${state}`}><i />{value}</span>
    </div>
  )
}

function serviceStatus(connection, service) {
  if (connection.status === 'checking') return 'Checking'
  if (connection.status === 'error') return 'Unknown'
  return connection.services?.[service] === 'ok' ? 'Available' : 'Unavailable'
}

function Overview({ connection, checkedAt }) {
  const [topic, setTopic] = useState('all')
  const [dateRange, setDateRange] = useState('all')
  const filterDescription = useMemo(() => {
    const topics = { all: 'all topics', cyber: 'cybersecurity', geopolitics: 'geopolitics' }
    const periods = { all: 'any date', 7: 'the past 7 days', 30: 'the past 30 days' }
    return `Selected: ${topics[topic]} · ${periods[dateRange]}. No records are stored yet, so there is nothing to filter.`
  }, [topic, dateRange])

  return (
    <>
      <SectionHeading eyebrow="Research overview" title="Intelligence overview" description="A source-led view of public cybersecurity and geopolitical reporting." action={<span className="sync-badge"><Icon name="clock" size={14} /> Source sync: not run</span>} />
      <div className="overview-grid">
        <Panel className="panel--records" title="Latest intelligence" description="Stored records appear here with their source and publication date." action={<FilterBar topic={topic} onTopicChange={setTopic} dateRange={dateRange} onDateRangeChange={setDateRange} />}>
          <DataTable columns={tableColumns} rows={[]} emptyTitle="No intelligence records yet" emptyDescription={filterDescription} />
        </Panel>
        <Panel title="Collection status" description="Current connection health and data collection state." className="panel--status">
          <div className="status-list">
            <StatusRow icon="overview" label="Application API" value={serviceStatus(connection, 'api')} state={connection.services?.api === 'ok' ? 'good' : connection.status === 'degraded' ? 'bad' : 'neutral'} />
            <StatusRow icon="database" label="Persistent database" value={serviceStatus(connection, 'database')} state={connection.services?.database === 'ok' ? 'good' : connection.status === 'degraded' ? 'bad' : 'neutral'} />
            <StatusRow icon="sources" label="External sources" value="Not connected" />
          </div>
          <div className="check-footnote"><span>Last connection check</span><time>{checkedAt ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(checkedAt) : 'Not checked yet'}</time></div>
        </Panel>
        <Panel title="Research standard" description="How StratWatch treats source material." className="panel--method">
          <div className="method-note"><span className="method-icon"><Icon name="shield" size={18} /></span><div><strong>Source claims stay attributed</strong><p>News reporting, official statements, and confirmed advisories keep distinct labels.</p></div></div>
          <div className="method-note"><span className="method-icon"><Icon name="map" size={18} /></span><div><strong>Unknowns stay unknown</strong><p>Locations and responsibility are never inferred from publisher details.</p></div></div>
        </Panel>
        <Panel title="Recent activity" description="Collection and research activity, newest first." className="panel--activity">
          <EmptyState icon="clock" eyebrow="No activity" title="Nothing has been collected" description="Sync history will be shown here when a source collection has run." compact />
        </Panel>
      </div>
    </>
  )
}

function EmptyPage({ page }) {
  const content = pageContent[page]
  return <><SectionHeading eyebrow={content.eyebrow} title={content.title} description={content.description} /><Panel className="single-empty-panel"><EmptyState icon={content.icon} eyebrow="Workspace ready" title={content.emptyTitle} description={content.emptyDescription} /></Panel></>
}

function SearchPage({ query }) {
  return <><SectionHeading eyebrow="Global search" title="Search records" description={query ? `Results for “${query}” across stored records and sources.` : 'Search by keyword, CVE identifier, publisher, or source.'} /><Panel className="single-empty-panel"><EmptyState icon="search" eyebrow="No stored records" title="Search is ready when collection is connected" description="There are no source records to search yet. Search will cover stored articles, advisories, vulnerabilities, and investigations." /></Panel></>
}

function SettingsPage({ connection, checkedAt, onRetry }) {
  return (
    <>
      <SectionHeading eyebrow="Workspace settings" title="System status" description="Connection status for this research workspace." />
      <Panel title="Application services" description="Status is checked against the Flask health endpoint." className="settings-panel">
        <div className="status-list settings-status-list">
          <StatusRow icon="overview" label="Application API" value={serviceStatus(connection, 'api')} state={connection.services?.api === 'ok' ? 'good' : connection.status === 'degraded' ? 'bad' : 'neutral'} />
          <StatusRow icon="database" label="Persistent database" value={serviceStatus(connection, 'database')} state={connection.services?.database === 'ok' ? 'good' : connection.status === 'degraded' ? 'bad' : 'neutral'} />
          <StatusRow icon="sources" label="External data collection" value="Not configured" />
          <StatusRow icon="clock" label="Last health check" value={checkedAt ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(checkedAt) : 'Not checked yet'} />
        </div>
        {(connection.status === 'error' || connection.status === 'degraded') && <button className="secondary-button" type="button" onClick={onRetry}>Retry connection check <Icon name="arrow" size={15} /></button>}
      </Panel>
    </>
  )
}

export default function App() {
  const [activePage, setActivePage] = useState('overview')
  const [query, setQuery] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [connection, setConnection] = useState({ status: 'checking', services: {} })
  const [checkedAt, setCheckedAt] = useState(null)
  const [checkAttempt, setCheckAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setConnection({ status: 'checking', services: {} })
    getHealth(controller.signal)
      .then((health) => { setConnection({ status: health.status === 'ok' ? 'connected' : 'degraded', services: health.services || {} }); setCheckedAt(new Date()) })
      .catch((error) => { if (error.name !== 'AbortError') { setConnection({ status: 'error', services: {} }); setCheckedAt(new Date()) } })
    return () => controller.abort()
  }, [checkAttempt])

  const retryHealth = useCallback(() => setCheckAttempt((attempt) => attempt + 1), [])
  const submitSearch = (event) => { event.preventDefault(); setSearchQuery(query.trim()); setActivePage('search') }
  const title = activePage === 'search' ? 'Search' : pageTitles[activePage]

  return (
    <div className="app-shell">
      <Sidebar activePage={activePage} onNavigate={setActivePage} />
      <div className="main-column">
        <Topbar pageTitle={title} query={query} onQueryChange={setQuery} onSearch={submitSearch} connection={connection.status} checkedAt={checkedAt} onRetry={retryHealth} />
        <main className="page-content">
          {activePage === 'overview' && <Overview connection={connection} checkedAt={checkedAt} />}
          {pageContent[activePage] && <EmptyPage page={activePage} />}
          {activePage === 'search' && <SearchPage query={searchQuery} />}
          {activePage === 'settings' && <SettingsPage connection={connection} checkedAt={checkedAt} onRetry={retryHealth} />}
          <footer className="page-footer"><span>STRATWATCH</span><span>Public-source research</span><span>Evidence before assessment</span></footer>
        </main>
      </div>
    </div>
  )
}
