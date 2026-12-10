import { useCallback, useEffect, useState } from 'react'
import { getHealth } from './api.js'
import EmptyState from './components/EmptyState.jsx'
import Icon from './components/Icon.jsx'
import Panel from './components/Panel.jsx'
import Sidebar, { pageTitles } from './components/Sidebar.jsx'
import Topbar from './components/Topbar.jsx'
import CyberIntelligence from './pages/CyberIntelligence.jsx'
import GeopoliticalMonitor from './pages/GeopoliticalMonitor.jsx'
import GlobalIncidentMap from './pages/GlobalIncidentMap.jsx'
import InvestigationWorkspace from './pages/InvestigationWorkspace.jsx'
import ReportWorkspace from './pages/ReportWorkspace.jsx'
import DashboardAnalytics from './pages/DashboardAnalytics.jsx'

const pageContent = {
  sources: { eyebrow: 'Source registry', title: 'Collection sources', description: 'Public source endpoints and their most recent collection status.', icon: 'sources', emptyTitle: 'No source syncs have been recorded', emptyDescription: 'Source details and last successful sync times will appear after ingestion services are configured.' },
}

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

function Overview() { return <DashboardAnalytics /> }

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
          {activePage === 'cyber' && <CyberIntelligence />}
          {activePage === 'geopolitics' && <GeopoliticalMonitor />}
          {activePage === 'map' && <GlobalIncidentMap />}
          {activePage === 'saved' && <InvestigationWorkspace />}
          {activePage === 'reports' && <ReportWorkspace />}
          {pageContent[activePage] && <EmptyPage page={activePage} />}
          {activePage === 'search' && <SearchPage query={searchQuery} />}
          {activePage === 'settings' && <SettingsPage connection={connection} checkedAt={checkedAt} onRetry={retryHealth} />}
          <footer className="page-footer"><span>STRATWATCH</span><span>Public-source research</span><span>Evidence before assessment</span></footer>
        </main>
      </div>
    </div>
  )
}
