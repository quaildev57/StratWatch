import { useCallback, useEffect, useState } from 'react'
import { createReport, downloadReport, getInvestigations, getReports, updateReport } from '../api.js'
import EmptyState from '../components/EmptyState.jsx'
import Panel from '../components/Panel.jsx'

const fields = [
  ['executive_summary', 'Executive Summary'], ['background', 'Background'],
  ['key_developments', 'Key Developments'], ['evidence_sources', 'Evidence and Sources'],
  ['analytical_assessment', 'Analytical Assessment'], ['confidence_limitations', 'Confidence and Limitations'], ['conclusion', 'Conclusion'],
]

export default function ReportWorkspace() {
  const [reports, setReports] = useState([])
  const [investigations, setInvestigations] = useState([])
  const [selected, setSelected] = useState(null)
  const [draft, setDraft] = useState(null)
  const [investigationId, setInvestigationId] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const load = useCallback(async (signal) => {
    setLoading(true); setError('')
    try {
      const [reportResult, investigationResult] = await Promise.all([getReports({ per_page: 100 }, signal), getInvestigations({ per_page: 100 }, signal)])
      setReports(reportResult.data || [])
      setInvestigations((investigationResult.data || []).filter((item) => item.evidence_count > 0))
      setSelected((current) => current && reportResult.data?.some((item) => item.id === current.id) ? current : reportResult.data?.[0] || null)
    } catch (cause) { if (cause.name !== 'AbortError') setError(cause.message || 'Reports could not be loaded.') }
    finally { if (!signal.aborted) setLoading(false) }
  }, [])

  useEffect(() => { const controller = new AbortController(); load(controller.signal); return () => controller.abort() }, [load])
  useEffect(() => { setDraft(selected ? { title: selected.title, sections: { ...selected.sections } } : null) }, [selected])

  const create = async (event) => {
    event.preventDefault(); if (!investigationId) return
    setBusy(true); setError(''); setMessage('')
    try {
      const result = await createReport({ investigation_id: Number(investigationId) })
      setReports((items) => [result.data, ...items]); setSelected(result.data); setMessage('Report created from linked source records and researcher notes.')
    } catch (cause) { setError(cause.message || 'Report could not be generated.') }
    finally { setBusy(false) }
  }
  const save = async () => {
    if (!selected || !draft) return
    setBusy(true); setError(''); setMessage('')
    try {
      const result = await updateReport(selected.id, { title: draft.title, sections: draft.sections })
      setSelected(result.data); setReports((items) => items.map((item) => item.id === result.data.id ? result.data : item)); setMessage('Report saved.')
    } catch (cause) { setError(cause.message || 'Report could not be saved.') }
    finally { setBusy(false) }
  }
  const exportPdf = async () => {
    if (!selected) return
    setBusy(true); setError(''); setMessage('')
    try {
      const blob = await downloadReport(selected.id); const url = URL.createObjectURL(blob); const anchor = document.createElement('a')
      anchor.href = url; anchor.download = `stratwatch-report-${selected.id}.pdf`; document.body.append(anchor); anchor.click(); anchor.remove(); URL.revokeObjectURL(url)
    } catch (cause) { setError(cause.message || 'PDF export failed.') }
    finally { setBusy(false) }
  }

  return <>
    <div className="section-heading"><div><p className="eyebrow">Intelligence reports</p><h1>Report workspace</h1><p className="section-description">Build editable reports from stored evidence, with source references preserved.</p></div></div>
    {error && <p className="workspace-error" role="alert">{error}</p>}{message && <p className="workspace-success" role="status">{message}</p>}
    <Panel title="Generate from an investigation" description="Only investigations with at least one linked, stored source record can produce a report." className="report-create-panel">
      <form className="report-create-form" onSubmit={create}><label>Investigation<select value={investigationId} onChange={(event) => setInvestigationId(event.target.value)}><option value="">Select an investigation</option>{investigations.map((item) => <option key={item.id} value={item.id}>{item.title} · {item.evidence_count} sources</option>)}</select></label><button className="primary-button" disabled={busy || !investigationId}>{busy ? 'Working…' : 'Generate report'}</button></form>
      {!loading && investigations.length === 0 && <p className="report-hint">No investigation has linked evidence yet. Add source records in Saved Investigations first.</p>}
    </Panel>
    {loading ? <Panel><p className="report-hint">Loading saved reports…</p></Panel> : reports.length === 0 ? <Panel className="single-empty-panel"><EmptyState icon="report" eyebrow="No saved reports" title="Reports start from evidence" description="Choose an investigation with stored source records to create an editable report and bibliography." /></Panel> : <div className="report-layout">
      <Panel title="Saved reports" description={`${reports.length} saved report${reports.length === 1 ? '' : 's'}.`} className="report-list-panel"><div className="report-list">{reports.map((item) => <button key={item.id} type="button" className={`report-list-item ${selected?.id === item.id ? 'report-list-item--active' : ''}`} onClick={() => setSelected(item)}><strong>{item.title}</strong><span>{item.investigation_title}</span><time>{item.generated_at ? new Date(item.generated_at).toLocaleDateString() : 'Date unavailable'}</time></button>)}</div></Panel>
      {selected && draft && <div className="report-editor"><Panel title={selected.title} description={`Investigation: ${selected.investigation_title} · Generated ${selected.generated_at ? new Date(selected.generated_at).toLocaleString() : 'date unavailable'}`} action={<div className="report-actions"><button className="secondary-button" type="button" disabled={busy} onClick={exportPdf}>Export PDF</button><button className="primary-button" type="button" disabled={busy} onClick={save}>Save</button></div>}><label className="report-title-field">Report title<input maxLength="240" value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></label><div className="report-sections">{fields.map(([key, label]) => <label key={key} className="report-section-field"><span>{label}</span><textarea maxLength="30000" rows={key === 'evidence_sources' ? 8 : 5} value={draft.sections[key] || ''} onChange={(event) => setDraft({ ...draft, sections: { ...draft.sections, [key]: event.target.value } })} placeholder={key === 'executive_summary' || key === 'conclusion' ? 'Write a researcher-authored section.' : ''} /></label>)}</div></Panel>
        <Panel title="Source bibliography" description="Snapshot of the linked source records at report generation. Each link opens its original source."><ol className="report-bibliography">{selected.bibliography.map((item) => <li key={`${item.type}-${item.record_id}`}><span>{item.publisher || 'Publisher not supplied'} · {item.classification} · {item.link_role}</span><a href={item.url} target="_blank" rel="noreferrer">{item.title}</a><small>{item.date_label}: {item.date ? item.date.slice(0, 10) : 'Not supplied'}</small></li>)}</ol></Panel>
      </div>}
    </div>}
  </>
}
