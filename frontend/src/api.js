const API_BASE_URL = import.meta.env?.VITE_API_BASE_URL || 'http://localhost:5000/api'

async function request(path, { allowStatuses = [], ...options } = {}) {
  let response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, options)
  } catch (cause) {
    if (cause.name === 'AbortError') throw cause
    const error = new Error('Could not connect to the StratWatch API.')
    error.cause = cause
    throw error
  }

  let body
  try { body = await response.json() } catch { body = null }
  if (!response.ok && !allowStatuses.includes(response.status)) {
    const error = new Error(body?.error?.message || `The API request failed (${response.status}).`)
    error.status = response.status
    error.body = body
    throw error
  }
  return body
}

function queryString(params = {}) {
  const query = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && String(value).trim() !== '') query.set(key, value)
  })
  const encoded = query.toString()
  return encoded ? `?${encoded}` : ''
}

export async function getHealth(signal) {
  return request('/health', { signal, allowStatuses: [503] })
}

export function getVulnerabilities(params, signal) { return request(`/vulnerabilities${queryString(params)}`, { signal }) }
export function getVulnerability(cveId, signal) { return request(`/vulnerabilities/${encodeURIComponent(cveId)}`, { signal }) }
export function setVulnerabilitySaved(cveId, saved) { return request(`/vulnerabilities/${encodeURIComponent(cveId)}/saved`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ saved }) }) }
export function getAdvisories(params, signal) { return request(`/advisories${queryString(params)}`, { signal }) }
export function getArticles(params, signal) { return request(`/articles${queryString(params)}`, { signal }) }
export function getArticle(articleId, signal) { return request(`/articles/${encodeURIComponent(articleId)}`, { signal }) }
export function setArticleSaved(articleId, saved) {
  return request(`/articles/${encodeURIComponent(articleId)}/saved`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ saved }) })
}
export function getGeographicEvents(params, signal) { return request(`/geography/events${queryString(params)}`, { signal }) }
export function setArticleLocation(articleId, location) {
  return request(`/geography/events/${encodeURIComponent(articleId)}/location`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(location) })
}
export function deleteArticleLocation(articleId) {
  return request(`/geography/events/${encodeURIComponent(articleId)}/location`, { method: 'DELETE' })
}
export function getAttackTactics(signal) { return request('/mitre/tactics', { signal }) }
export function getAttackTechniques(signal) { return request('/mitre/techniques', { signal }) }
export function getIngestionStatus(signal) { return request('/ingestion/status', { signal }) }
export function requestRefresh(sources) {
  return request('/ingestion/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sources }) })
}
export function getInvestigations(params, signal) { return request(`/investigations${queryString(params)}`, { signal }) }
export function createInvestigation(investigation) { return request('/investigations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(investigation) }) }
export function getInvestigation(investigationId, signal) { return request(`/investigations/${encodeURIComponent(investigationId)}`, { signal }) }
export function updateInvestigation(investigationId, changes) { return request(`/investigations/${encodeURIComponent(investigationId)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(changes) }) }
export function addInvestigationNote(investigationId, note) { return request(`/investigations/${encodeURIComponent(investigationId)}/notes`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(note) }) }
export function addInvestigationSource(investigationId, source) { return request(`/investigations/${encodeURIComponent(investigationId)}/sources`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(source) }) }
export function removeInvestigationSource(investigationId, evidenceId) { return request(`/investigations/${encodeURIComponent(investigationId)}/sources/${encodeURIComponent(evidenceId)}`, { method: 'DELETE' }) }
export function getReports(params, signal) { return request(`/reports${queryString(params)}`, { signal }) }
export function createReport(payload) { return request('/reports', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }) }
export function updateReport(reportId, changes) { return request(`/reports/${encodeURIComponent(reportId)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(changes) }) }
export function getReport(reportId, signal) { return request(`/reports/${encodeURIComponent(reportId)}`, { signal }) }
export async function downloadReport(reportId) {
  let response
  try { response = await fetch(`${API_BASE_URL}/reports/${encodeURIComponent(reportId)}/export`) }
  catch (cause) { const error = new Error('Could not connect to the StratWatch API.'); error.cause = cause; throw error }
  if (!response.ok) {
    let body
    try { body = await response.json() } catch { body = null }
    const error = new Error(body?.error?.message || `The API request failed (${response.status}).`)
    error.status = response.status
    throw error
  }
  return response.blob()
}
export function getAnalyticsSummary(period = 90, signal) { return request(`/analytics/summary?period=${encodeURIComponent(period)}`, { signal }) }
export function getSourceRegistry(signal) { return request('/sources', { signal }) }
