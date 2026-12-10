import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import DashboardAnalytics from './DashboardAnalytics.jsx'

vi.mock('../components/Plot.jsx', () => ({ default: () => <div data-testid="chart" /> }))

function analyticsResponse(period = 90) {
  return {
    data: {
      period: { days: period, from: '2026-09-12', to: '2026-12-10' },
      record_counts: { articles: 2, advisories: 1, vulnerabilities: 3, total: 6 },
      vulnerability_additions: [{ month: '2026-11', count: 3 }],
      advisory_publications: [{ month: '2026-11', count: 1 }],
      article_topics: [{ label: 'cybersecurity', count: 2 }],
      publisher_country_distribution: [{ label: 'Japan', count: 1 }],
      article_classifications: [{ label: 'reported_news', count: 2 }],
      source_coverage: [],
      ingestion_health: { window: 'most recent 100 ingestion runs', counts: { success: 1, partial: 0, failed: 0, running: 0 }, recent: [] },
    },
  }
}

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('DashboardAnalytics', () => {
  it('renders database totals, chart panels, and geographic methodology', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(analyticsResponse())))
    render(<DashboardAnalytics />)
    expect(await screen.findByText('Intelligence overview')).toBeTruthy()
    expect(screen.getByText('GDELT articles')).toBeTruthy()
    expect(screen.getByText('CISA KEV additions')).toBeTruthy()
    expect(screen.getAllByTestId('chart')).toHaveLength(5)
    expect(screen.getByText(/not the event location/i)).toBeTruthy()
    expect(globalThis.fetch).toHaveBeenCalledWith(expect.stringContaining('/analytics/summary?period=90'), expect.any(Object))
  })

  it('requests a new aggregation period when the researcher changes the window', async () => {
    const fetch = vi.fn().mockImplementation((url) => Response.json(analyticsResponse(url.includes('period=365') ? 365 : 90)))
    vi.stubGlobal('fetch', fetch)
    render(<DashboardAnalytics />)
    await screen.findByText('Intelligence overview')
    fireEvent.change(screen.getByLabelText('Published / added in'), { target: { value: '365' } })
    await waitFor(() => expect(fetch).toHaveBeenLastCalledWith(expect.stringContaining('period=365'), expect.any(Object)))
  })

  it('shows API errors with a retry action', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: 'Analytics service unavailable.' } }), { status: 503, headers: { 'content-type': 'application/json' } })).mockResolvedValue(Response.json(analyticsResponse()))
    vi.stubGlobal('fetch', fetch)
    render(<DashboardAnalytics />)
    expect(await screen.findByText('Analytics service unavailable.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Retry analytics' }))
    expect(await screen.findByText('Intelligence overview')).toBeTruthy()
  })
})
