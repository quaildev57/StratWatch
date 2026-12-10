import { useEffect, useState } from 'react'
import { getAdvisories, getArticles, getInvestigations, getVulnerabilities } from '../api.js'
import Panel from '../components/Panel.jsx'

const dateLabel = (value) => value ? new Date(value).toLocaleDateString() : 'Date not supplied'

export default function GlobalSearch({ query, onNavigate }) {
  const [groups, setGroups] = useState([])
  const [totals, setTotals] = useState({})
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!query) { setGroups([]); setTotals({}); setError(''); return undefined }
    const controller = new AbortController()
    setLoading(true); setError('')
    Promise.all([
      getArticles({ search: query, per_page: 10 }, controller.signal),
      getAdvisories({ search: query, per_page: 10 }, controller.signal),
      getVulnerabilities({ search: query, per_page: 10 }, controller.signal),
      getInvestigations({ search: query, per_page: 10 }, controller.signal),
    ]).then(([articles, advisories, vulnerabilities, investigations]) => {
      setGroups([
        { key: 'articles', label: 'Reported articles', items: articles.data.map((item) => ({ id: item.id, title: item.title, detail: `${item.publisher || 'Publisher not supplied'} · ${dateLabel(item.published_at)}`, url: item.url })) },
        { key: 'advisories', label: 'CISA advisories', items: advisories.data.map((item) => ({ id: item.id, title: item.title, detail: `CISA · ${dateLabel(item.published_at)}`, url: item.source_url })) },
        { key: 'vulnerabilities', label: 'CISA KEV vulnerabilities', items: vulnerabilities.data.map((item) => ({ id: item.cve_id, title: `${item.cve_id} · ${item.name || item.description || 'Name not supplied'}`, detail: `${item.vendor || 'Vendor not supplied'} · ${item.product || 'Product not supplied'} · Added ${dateLabel(item.date_added)}`, url: item.source_url })) },
        { key: 'investigations', label: 'Saved investigations', items: investigations.data.map((item) => ({ id: item.id, title: item.title, detail: `${item.status} · ${item.evidence_count} linked sources`, investigation: true })) },
      ])
      setTotals({ articles: articles.pagination.total, advisories: advisories.pagination.total, vulnerabilities: vulnerabilities.pagination.total, investigations: investigations.pagination.total })
    }).catch((cause) => { if (cause.name !== 'AbortError') setError(cause.message || 'Search failed.') })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [query])

  return <>
    <div className="section-heading"><div><p className="eyebrow">Global search</p><h1>Search records</h1><p className="section-description">{query ? `Results for “${query}” across stored source records and investigations.` : 'Search by keyword, CVE identifier, publisher, or investigation title.'}</p></div></div>
    {loading && <p className="analytics-state" role="status">Searching stored records…</p>}
    {error && <p className="analytics-error" role="alert">{error}</p>}
    {!query && <Panel><p className="search-guidance">Enter a search term in the top navigation to search collected articles, CISA advisories, KEV vulnerabilities, and investigations.</p></Panel>}
    {query && !loading && !error && <div className="search-groups">{groups.map((group) => <Panel key={group.key} title={group.label} description={`${totals[group.key] || 0} matching records · showing up to 10`}><ul className="global-search-results">{group.items.map((item) => <li key={item.id}><div><strong>{item.title}</strong><small>{item.detail}</small></div>{item.investigation ? <button className="record-link" type="button" onClick={() => onNavigate('saved')}>Open workspace</button> : <a href={item.url} target="_blank" rel="noreferrer">Open source ↗</a>}</li>)}</ul>{group.items.length === 0 && <p className="search-guidance">No matching records in this category.</p>}</Panel>)}</div>}
  </>
}
