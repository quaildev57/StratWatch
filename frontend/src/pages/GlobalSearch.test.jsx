import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import GlobalSearch from './GlobalSearch.jsx'

const { getAdvisories, getArticles, getInvestigations, getVulnerabilities } = vi.hoisted(() => ({ getAdvisories: vi.fn(), getArticles: vi.fn(), getInvestigations: vi.fn(), getVulnerabilities: vi.fn() }))
vi.mock('../api.js', () => ({ getAdvisories, getArticles, getInvestigations, getVulnerabilities }))

afterEach(() => { cleanup(); vi.clearAllMocks() })

it('searches stored record types and preserves original source links', async () => {
  getArticles.mockResolvedValue({ data: [{ id: 1, title: 'Reported development', publisher: 'Example Press', published_at: null, url: 'https://publisher.example/story' }], pagination: { total: 1 } })
  getAdvisories.mockResolvedValue({ data: [], pagination: { total: 0 } })
  getVulnerabilities.mockResolvedValue({ data: [{ cve_id: 'CVE-2026-1234', name: 'Source named issue', vendor: 'Example', product: 'Router', date_added: '2026-12-01', source_url: 'https://cisa.gov/kev' }], pagination: { total: 1 } })
  getInvestigations.mockResolvedValue({ data: [{ id: 3, title: 'Regional review', status: 'open', evidence_count: 2 }], pagination: { total: 1 } })
  render(<GlobalSearch query="regional" onNavigate={vi.fn()} />)
  expect(await screen.findByText('Reported development')).toBeTruthy()
  expect(screen.getAllByRole('link', { name: 'Open source ↗' })[0].getAttribute('href')).toBe('https://publisher.example/story')
  expect(screen.getByText(/CVE-2026-1234/)).toBeTruthy()
  expect(getArticles).toHaveBeenCalledWith({ search: 'regional', per_page: 10 }, expect.any(AbortSignal))
})
