import test from 'node:test'
import assert from 'node:assert/strict'
import { getAdvisories, getArticles, getHealth, getVulnerability, getVulnerabilities, requestRefresh, setArticleSaved } from '../src/api.js'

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
