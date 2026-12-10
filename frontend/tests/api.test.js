import test from 'node:test'
import assert from 'node:assert/strict'
import { addInvestigationNote, addInvestigationSource, createInvestigation, createReport, deleteArticleLocation, downloadReport, getAdvisories, getArticles, getAnalyticsSummary, getGeographicEvents, getHealth, getInvestigation, getInvestigations, getReport, getReports, getVulnerability, getVulnerabilities, removeInvestigationSource, requestRefresh, setArticleLocation, setArticleSaved, setVulnerabilitySaved, updateInvestigation, updateReport } from '../src/api.js'

async function withFetch(handler, callback) {
  const original = globalThis.fetch
  globalThis.fetch = handler
  try { await callback() } finally { globalThis.fetch = original }
}

test('vulnerability collection serializes only supplied filters', async () => {
  await withFetch(async (url) => {
    assert.equal(url, 'http://localhost:5000/api/vulnerabilities?search=CVE-2026-1&vendor=Example+Vendor&page=2&per_page=25')
    return Response.json({ data: [], pagination: { page: 2 } })
  }, async () => {
    const result = await getVulnerabilities({ search: 'CVE-2026-1', vendor: 'Example Vendor', product: '', page: 2, per_page: 25 })
    assert.equal(result.pagination.page, 2)
  })
})

test('CVE detail path safely encodes the identifier', async () => {
  await withFetch(async (url) => {
    assert.equal(url, 'http://localhost:5000/api/vulnerabilities/CVE-2026-1234')
    return Response.json({ data: { cve_id: 'CVE-2026-1234' } })
  }, async () => assert.equal((await getVulnerability('CVE-2026-1234')).data.cve_id, 'CVE-2026-1234'))
})

test('advisory date filters are passed to the API', async () => {
  await withFetch(async (url) => {
    assert.equal(url, 'http://localhost:5000/api/advisories?date_from=2026-01-01&date_to=2026-02-01')
    return Response.json({ data: [] })
  }, async () => assert.deepEqual((await getAdvisories({ date_from: '2026-01-01', date_to: '2026-02-01' })).data, []))
})

test('degraded health is returned as a valid health response', async () => {
  await withFetch(async () => new Response(JSON.stringify({ status: 'degraded', services: { api: 'ok', database: 'unavailable' } }), { status: 503, headers: { 'content-type': 'application/json' } }), async () => {
    assert.equal((await getHealth()).status, 'degraded')
  })
})

test('refresh sends selected sources and preserves API errors', async () => {
  await withFetch(async (_url, options) => {
    assert.equal(options.method, 'POST')
    assert.deepEqual(JSON.parse(options.body), { sources: ['cisa_kev'] })
    return new Response(JSON.stringify({ error: { message: 'A source refresh is already running.' } }), { status: 409, headers: { 'content-type': 'application/json' } })
  }, async () => {
    await assert.rejects(() => requestRefresh(['cisa_kev']), (error) => error.status === 409 && error.message.includes('already running'))
  })
})

test('article discovery serializes topic, dates, publisher-country and saved filters', async () => {
  await withFetch(async (url) => {
    assert.equal(url, 'http://localhost:5000/api/articles?topic=critical_infrastructure&date_from=2026-01-01&publisher_country=United+States&saved=true')
    return Response.json({ data: [], pagination: { total: 0 } })
  }, async () => assert.equal((await getArticles({ topic: 'critical_infrastructure', date_from: '2026-01-01', publisher_country: 'United States', saved: true })).pagination.total, 0))
})

test('saving an article uses the persistent saved-state API', async () => {
  await withFetch(async (url, options) => {
    assert.equal(url, 'http://localhost:5000/api/articles/42/saved')
    assert.equal(options.method, 'PUT')
    assert.deepEqual(JSON.parse(options.body), { saved: true })
    return Response.json({ data: { article_id: 42, is_saved: true } })
  }, async () => assert.equal((await setArticleSaved(42, true)).data.is_saved, true))
})

test('map filters are sent to the supported-location endpoint', async () => {
  await withFetch(async (url) => {
    assert.equal(url, 'http://localhost:5000/api/geography/events?topic=cybersecurity&location=Taiwan&date_from=2026-01-01&limit=500')
    return Response.json({ data: [], meta: { count: 0 } })
  }, async () => assert.equal((await getGeographicEvents({ topic: 'cybersecurity', location: 'Taiwan', date_from: '2026-01-01', limit: 500 })).meta.count, 0))
})

test('location evidence is submitted and can be removed', async () => {
  await withFetch(async (url, options) => {
    assert.equal(url, 'http://localhost:5000/api/geography/events/14/location')
    assert.equal(options.method, 'POST')
    assert.equal(JSON.parse(options.body).coordinates_source_supported, true)
    return Response.json({ data: { id: 3 } })
  }, async () => assert.equal((await setArticleLocation(14, { coordinates_source_supported: true })).data.id, 3))
  await withFetch(async (url, options) => {
    assert.equal(url, 'http://localhost:5000/api/geography/events/14/location')
    assert.equal(options.method, 'DELETE')
    return Response.json({ data: { removed: true } })
  }, async () => assert.equal((await deleteArticleLocation(14)).data.removed, true))
})

test('investigation actions use the persistent workspace REST endpoints', async () => {
  await withFetch(async (url, options) => {
    assert.equal(url, 'http://localhost:5000/api/investigations')
    assert.equal(options.method, 'POST')
    assert.deepEqual(JSON.parse(options.body), { title: 'Regional infrastructure review' })
    return Response.json({ data: { id: 8 } }, { status: 201 })
  }, async () => assert.equal((await createInvestigation({ title: 'Regional infrastructure review' })).data.id, 8))

  await withFetch(async (url) => {
    assert.equal(url, 'http://localhost:5000/api/investigations?verification_status=disputed&page=1&per_page=25')
    return Response.json({ data: [] })
  }, async () => assert.deepEqual((await getInvestigations({ verification_status: 'disputed', page: 1, per_page: 25 })).data, []))

  await withFetch(async (url) => {
    assert.equal(url, 'http://localhost:5000/api/investigations/8')
    return Response.json({ data: { id: 8 } })
  }, async () => assert.equal((await getInvestigation(8)).data.id, 8))

  await withFetch(async (_url, options) => {
    assert.equal(options.method, 'PUT')
    assert.deepEqual(JSON.parse(options.body), { verification_status: 'partially_corroborated' })
    return Response.json({ data: { id: 8 } })
  }, async () => assert.equal((await updateInvestigation(8, { verification_status: 'partially_corroborated' })).data.id, 8))

  await withFetch(async (_url, options) => {
    assert.deepEqual(JSON.parse(options.body), { type: 'contradictory_report', content: 'A second source disputes the reported timing.' })
    return Response.json({ data: { id: 19 } }, { status: 201 })
  }, async () => assert.equal((await addInvestigationNote(8, { type: 'contradictory_report', content: 'A second source disputes the reported timing.' })).data.id, 19))

  await withFetch(async (_url, options) => {
    assert.deepEqual(JSON.parse(options.body), { type: 'article', id: 31, link_role: 'supporting' })
    return Response.json({ data: { id: 22 } }, { status: 201 })
  }, async () => assert.equal((await addInvestigationSource(8, { type: 'article', id: 31, link_role: 'supporting' })).data.id, 22))

  await withFetch(async (url, options) => {
    assert.equal(url, 'http://localhost:5000/api/investigations/8/sources/22')
    assert.equal(options.method, 'DELETE')
    return Response.json({ data: { removed: true } })
  }, async () => assert.equal((await removeInvestigationSource(8, 22)).data.removed, true))
})

test('vulnerability save state uses the CVE keyed API', async () => {
  await withFetch(async (url, options) => {
    assert.equal(url, 'http://localhost:5000/api/vulnerabilities/CVE-2026-1234/saved')
    assert.equal(options.method, 'PUT')
    assert.deepEqual(JSON.parse(options.body), { saved: true })
    return Response.json({ data: { cve_id: 'CVE-2026-1234', is_saved: true } })
  }, async () => assert.equal((await setVulnerabilitySaved('CVE-2026-1234', true)).data.is_saved, true))
})

test('reports use persistent create, list, detail, update and PDF endpoints', async () => {
  await withFetch(async (url, options = {}) => {
    assert.equal(url, 'http://localhost:5000/api/reports')
    assert.equal(options.method, 'POST')
    assert.deepEqual(JSON.parse(options.body), { investigation_id: 5 })
    return Response.json({ data: { id: 21 } }, { status: 201 })
  }, async () => assert.equal((await createReport({ investigation_id: 5 })).data.id, 21))
  await withFetch(async (url) => { assert.equal(url, 'http://localhost:5000/api/reports?per_page=25'); return Response.json({ data: [] }) }, async () => assert.deepEqual((await getReports({ per_page: 25 })).data, []))
  await withFetch(async (url) => { assert.equal(url, 'http://localhost:5000/api/reports/21'); return Response.json({ data: { id: 21 } }) }, async () => assert.equal((await getReport(21)).data.id, 21))
  await withFetch(async (_url, options) => { assert.equal(options.method, 'PUT'); assert.deepEqual(JSON.parse(options.body), { title: 'Edited report', sections: { conclusion: 'Researcher authored.' } }); return Response.json({ data: { id: 21 } }) }, async () => assert.equal((await updateReport(21, { title: 'Edited report', sections: { conclusion: 'Researcher authored.' } })).data.id, 21))
  await withFetch(async (url) => { assert.equal(url, 'http://localhost:5000/api/reports/21/export'); return new Response('%PDF-test', { headers: { 'content-type': 'application/pdf' } }) }, async () => assert.equal((await downloadReport(21)).type, 'application/pdf'))
})

test('analytics requests the selected database aggregation period', async () => {
  await withFetch(async (url) => {
    assert.equal(url, 'http://localhost:5000/api/analytics/summary?period=365')
    return Response.json({ data: { record_counts: { total: 9 } } })
  }, async () => assert.equal((await getAnalyticsSummary(365)).data.record_counts.total, 9))
})
