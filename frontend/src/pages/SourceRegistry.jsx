import { useCallback, useEffect, useState } from 'react'
import { getIngestionStatus, requestRefresh } from '../api.js'
import Panel from '../components/Panel.jsx'

function formatDate(value) { return value ? new Date(value).toLocaleString() : 'Never' }
function label(value) { return value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()) }

export default function SourceRegistry() {
  const [sources, setSources] = useState([])
  const [runs, setRuns] = useState([])
  const [loading, setLoading] = useState(true)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [reload, setReload] = useState(0)
  const load = useCallback(async (signal) => {
    setLoading(true); setError('')
    try { const response = await getIngestionStatus(signal); setSources(response.data.sources || []); setRuns(response.data.runs || []) }
    catch (cause) { if (cause.name !== 'AbortError') setError(cause.message || 'Source registry could not be loaded.') }
    finally { if (!signal.aborted) setLoading(false) }
  }, [reload])
  useEffect(() => { const controller = new AbortController(); load(controller.signal); return () => controller.abort() }, [load])
  const refresh = async () => {
    setPending(true); setError(''); setMessage('')
    try { const response = await requestRefresh(); setMessage(`Refresh accepted · run ${response.data.run_id}`); setReload((value) => value + 1) }
    catch (cause) { setError(cause.message || 'Refresh request failed.') }
    finally { setPending(false) }
  }
  return <>
    <div className="section-heading"><div><p className="eyebrow">Source registry</p><h1>Collection sources</h1><p className="section-description">Public endpoints, source classifications, and collection health for each configured integration.</p></div><button className="secondary-button" type="button" onClick={refresh} disabled={pending || loading}>{pending ? 'Requesting…' : 'Refresh all sources'}</button></div>
    {error && <p className="workspace-error" role="alert">{error}</p>}{message && <p className="workspace-success" role="status">{message}</p>}
    <Panel title="Configured public sources" description={loading ? 'Loading registry…' : `${sources.length} configured integrations.`}>
      {!loading && sources.length > 0 && <div className="source-registry-list">{sources.map((source) => <article className="source-registry-row" key={source.key}><div className="source-registry-main"><div><h3>{source.name}</h3><p>{source.publisher} · {label(source.type)}</p></div><span className={`ingestion-state ingestion-state--${source.last_status}`}>{label(source.last_status)}</span></div><a className="source-registry-url" href={source.url} target="_blank" rel="noreferrer">{source.url}</a><div className="source-registry-meta"><span>Last attempt <time>{formatDate(source.last_attempt_at)}</time></span><span>Last successful sync <time>{formatDate(source.last_success_at)}</time></span>{source.source_updated_at && <span>Source updated <time>{formatDate(source.source_updated_at)}</time></span>}</div>{source.last_error && <p className="source-registry-error">{source.last_error}</p>}</article>)}</div>}
      {!loading && sources.length === 0 && !error && <p className="search-guidance">No public source integrations are configured.</p>}
    </Panel>
    <Panel title="Recent collection runs" description="Newest first; failed and partial attempts remain visible.">
      {loading && <p className="search-guidance">Loading ingestion history…</p>}
      {!loading && runs.length > 0 && <ol className="ingestion-list source-run-list">{runs.slice(0, 20).map((run, index) => <li key={`${run.run_id}-${run.source}-${index}`}><span><strong>{run.source}</strong><small>{formatDate(run.started_at)} · {run.records_seen} seen · {run.records_created} added · {run.records_updated} updated</small>{run.error && <em>{run.error}</em>}</span><b className={`ingestion-state ingestion-state--${run.status}`}>{label(run.status)}</b></li>)}</ol>}
      {!loading && runs.length === 0 && <p className="search-guidance">No collection runs have been recorded. Use Refresh all sources to request the first collection.</p>}
    </Panel>
  </>
}
