import { useCallback, useEffect, useState } from 'react'
import { getAnalyticsSummary } from '../api.js'
import EmptyState from '../components/EmptyState.jsx'
import Panel from '../components/Panel.jsx'
import Plot from '../components/Plot.jsx'

const palette = ['#a4a77a', '#bd9561', '#83958a', '#8b91a0', '#b98e76', '#9a9f70']
const chartLayout = { paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)', font: { color: '#aeb2a8', family: 'Segoe UI, sans-serif', size: 10 }, margin: { l: 42, r: 12, t: 12, b: 42 }, xaxis: { gridcolor: '#30342d', zerolinecolor: '#30342d', tickfont: { color: '#8d9387' } }, yaxis: { gridcolor: '#30342d', zerolinecolor: '#30342d', tickfont: { color: '#8d9387' }, rangemode: 'tozero' }, showlegend: false }

function formatLabel(value) { return value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()) }
function countLabel(value) { return new Intl.NumberFormat().format(value || 0) }

function TrendPanel({ title, description, rows, color }) {
  const data = [{ type: 'bar', x: rows.map((item) => item.month), y: rows.map((item) => item.count), marker: { color }, hovertemplate: '%{x}<br>%{y} records<extra></extra>' }]
  return <Panel title={title} description={description}><div className="analytics-chart"><Plot data={data} layout={{ ...chartLayout, yaxis: { ...chartLayout.yaxis, dtick: 1 } }} config={{ displayModeBar: false, responsive: true }} /></div>{rows.length === 0 && <p className="analytics-overlay-note">No records in the displayed trend period.</p>}</Panel>
}

function DistributionPanel({ title, description, rows, valueLabel = 'records' }) {
  const data = [{ type: 'bar', orientation: 'h', x: rows.map((item) => item.count), y: rows.map((item) => formatLabel(item.label)), marker: { color: rows.map((_, index) => palette[index % palette.length]) }, hovertemplate: `%{y}<br>%{x} ${valueLabel}<extra></extra>` }]
  const layout = { ...chartLayout, margin: { l: 140, r: 15, t: 8, b: 28 }, xaxis: { ...chartLayout.xaxis, dtick: 1 }, yaxis: { ...chartLayout.yaxis, autorange: 'reversed' }, showlegend: false }
  return <Panel title={title} description={description}><div className="analytics-chart analytics-chart--distribution"><Plot data={data} layout={layout} config={{ displayModeBar: false, responsive: true }} /></div>{rows.length === 0 && <p className="analytics-overlay-note">No source records in this period.</p>}</Panel>
}

export default function DashboardAnalytics() {
  const [period, setPeriod] = useState('90')
  const [payload, setPayload] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const load = useCallback(async (signal) => {
    setLoading(true); setError('')
    try { const response = await getAnalyticsSummary(period, signal); setPayload(response.data) }
    catch (cause) { if (cause.name !== 'AbortError') setError(cause.message || 'Analytics could not be loaded.') }
    finally { if (!signal.aborted) setLoading(false) }
  }, [period, retry])
  useEffect(() => { const controller = new AbortController(); load(controller.signal); return () => controller.abort() }, [load])

  if (loading && !payload) return <Panel><p className="analytics-state">Loading database analytics…</p></Panel>
  if (error && !payload) return <Panel><div className="analytics-error" role="alert">{error}</div><button className="secondary-button" type="button" onClick={() => setRetry((value) => value + 1)}>Retry analytics</button></Panel>
  const stats = payload?.record_counts || { articles: 0, advisories: 0, vulnerabilities: 0, total: 0 }
  const dateRange = payload?.period ? `${payload.period.from} – ${payload.period.to}` : ''
  return <>
    <div className="section-heading"><div><p className="eyebrow">Research overview</p><h1>Intelligence overview</h1><p className="section-description">Database-derived collection trends, source coverage, and ingestion health. Charts include source records only.</p></div><label className="analytics-period">Published / added in<select value={period} onChange={(event) => setPeriod(event.target.value)}><option value="30">Past 30 days</option><option value="90">Past 90 days</option><option value="365">Past 365 days</option></select></label></div>
    {error && <p className="analytics-error" role="alert">{error}</p>}
    {loading && payload && <p className="analytics-state" role="status">Updating analytics for the selected period…</p>}
    <div className="analytics-metrics" aria-label="Stored record totals for selected period">
      {[['All records', stats.total], ['GDELT articles', stats.articles], ['CISA advisories', stats.advisories], ['CISA KEV additions', stats.vulnerabilities]].map(([label, value]) => <div className="analytics-metric" key={label}><span>{label}</span><strong>{countLabel(value)}</strong><small>{dateRange}</small></div>)}
    </div>
    {stats.total === 0 && <Panel className="analytics-empty"><EmptyState icon="overview" eyebrow="No records in selected period" title="Analytics are waiting for source data" description="Run a source refresh from Cyber Intelligence or Geopolitical Monitor. Charts remain empty until real source records are stored." compact /></Panel>}
    <div className="analytics-grid">
      <TrendPanel title="KEV additions over time" description={`Monthly CISA date-added counts · selected window ${dateRange}.`} rows={payload?.vulnerability_additions || []} color="#a4a77a" />
      <TrendPanel title="Advisory publications over time" description={`Monthly CISA publication-date counts · selected window ${dateRange}.`} rows={payload?.advisory_publications || []} color="#bd9561" />
      <DistributionPanel title="GDELT articles by topic" description={`Source-assigned topic tags · ${countLabel(stats.articles)} articles in selected period.`} rows={payload?.article_topics || []} />
      <DistributionPanel title="Publisher country metadata" description="Country supplied as GDELT source metadata. This is not the event location." rows={payload?.publisher_country_distribution || []} />
      <DistributionPanel title="Article classifications" description="Stored article source classifications; not an incident verification status." rows={payload?.article_classifications || []} />
      <Panel title="Source coverage" description="Stored records and last collection state by registered source."><div className="analytics-table-wrap"><table className="analytics-table"><thead><tr><th>Source</th><th>Articles</th><th>Advisories</th><th>KEV</th><th>ATT&amp;CK</th><th>Sync state</th></tr></thead><tbody>{(payload?.source_coverage || []).map((source) => <tr key={source.key}><td><strong>{source.name}</strong><small>{source.publisher}</small></td><td>{countLabel(source.counts.articles)}</td><td>{countLabel(source.counts.advisories)}</td><td>{countLabel(source.counts.vulnerabilities)}</td><td>{countLabel(source.counts.attack_techniques)}</td><td><span className={`ingestion-state ingestion-state--${source.last_status}`}>{formatLabel(source.last_status)}</span>{source.last_success_at && <small>Last success {new Date(source.last_success_at).toLocaleString()}</small>}</td></tr>)}</tbody></table>{payload?.source_coverage?.length === 0 && <p className="analytics-overlay-note">No sources are registered.</p>}</div></Panel>
      <Panel title="Ingestion health" description={payload?.ingestion_health?.window || 'Recent source refresh outcomes.'}><div className="ingestion-summary">{Object.entries(payload?.ingestion_health?.counts || {}).map(([label, value]) => <div key={label}><span>{formatLabel(label)}</span><strong>{countLabel(value)}</strong></div>)}</div><ol className="ingestion-list">{(payload?.ingestion_health?.recent || []).map((log, index) => <li key={`${log.source}-${log.started_at}-${index}`}><span><strong>{log.source}</strong><small>{new Date(log.started_at).toLocaleString()} · seen {log.records_seen} · added {log.records_created}</small>{log.error_summary && <em>{log.error_summary}</em>}</span><b className={`ingestion-state ingestion-state--${log.status}`}>{formatLabel(log.status)}</b></li>)}</ol>{payload?.ingestion_health?.recent?.length === 0 && <p className="analytics-overlay-note">No ingestion runs have been recorded.</p>}</Panel>
    </div>
    <p className="analytics-methodology">Geographic values are publisher metadata. Topic counts may overlap because an article can have multiple tags. Advisory/article trends use source publication dates; KEV trends use CISA’s date added. No confirmed incident-category dataset exists yet.</p>
  </>
}
