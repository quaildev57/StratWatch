import { useCallback, useEffect, useMemo, useState } from 'react'
import { getAdvisories, getAttackTactics, getAttackTechniques, getIngestionStatus, getVulnerabilities, requestRefresh, setVulnerabilitySaved } from '../api.js'
import EmptyState from '../components/EmptyState.jsx'
import Icon from '../components/Icon.jsx'
import Panel from '../components/Panel.jsx'

const sections = [
  { key: 'vulnerabilities', label: 'Known exploited vulnerabilities' },
  { key: 'advisories', label: 'CISA advisories' },
  { key: 'attack', label: 'ATT&CK reference' },
]

function dateLabel(value) {
  if (!value) return 'Date not supplied'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Date not supplied' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' }).format(date)
}

function timestampLabel(value) {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function ErrorNotice({ message, onRetry }) {
  return <div className="cyber-error" role="alert"><Icon name="alert" size={17} /><div><strong>Could not load source records</strong><p>{message}</p></div>{onRetry && <button className="text-button" type="button" onClick={onRetry}>Retry</button>}</div>
}

function DataState({ loading, error, rows, emptyTitle, emptyDescription, onRetry }) {
  if (loading) return <div className="cyber-loading" role="status"><span className="loading-mark" />Loading source records…</div>
  if (error) return <ErrorNotice message={error} onRetry={onRetry} />
  if (!rows.length) return <EmptyState icon="database" eyebrow="Awaiting source data" title={emptyTitle} description={emptyDescription} />
  return null
}

export default function CyberIntelligence() {
  const [section, setSection] = useState('vulnerabilities')
  const [search, setSearch] = useState('')
  const [vendor, setVendor] = useState('')
  const [product, setProduct] = useState('')
  const [savedOnly, setSavedOnly] = useState(false)
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [applied, setApplied] = useState({})
  const [page, setPage] = useState(1)
  const [records, setRecords] = useState([])
  const [pagination, setPagination] = useState({ page: 1, pages: 0, total: 0 })
  const [tactics, setTactics] = useState([])
  const [techniques, setTechniques] = useState([])
  const [attackSearch, setAttackSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState(null)
  const [refreshing, setRefreshing] = useState(false)
  const [refreshMessage, setRefreshMessage] = useState('')
  const [sourceStatus, setSourceStatus] = useState([])
  const [sourceStatusError, setSourceStatusError] = useState('')
  const [reload, setReload] = useState(0)
  const [savingCve, setSavingCve] = useState('')
  const [saveError, setSaveError] = useState('')

  const load = useCallback(async (signal) => {
    setLoading(true)
    setError('')
    try {
      if (section === 'attack') {
        const [tacticResult, techniqueResult] = await Promise.all([getAttackTactics(signal), getAttackTechniques(signal)])
        setTactics(tacticResult.data || [])
        setTechniques(techniqueResult.data || [])
      } else {
        const params = { ...applied, page, per_page: 25 }
        const result = section === 'advisories' ? await getAdvisories(params, signal) : await getVulnerabilities(params, signal)
        setRecords(result.data || [])
        setPagination(result.pagination || { page: 1, pages: 0, total: 0 })
      }
    } catch (cause) {
      if (cause.name !== 'AbortError') setError(cause.message || 'An unexpected API error occurred.')
    } finally {
      if (!signal.aborted) setLoading(false)
    }
  }, [section, applied, page, reload])

  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal)
    return () => controller.abort()
  }, [load])

  useEffect(() => {
    const controller = new AbortController()
    getIngestionStatus(controller.signal)
      .then((result) => { setSourceStatusError(''); setSourceStatus((result.data?.sources || []).filter((source) => ['cisa_kev', 'cisa_advisories', 'mitre_attack'].includes(source.key))) })
      .catch((cause) => { if (cause.name !== 'AbortError') setSourceStatusError(cause.message || 'Sync status could not be loaded.') })
    return () => controller.abort()
  }, [])

  const refreshSources = async () => {
    setRefreshing(true)
    setRefreshMessage('Starting CISA and ATT&CK source refresh…')
    try {
      const result = await requestRefresh(['cisa_kev', 'cisa_advisories', 'mitre_attack'])
      const runId = result.data.run_id
      const expectedSources = ['cisa_kev', 'cisa_advisories', 'mitre_attack']
      setRefreshMessage(`Refresh accepted · run ${runId.slice(0, 8)}. This can take a little while.`)
      let attempts = 0
      const poll = async () => {
        attempts += 1
        try {
          const status = await getIngestionStatus()
          const sources = status.data?.sources || []
          setSourceStatus(sources.filter((source) => ['cisa_kev', 'cisa_advisories', 'mitre_attack'].includes(source.key)))
          const runLogs = status.data?.runs?.filter((entry) => entry.run_id === runId) || []
          const runFinished = expectedSources.every((key) => runLogs.some((entry) => entry.source === key && entry.status !== 'running'))
          if (runFinished || attempts >= 90) {
            setRefreshing(false)
            setRefreshMessage(attempts >= 90 ? 'Refresh is taking longer than expected. Check source status for the latest result.' : 'Refresh finished. Source records have been reloaded.')
            setReload((value) => value + 1)
            return
          }
          window.setTimeout(poll, 2000)
        } catch {
          setRefreshing(false)
          setRefreshMessage('Refresh was accepted, but its status could not be checked. Use Settings or retry the status check.')
        }
      }
      window.setTimeout(poll, 1000)
    } catch (cause) {
      setRefreshing(false)
      setRefreshMessage(cause.message || 'Source refresh could not be started.')
    }
  }

  const applyFilters = (event) => {
    event.preventDefault()
    const common = { search, date_from: dateFrom, date_to: dateTo }
    setApplied(section === 'vulnerabilities' ? { ...common, vendor, product, saved: savedOnly ? 'true' : '' } : common)
    setPage(1)
  }

  const filteredTechniques = useMemo(() => {
    const term = attackSearch.trim().toLowerCase()
    if (!term) return techniques
    return techniques.filter((item) => `${item.id} ${item.name} ${item.description || ''} ${item.tactics.join(' ')}`.toLowerCase().includes(term))
  }, [techniques, attackSearch])

  const retry = () => setReload((value) => value + 1)

  const toggleSaved = async (item) => {
    setSavingCve(item.cve_id)
    setSaveError('')
    try {
      const result = await setVulnerabilitySaved(item.cve_id, !item.is_saved)
      const updated = { ...item, is_saved: result.data.is_saved }
      setRecords((current) => current.map((record) => record.cve_id === item.cve_id ? updated : record))
      setSelected((current) => current?.cve_id === item.cve_id ? updated : current)
      if (savedOnly && item.is_saved) setReload((value) => value + 1)
    } catch (cause) {
      setSaveError(cause.message || 'Saved vulnerability state could not be updated.')
    } finally {
      setSavingCve('')
    }
  }

  return (
    <>
      <div className="section-heading cyber-heading">
        <div><p className="eyebrow">Cyber intelligence</p><h1>Vulnerability and advisory monitoring</h1><p className="section-description">CISA source records and MITRE ATT&CK reference data, kept separate from incident attribution.</p></div>
        <button className="primary-button" type="button" onClick={refreshSources} disabled={refreshing}><Icon name="clock" size={15} />{refreshing ? 'Refreshing sources' : 'Refresh sources'}</button>
      </div>
      <div className="cyber-refresh-row" aria-live="polite">
        <span>{refreshMessage || sourceStatusError || 'Source collection is manual. Records appear here after a successful sync.'}</span>
        {sourceStatus.map((source) => <span className={`source-chip source-chip--${source.last_status}`} key={source.key} title={source.last_error || undefined}>{source.publisher}: {source.last_status}{source.last_success_at ? ` · ${timestampLabel(source.last_success_at)}` : ''}{source.last_error && <small>{source.last_error}</small>}</span>)}
      </div>
      {saveError && <p className="cyber-save-error" role="alert">{saveError}</p>}
      <Panel className="cyber-workspace">
        <div className="cyber-tabs" role="tablist" aria-label="Cyber intelligence data">
          {sections.map((item) => <button key={item.key} id={`cyber-tab-${item.key}`} type="button" role="tab" aria-selected={section === item.key} className={`cyber-tab ${section === item.key ? 'cyber-tab--active' : ''}`} onClick={() => { setSection(item.key); setPage(1); setSelected(null) }}>{item.label}</button>)}
        </div>
        {section !== 'attack' && <form className="cyber-filters" onSubmit={applyFilters}>
          <label className="cyber-filter cyber-filter--search"><span>{section === 'vulnerabilities' ? 'Search CVE, vendor, product' : 'Search advisory text'}</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={section === 'vulnerabilities' ? 'CVE-2026-… or keyword' : 'Title or description'} /></label>
          {section === 'vulnerabilities' && <>
            <label className="cyber-filter"><span>Vendor</span><input value={vendor} onChange={(event) => setVendor(event.target.value)} placeholder="Any vendor" /></label>
            <label className="cyber-filter"><span>Product</span><input value={product} onChange={(event) => setProduct(event.target.value)} placeholder="Any product" /></label>
          </>}
          {section === 'vulnerabilities' && <label className="cyber-saved-filter"><input type="checkbox" checked={savedOnly} onChange={(event) => setSavedOnly(event.target.checked)} />Saved vulnerabilities</label>}
          <label className="cyber-filter cyber-filter--date"><span>Added / published from</span><input aria-label="Date from" type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} /></label>
          <label className="cyber-filter cyber-filter--date"><span>To</span><input aria-label="Date to" type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} /></label>
          <button className="secondary-button cyber-apply" type="submit">Apply filters</button>
        </form>}

        {section === 'vulnerabilities' && <>
          <div className="cyber-table-meta"><span>CISA Known Exploited Vulnerabilities Catalog</span><span>{loading ? 'Updating…' : `${pagination.total} source records`}</span></div>
          <div className="table-wrap cyber-table-wrap"><table className="data-table cyber-table"><thead><tr><th scope="col">CVE</th><th scope="col">Vulnerability</th><th scope="col">Vendor / product</th><th scope="col">Added</th><th scope="col">Ransomware use</th><th scope="col">Research</th></tr></thead><tbody>
            {!loading && !error && records.map((item) => <tr key={item.cve_id}><td><button className="record-link mono" type="button" onClick={() => setSelected(item)}>{item.cve_id}</button></td><td><button className="record-link record-name" type="button" onClick={() => setSelected(item)}>{item.name || item.description || 'Name not supplied'}</button></td><td>{item.vendor || 'Not supplied'}<span className="cell-secondary">{item.product || 'Product not supplied'}</span></td><td className="mono">{dateLabel(item.date_added)}</td><td><span className="value-tag">{item.known_ransomware_use || 'Not supplied'}</span></td><td><button className={`save-button${item.is_saved ? ' save-button--active' : ''}`} type="button" disabled={savingCve === item.cve_id} aria-pressed={item.is_saved} onClick={() => toggleSaved(item)}>{item.is_saved ? 'Saved' : 'Save'}</button></td></tr>)}
            {!loading && !error && records.length === 0 && <tr><td colSpan="6"><DataState loading={false} rows={records} emptyTitle="No CISA KEV records found" emptyDescription="Refresh the official catalog or adjust the filters. A KEV listing indicates CISA identifies the vulnerability as exploited; it does not establish an attack against a specific organisation." /></td></tr>}
          </tbody></table>{loading && <DataState loading rows={[]} />}{error && <DataState error={error} rows={[]} onRetry={retry} />}</div>
          <Pagination page={pagination.page} pages={pagination.pages} onChange={setPage} />
        </>}

        {section === 'advisories' && <>
          <div className="cyber-table-meta"><span>Official CISA cybersecurity advisories</span><span>{loading ? 'Updating…' : `${pagination.total} source records`}</span></div>
          <div className="advisory-list">
            {loading && <DataState loading rows={[]} />}{error && <DataState error={error} rows={[]} onRetry={retry} />}
            {!loading && !error && records.length === 0 && <DataState rows={records} emptyTitle="No advisories found" emptyDescription="Refresh the CISA advisory feed or adjust the search and date filters." />}
            {!loading && !error && records.map((item) => <article className="advisory-row" key={item.id}><div className="advisory-date">{dateLabel(item.published_at)}</div><div className="advisory-content"><h3><a href={item.source_url} target="_blank" rel="noreferrer">{item.title}<span className="visually-hidden"> (opens original CISA page)</span></a></h3><p>{item.description || 'The source did not provide a summary.'}</p><div className="advisory-tags"><span className="value-tag">Official CISA advisory</span>{item.identifiers.map((identifier) => <button className="record-link mono" key={identifier} type="button" onClick={() => { setSection('vulnerabilities'); setSearch(identifier); setApplied({ search: identifier }); setPage(1) }}>{identifier}</button>)}</div></div><a className="external-link" href={item.source_url} target="_blank" rel="noreferrer" aria-label={`Open original advisory: ${item.title}`}><Icon name="arrow" size={16} /></a></article>)}
          </div>
          <Pagination page={pagination.page} pages={pagination.pages} onChange={setPage} />
        </>}

        {section === 'attack' && <>
          <div className="attack-intro"><div><strong>ATT&CK is a reference knowledge base</strong><p>Techniques are not automatically attributed to a vulnerability or advisory. Consult the official MITRE pages for context.</p></div><label className="attack-search"><Icon name="search" size={15} /><input value={attackSearch} onChange={(event) => setAttackSearch(event.target.value)} placeholder="Search ID, technique, description" aria-label="Search ATT&CK techniques" /></label></div>
          {loading && <DataState loading rows={[]} />}{error && <DataState error={error} rows={[]} onRetry={retry} />}
          {!loading && !error && <div className="attack-layout"><section className="attack-tactics"><h2>Tactics <span>{tactics.length}</span></h2>{tactics.map((tactic) => <a className="tactic-row" href={tactic.url} target="_blank" rel="noreferrer" key={tactic.id}><span className="mono">{tactic.id}</span><span>{tactic.name}</span></a>)}</section><section className="attack-techniques"><h2>Techniques <span>{filteredTechniques.length} shown · {techniques.length} total</span></h2>{filteredTechniques.length ? filteredTechniques.map((technique) => <article className="technique-row" key={technique.id}><div className="technique-top"><a className="mono record-link" href={technique.url} target="_blank" rel="noreferrer">{technique.id}</a><strong>{technique.name}</strong>{technique.is_subtechnique && <span className="value-tag">Sub-technique</span>}</div><p>{technique.description || 'Description not supplied by MITRE.'}</p><div className="advisory-tags">{technique.tactics.map((id) => <span className="value-tag" key={id}>{tactics.find((item) => item.id === id)?.name || id}</span>)}</div></article>) : <EmptyState icon="search" eyebrow="No matching techniques" title="No ATT&CK entries match" description="Try a technique name, identifier, or tactic label." compact />}</section></div>}
        </>}
      </Panel>
      {selected && <div className="detail-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelected(null) }}><section className="vulnerability-detail" role="dialog" aria-modal="true" aria-labelledby="vuln-detail-title"><div className="detail-heading"><div><p className="eyebrow">CISA KEV record</p><h2 id="vuln-detail-title" className="mono">{selected.cve_id}</h2></div><button className="icon-button" type="button" aria-label="Close vulnerability details" onClick={() => setSelected(null)}>×</button></div><h3>{selected.name || 'Vulnerability name not supplied'}</h3><p className="detail-description">{selected.description || 'CISA did not supply a description.'}</p><dl className="detail-fields"><div><dt>Vendor</dt><dd>{selected.vendor || 'Not supplied'}</dd></div><div><dt>Product</dt><dd>{selected.product || 'Not supplied'}</dd></div><div><dt>Date added</dt><dd>{dateLabel(selected.date_added)}</dd></div><div><dt>Due date</dt><dd>{dateLabel(selected.due_date)}</dd></div><div><dt>Known ransomware campaign use</dt><dd>{selected.known_ransomware_use || 'Not supplied'}</dd></div></dl><p className="detail-caveat">CISA inclusion indicates known exploitation. It does not confirm a specific victim, campaign, or severity.</p><div className="geo-detail-actions"><button className={`secondary-button${selected.is_saved ? ' save-button--active' : ''}`} type="button" disabled={savingCve === selected.cve_id} onClick={() => toggleSaved(selected)}>{selected.is_saved ? 'Remove saved vulnerability' : 'Save for investigation'}</button><a className="secondary-button detail-source" href={selected.source_url} target="_blank" rel="noreferrer">Open original CISA catalogue <Icon name="arrow" size={15} /></a></div></section></div>}
    </>
  )
}

function Pagination({ page, pages, onChange }) {
  if (!pages || pages < 2) return null
  return <nav className="pagination" aria-label="Record pages"><button className="secondary-button" type="button" disabled={page <= 1} onClick={() => onChange(page - 1)}>Previous</button><span>Page {page} of {pages}</span><button className="secondary-button" type="button" disabled={page >= pages} onClick={() => onChange(page + 1)}>Next</button></nav>
}
