import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import SourceRegistry from './SourceRegistry.jsx'

const { getIngestionStatus, requestRefresh } = vi.hoisted(() => ({ getIngestionStatus: vi.fn(), requestRefresh: vi.fn() }))
vi.mock('../api.js', () => ({ getIngestionStatus, requestRefresh }))

afterEach(() => { cleanup(); vi.clearAllMocks() })

it('renders registered sources and requests a real source refresh', async () => {
  getIngestionStatus.mockResolvedValue({ data: { sources: [{ key: 'cisa_kev', name: 'CISA Known Exploited Vulnerabilities Catalog', publisher: 'CISA', type: 'vulnerability_catalog', url: 'https://www.cisa.gov/kev.json', last_status: 'success', last_attempt_at: '2026-12-10T10:00:00Z', last_success_at: '2026-12-10T10:00:00Z', last_error: null }], runs: [] } })
  requestRefresh.mockResolvedValue({ data: { run_id: 'run-1' } })
  render(<SourceRegistry />)
  expect(await screen.findByText('CISA Known Exploited Vulnerabilities Catalog')).toBeTruthy()
  expect(screen.getByText('https://www.cisa.gov/kev.json')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Refresh all sources' }))
  expect((await screen.findByRole('status')).textContent).toContain('run-1')
  expect(requestRefresh).toHaveBeenCalledTimes(1)
})
