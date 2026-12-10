import { useCallback, useEffect, useMemo, useState } from 'react'
import { getArticles, getIngestionStatus, requestRefresh, setArticleSaved } from '../api.js'
import EmptyState from '../components/EmptyState.jsx'
import Icon from '../components/Icon.jsx'
import Panel from '../components/Panel.jsx'

const topics = [
  ['international_relations', 'International relations'],
  ['defence_military', 'Defence and military'],
  ['cybersecurity', 'Cybersecurity'],
  ['critical_infrastructure', 'Critical infrastructure'],
  ['sanctions_trade', 'Sanctions and trade'],
  ['regional_security', 'Regional security'],
  ['political_developments', 'Political developments'],
]

function formatDate(value, includeTime = false) {
  if (!value) return 'Date not supplied'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Date not supplied'
  return new Intl.DateTimeFormat(undefined, includeTime ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'medium', timeZone: 'UTC' }).format(date)
}

function ApiState({ loading, error, rows, onRetry }) {
  if (loading) return <div className="geo-loading" role="status"><span className="loading-mark" />Loading GDELT articles…</div>
  if (error) return <div className="cyber-error" role="alert"><Icon name="alert" size={17} /><div><strong>Could not load GDELT articles</strong><p>{error}</p></div><button className="text-button" type="button" onClick={onRetry}>Retry</button></div>
  if (!rows.length) return <EmptyState icon="globe" eyebrow="Awaiting source data" title="No reported articles found" description="Refresh GDELT discovery or change the selected filters. GDELT results are news leads, not verified events; consult each original publisher." />
  return null
}

export default function GeopoliticalMonitor() {
  const [search, setSearch] = useState('')
  const [publisher, setPublisher] = useState('')
  const [publisherCountry, setPublisherCountry] = useState('')
  const [topic, setTopic] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [savedOnly, setSavedOnly] = useState(false)
  const [applied, setApplied] = useState({})
  const [page, setPage] = useState(1)
  const [articles, setArticles] = useState([])
  const [pagination, setPagination] = useState({ page: 1, pages: 0, total: 0 })
  const [selected, setSelected] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const [refreshMessage, setRefreshMessage] = useState('')
  const [sourceStatus, setSourceStatus] = useState(null)
  const [savePending, setSavePending] = useState(false)
  const [saveError, setSaveError] = useState('')

  const load = useCallback(async (signal) => {
    setLoading(true)
    setError('')
    try {
      const result = await getArticles({ ...applied, page, per_page: 25 }, signal)
      setArticles(result.data || [])
      setPagination(result.pagination || { page: 1, pages: 0, total: 0 })
    } catch (cause) {
      if (cause.name !== 'AbortError') setError(cause.message || 'An unexpected API error occurred.')
    } finally {
      if (!signal.aborted) setLoading(false)
    }
  }, [applied, page, reload])

  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal)
    return () => controller.abort()
  }, [load])

  useEffect(() => {
    const controller = new AbortController()
    getIngestionStatus(controller.signal)
      .then((result) => setSourceStatus((result.data?.sources || []).find((source) => source.key === 'gdelt') || null))
      .catch((cause) => { if (cause.name !== 'AbortError') setSourceStatus({ last_status: 'unavailable', last_error: cause.message }) })
    return () => controller.abort()
  }, [])

  const refresh = async () => {
    setRefreshing(true)
    setRefreshMessage('Requesting GDELT topic searches…')
    try {
      const accepted = await requestRefresh(['gdelt'])
      const runId = accepted.data.run_id
      setRefreshMessage(`GDELT refresh accepted · run ${runId.slice(0, 8)}. The seven topic searches are paced and may take over a minute.`)
      let attempts = 0
      const poll = async () => {
        attempts += 1
        try {
          const result = await getIngestionStatus()
          const data = result.data
          const source = data.sources.find((entry) => entry.key === 'gdelt') || null
          setSourceStatus(source)
          const run = data.runs.find((entry) => entry.run_id === runId && entry.source === 'gdelt')
          if ((run && run.status !== 'running') || attempts >= 100) {
            setRefreshing(false)
            setRefreshMessage(attempts >= 100 ? 'GDELT refresh is taking longer than expected. Check the source status below.' : `GDELT refresh ${run.status}. ${run.records_created} new articles; ${run.records_updated} updated.`)
            setReload((value) => value + 1)
            return
          }
          window.setTimeout(poll, 2000)
        } catch (cause) {
          setRefreshing(false)
          setRefreshMessage(`Could not check refresh status: ${cause.message}`)
        }
      }
      window.setTimeout(poll, 1000)
    } catch (cause) {
      setRefreshing(false)
      setRefreshMessage(cause.message || 'GDELT refresh could not be started.')
    }
  }

  const applyFilters = (event) => {
    event.preventDefault()
    setApplied({ search, publisher, publisher_country: publisherCountry, topic, date_from: dateFrom, date_to: dateTo, saved: savedOnly ? 'true' : '' })
    setPage(1)
  }

  const save = async (article, isSaved) => {
    setSavePending(true)
    setSaveError('')
    try {
      await setArticleSaved(article.id, !isSaved)
      setArticles((current) => current.map((entry) => entry.id === article.id ? { ...entry, is_saved: !isSaved } : entry))
      setSelected((current) => current?.id === article.id ? { ...current, is_saved: !isSaved } : current)
      if (savedOnly && isSaved) setReload((value) => value + 1)
    } catch (cause) {
      setSaveError(cause.message || 'Article save could not be updated.')
    } finally {
      setSavePending(false)
    }
  }

  const retry = () => setReload((value) => value + 1)
  const topicLabel = useMemo(() => Object.fromEntries(topics), [])

  return <>
    <div className="section-heading geo-heading">
      <div><p className="eyebrow">Geopolitical monitor</p><h1>Reported developments, with context</h1><p className="section-description">Discover public reporting across security and international affairs. Article-derived topics are leads for research, not confirmed facts.</p></div>
      <button className="primary-button" type="button" onClick={refresh} disabled={refreshing}><Icon name="clock" size={15} />{refreshing ? 'Searching GDELT' : 'Refresh GDELT'}</button>
    </div>
    <div className="geo-status-row" aria-live="polite"><span>{refreshMessage || 'GDELT discovery uses seven topic queries over the most recent seven days.'}</span>{sourceStatus && <span className={`source-chip source-chip--${sourceStatus.last_status}`}>GDELT: {sourceStatus.last_status}{sourceStatus.last_success_at ? ` · ${formatDate(sourceStatus.last_success_at, true)}` : ''}{sourceStatus.last_error && <small>{sourceStatus.last_error}</small>}</span>}</div>
    <Panel className="geo-workspace">
      <form className="geo-filters" onSubmit={applyFilters}>
        <label className="cyber-filter geo-filter--search"><span>Keyword</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search titles and publishers" /></label>
        <label className="cyber-filter"><span>Research topic</span><select value={topic} onChange={(event) => setTopic(event.target.value)}><option value="">All topics</option>{topics.map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>
        <label className="cyber-filter"><span>Publisher</span><input value={publisher} onChange={(event) => setPublisher(event.target.value)} placeholder="Any publisher" /></label>
        <label className="cyber-filter"><span>Publisher country</span><input value={publisherCountry} onChange={(event) => setPublisherCountry(event.target.value)} placeholder="GDELT source country" /></label>
        <label className="cyber-filter geo-date"><span>From</span><input aria-label="Date from" type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} /></label>
        <label className="cyber-filter geo-date"><span>To</span><input aria-label="Date to" type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} /></label>
        <label className="saved-filter"><input type="checkbox" checked={savedOnly} onChange={(event) => setSavedOnly(event.target.checked)} />Saved articles only</label>
        <button className="secondary-button geo-apply" type="submit">Apply filters</button>
      </form>
      <p className="geo-country-note">Publisher country reflects GDELT source metadata. It is not an article’s event location.</p>
      <div className="geo-feed-meta"><span>{savedOnly ? 'Saved article collection' : 'Chronological discovery feed'}</span><span>{loading ? 'Updating…' : `${pagination.total} articles · page ${pagination.page} of ${Math.max(pagination.pages, 1)}`}</span></div>
      <section className="geo-feed" aria-label="GDELT article results">
        {loading && <ApiState loading rows={[]} />}
        {error && <ApiState error={error} rows={[]} onRetry={retry} />}
        {!loading && !error && !articles.length && <ApiState rows={articles} />}
        {!loading && !error && articles.map((article) => <article className="geo-article" key={article.id}>
          <div className="geo-article-meta"><time>{formatDate(article.published_at, true)}</time><span>{article.publisher || 'Publisher not supplied'}</span>{article.source_metadata?.sourceCountry && <span>Source country: {article.source_metadata.sourceCountry}</span>}</div>
          <div className="geo-article-main"><button className="geo-title-button" type="button" onClick={() => { setSelected(article); setSaveError('') }}>{article.title}</button><p>{article.description || 'GDELT discovery did not provide an article summary. Open the original publisher source for the full report.'}</p>
            <div className="geo-tags"><span className="value-tag">Reported news</span>{article.topics.map((key) => <span className="value-tag" key={key}>{topicLabel[key] || key}</span>)}</div>
          </div>
          <div className="geo-actions"><button type="button" className={`save-button${article.is_saved ? ' save-button--active' : ''}`} aria-label={article.is_saved ? 'Remove saved article' : 'Save article for later investigation'} aria-pressed={article.is_saved} onClick={() => save(article, article.is_saved)} disabled={savePending}>{article.is_saved ? 'Saved' : 'Save'}</button><a href={article.url} target="_blank" rel="noreferrer" className="external-link" aria-label={`Open original article: ${article.title}`}><Icon name="arrow" size={16} /></a></div>
        </article>)}
      </section>
      {pagination.pages > 1 && <nav className="pagination" aria-label="Article pages"><button className="secondary-button" type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page} of {pagination.pages}</span><button className="secondary-button" type="button" disabled={page >= pagination.pages} onClick={() => setPage(page + 1)}>Next</button></nav>}
    </Panel>
    {selected && <div className="detail-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelected(null) }}><section className="geo-detail" role="dialog" aria-modal="true" aria-labelledby="article-detail-title"><div className="detail-heading"><div><p className="eyebrow">Reported news · GDELT discovery</p><time>{formatDate(selected.published_at, true)}</time></div><button className="icon-button" type="button" aria-label="Close article details" onClick={() => setSelected(null)}>×</button></div><h2 id="article-detail-title">{selected.title}</h2><p className="geo-detail-publisher">{selected.publisher || 'Publisher not supplied'}{selected.source_metadata?.sourceCountry ? ` · Source country: ${selected.source_metadata.sourceCountry}` : ''}</p><p className="geo-detail-description">{selected.description || 'GDELT provided no article summary. The original article is the authoritative text.'}</p><div className="geo-tags">{selected.topics.map((key) => <span className="value-tag" key={key}>{topicLabel[key] || key}</span>)}</div><p className="detail-caveat">A discovery result is not independent confirmation. Publisher country is not event location, and this record does not assign responsibility for a reported development.</p>{saveError && <p className="geo-save-error" role="alert">{saveError}</p>}<div className="geo-detail-actions"><button className={`secondary-button${selected.is_saved ? ' save-button--active' : ''}`} type="button" onClick={() => save(selected, selected.is_saved)} disabled={savePending}>{selected.is_saved ? 'Remove from saved articles' : 'Save for later investigation'}</button><a className="secondary-button" href={selected.url} target="_blank" rel="noreferrer">Open original article <Icon name="arrow" size={15} /></a></div></section></div>}
  </>
}
