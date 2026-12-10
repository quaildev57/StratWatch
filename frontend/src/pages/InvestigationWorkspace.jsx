import { useCallback, useEffect, useState } from 'react'
import { addInvestigationNote, addInvestigationSource, createInvestigation, getAdvisories, getArticles, getInvestigation, getInvestigations, getVulnerabilities, removeInvestigationSource, updateInvestigation } from '../api.js'
import EmptyState from '../components/EmptyState.jsx'
import Icon from '../components/Icon.jsx'
import Panel from '../components/Panel.jsx'

const verificationOptions = [
  ['unreviewed', 'Unreviewed'],
  ['partially_corroborated', 'Partially Corroborated'],
  ['corroborated', 'Corroborated'],
  ['disputed', 'Disputed'],
]
const confidenceOptions = [['unassessed', 'Unassessed'], ['low', 'Low'], ['moderate', 'Moderate'], ['high', 'High']]
const noteOptions = [
  ['observed_information', 'Observed information'],
  ['source_reported_claim', 'Source-reported claim'],
  ['researcher_interpretation', 'Researcher interpretation'],
  ['outstanding_question', 'Outstanding question'],
  ['contradictory_report', 'Contradictory report'],
  ['confidence_assessment', 'Confidence assessment'],
  ['researcher_note', 'Researcher note'],
]
const sourceTypes = [['article', 'Article'], ['vulnerability', 'Vulnerability'], ['advisory', 'Advisory']]
const evidenceRoles = [['supporting', 'Supporting'], ['contradictory', 'Contradictory'], ['context', 'Context'], ['related', 'Related']]
const labelFor = (options, value) => options.find(([key]) => key === value)?.[1] || value
const noteLabel = (value) => {
  const label = labelFor(noteOptions, value)
  return label.replaceAll('_', ' ')
}

function formatDate(value) {
  if (!value) return 'Date not supplied'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Date not supplied' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

export default function InvestigationWorkspace() {
  const [items, setItems] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [investigation, setInvestigation] = useState(null)
  const [loading, setLoading] = useState(true)
  const [detailLoading, setDetailLoading] = useState(false)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [showCreate, setShowCreate] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newSummary, setNewSummary] = useState('')
  const [creating, setCreating] = useState(false)
  const [actionError, setActionError] = useState('')
  const [noteType, setNoteType] = useState('observed_information')
  const [noteContent, setNoteContent] = useState('')
  const [savingNote, setSavingNote] = useState(false)
  const [sourceType, setSourceType] = useState('article')
  const [sourceSearch, setSourceSearch] = useState('')
  const [savedOnly, setSavedOnly] = useState(false)
  const [sourceResults, setSourceResults] = useState([])
  const [sourceLoading, setSourceLoading] = useState(false)
  const [sourceError, setSourceError] = useState('')
  const [selectedSource, setSelectedSource] = useState(null)
  const [sourceRole, setSourceRole] = useState('related')
  const [savingSource, setSavingSource] = useState(false)

  const loadList = useCallback(async (signal) => {
    setLoading(true)
    setError('')
    try {
      const result = await getInvestigations({ page: 1, per_page: 100 }, signal)
      setItems(result.data || [])
      setSelectedId((current) => current && result.data?.some((item) => item.id === current) ? current : result.data?.[0]?.id || null)
    } catch (cause) {
      if (cause.name !== 'AbortError') setError(cause.message || 'Investigations could not be loaded.')
    } finally {
      if (!signal.aborted) setLoading(false)
    }
  }, [reload])

  useEffect(() => {
    const controller = new AbortController()
    loadList(controller.signal)
    return () => controller.abort()
  }, [loadList])

  const loadDetail = useCallback(async (signal) => {
    if (!selectedId) { setInvestigation(null); return }
    setDetailLoading(true)
    setActionError('')
    try {
      const result = await getInvestigation(selectedId, signal)
      setInvestigation(result.data)
    } catch (cause) {
      if (cause.name !== 'AbortError') setActionError(cause.message || 'Investigation detail could not be loaded.')
    } finally {
      if (!signal.aborted) setDetailLoading(false)
    }
  }, [selectedId])

  useEffect(() => {
    const controller = new AbortController()
    loadDetail(controller.signal)
    return () => controller.abort()
  }, [loadDetail, reload])

  const create = async (event) => {
    event.preventDefault()
    setCreating(true)
    setActionError('')
    try {
      const result = await createInvestigation({ title: newTitle, summary: newSummary })
      setNewTitle('')
      setNewSummary('')
      setShowCreate(false)
      setSelectedId(result.data.id)
      setReload((value) => value + 1)
    } catch (cause) {
      setActionError(cause.message || 'Investigation could not be created.')
    } finally {
      setCreating(false)
    }
  }

  const updateField = async (field, value) => {
    if (!investigation) return
    setActionError('')
    try {
      const result = await updateInvestigation(investigation.id, { [field]: value })
      setInvestigation(result.data)
      setReload((current) => current + 1)
    } catch (cause) {
      setActionError(cause.message || 'Investigation assessment could not be updated.')
    }
  }

  const addNote = async (event) => {
    event.preventDefault()
    if (!investigation) return
    setSavingNote(true)
    setActionError('')
    try {
      await addInvestigationNote(investigation.id, { type: noteType, content: noteContent })
      setNoteContent('')
      setReload((value) => value + 1)
    } catch (cause) {
      setActionError(cause.message || 'Research note could not be saved.')
    } finally {
      setSavingNote(false)
    }
  }

  const searchSources = async (event) => {
    event.preventDefault()
    setSourceLoading(true)
    setSourceError('')
    setSourceResults([])
    setSelectedSource(null)
    try {
      const params = { search: sourceSearch, page: 1, per_page: 25 }
      let result
      if (sourceType === 'article') result = await getArticles({ ...params, saved: savedOnly ? 'true' : undefined })
      if (sourceType === 'vulnerability') result = await getVulnerabilities({ ...params, saved: savedOnly ? 'true' : undefined })
      if (sourceType === 'advisory') result = await getAdvisories(params)
      setSourceResults(result.data || [])
      if (!result.data?.length) setSourceError('No stored source records matched this search.')
    } catch (cause) {
      setSourceError(cause.message || 'Source search failed.')
    } finally {
      setSourceLoading(false)
    }
  }

  const chooseSource = (record) => {
    const id = sourceType === 'vulnerability' ? record.cve_id : record.id
    const title = sourceType === 'vulnerability' ? `${record.cve_id} · ${record.name || record.vendor || 'CISA KEV record'}` : record.title
    setSelectedSource({ id, title, record })
  }

  const attachSource = async () => {
    if (!investigation || !selectedSource) return
    setSavingSource(true)
    setActionError('')
    try {
      await addInvestigationSource(investigation.id, { type: sourceType, id: selectedSource.id, link_role: sourceRole })
      setSelectedSource(null)
      setReload((value) => value + 1)
    } catch (cause) {
      setActionError(cause.message || 'Source could not be linked to this investigation.')
    } finally {
      setSavingSource(false)
    }
  }

  const removeEvidence = async (evidenceId) => {
    if (!investigation) return
    setActionError('')
    try {
      await removeInvestigationSource(investigation.id, evidenceId)
      setReload((value) => value + 1)
    } catch (cause) {
      setActionError(cause.message || 'Source link could not be removed.')
    }
  }

  return <>
    <div className="section-heading workspace-heading"><div><p className="eyebrow">Research workspace</p><h1>Saved investigations</h1><p className="section-description">Keep source records, reported claims, observations, interpretation, contradictions, and confidence assessments distinct.</p></div><button className="primary-button" type="button" onClick={() => { setShowCreate((value) => !value); setActionError('') }}><Icon name="saved" size={15} />{showCreate ? 'Close new investigation' : 'New investigation'}</button></div>
    {showCreate && <Panel title="Create investigation" description="Start with a research question. Attach stored source records as evidence after creation." className="create-investigation-panel"><form className="create-investigation-form" onSubmit={create}><label className="cyber-filter"><span>Investigation title</span><input required minLength="3" maxLength="240" value={newTitle} onChange={(event) => setNewTitle(event.target.value)} placeholder="A concise research question or subject" /></label><label className="cyber-filter"><span>Purpose / initial scope</span><textarea maxLength="10000" rows="2" value={newSummary} onChange={(event) => setNewSummary(event.target.value)} placeholder="What question is this investigation intended to examine?" /></label><button className="primary-button" type="submit" disabled={creating}>{creating ? 'Creating…' : 'Create investigation'}</button></form></Panel>}
    {actionError && <div className="cyber-error" role="alert"><Icon name="alert" size={16} /><p>{actionError}</p></div>}
    <div className="investigation-layout">
      <Panel className="investigation-list-panel" title="Investigations" description={loading ? 'Loading saved research…' : `${items.length} stored ${items.length === 1 ? 'investigation' : 'investigations'}`}>
        {error && <div className="investigation-list-error" role="alert">{error}<button className="text-button" type="button" onClick={() => setReload((value) => value + 1)}>Retry</button></div>}
        {loading && <div className="cyber-loading" role="status"><span className="loading-mark" />Loading investigations…</div>}
        {!loading && !error && items.length === 0 && <EmptyState icon="saved" eyebrow="Research workspace" title="No investigations yet" description="Create an investigation, then associate collected articles, advisories, and vulnerabilities." compact />}
        {!loading && items.map((item) => <button className={`investigation-list-item${selectedId === item.id ? ' investigation-list-item--active' : ''}`} type="button" key={item.id} onClick={() => setSelectedId(item.id)}><strong>{item.title}</strong><span className="investigation-list-badges"><span>{labelFor(verificationOptions, item.verification_status)}</span><span>{item.evidence_count} sources</span></span><small>Updated {formatDate(item.updated_at)}</small></button>)}
      </Panel>

      <section className="investigation-detail-column">
        {!selectedId && !loading && <Panel className="investigation-empty"><EmptyState icon="saved" eyebrow="Workspace ready" title="Select or create an investigation" description="Evidence links and researcher notes will appear here with their source and assessment labels." /></Panel>}
        {selectedId && detailLoading && <Panel className="investigation-empty"><div className="cyber-loading" role="status"><span className="loading-mark" />Loading investigation…</div></Panel>}
        {investigation && investigation.id === selectedId && <>
          <Panel className="investigation-header"><div className="investigation-title-row"><div><p className="eyebrow">Investigation {investigation.id}</p><h2>{investigation.title}</h2><p>{investigation.summary || 'No scope statement has been added.'}</p></div><span className={`verification-badge verification-badge--${investigation.verification_status}`}>{labelFor(verificationOptions, investigation.verification_status)}</span></div>
            <div className="assessment-controls"><label><span>Workflow</span><select value={investigation.status} onChange={(event) => updateField('status', event.target.value)}><option value="open">Open</option><option value="monitoring">Monitoring</option><option value="closed">Closed</option></select></label><label><span>Verification · researcher assessed</span><select value={investigation.verification_status} onChange={(event) => updateField('verification_status', event.target.value)}>{verificationOptions.map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label><label><span>Confidence · researcher assessed</span><select value={investigation.confidence_level} onChange={(event) => updateField('confidence_level', event.target.value)}>{confidenceOptions.map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label></div>
          </Panel>

          <Panel title="Evidence trail" description="Source records remain linked to their original publisher and retain the analyst’s relation to this investigation." className="investigation-evidence-panel" action={<span className="evidence-count">{investigation.evidence.length} linked</span>}>
            {investigation.evidence.length === 0 && <EmptyState icon="sources" eyebrow="No evidence linked" title="Attach stored public-source records" description="Search collected articles, CISA advisories, or KEV vulnerabilities to build the source trail." compact />}
            {investigation.evidence.map((evidence) => <article className="evidence-row" key={evidence.id}><div className="evidence-type-mark">{evidence.type === 'vulnerability' ? 'CVE' : evidence.type === 'advisory' ? 'ADV' : 'ART'}</div><div className="evidence-content"><div className="evidence-meta"><span>{evidence.publisher || evidence.type}</span><span>{formatDate(evidence.date)}</span></div><h3><a href={evidence.url} target="_blank" rel="noreferrer">{evidence.title}</a></h3>{evidence.product && <p>{evidence.vendor} · {evidence.product}</p>}<div className="evidence-labels"><span className={`evidence-role evidence-role--${evidence.link_role}`}>{labelFor(evidenceRoles, evidence.link_role)}</span>{evidence.classification && <span>{evidence.classification.replaceAll('_', ' ')}</span>}</div></div><button className="text-button evidence-remove" type="button" onClick={() => removeEvidence(evidence.id)}>Unlink</button></article>)}
            <div className="add-evidence-box"><h3>Add source record</h3><form className="source-search-form" onSubmit={searchSources}><label><span>Record type</span><select value={sourceType} onChange={(event) => { setSourceType(event.target.value); setSourceResults([]); setSelectedSource(null); setSourceError('') }}>{sourceTypes.map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label><label className="source-search-input"><span>Search stored records</span><input value={sourceSearch} onChange={(event) => setSourceSearch(event.target.value)} placeholder={sourceType === 'vulnerability' ? 'CVE, vendor, or product' : 'Title or keyword'} /></label><button className="secondary-button" type="submit" disabled={sourceLoading}>{sourceLoading ? 'Searching…' : 'Search'}</button></form>
              {sourceType !== 'advisory' && <label className="saved-source-toggle"><input type="checkbox" checked={savedOnly} onChange={(event) => setSavedOnly(event.target.checked)} />Search saved records only</label>}
              {sourceError && <p className="source-search-error" role="status">{sourceError}</p>}
              {sourceResults.length > 0 && <div className="source-candidates">{sourceResults.map((record) => { const id = sourceType === 'vulnerability' ? record.cve_id : record.id; const title = sourceType === 'vulnerability' ? `${record.cve_id} · ${record.name || record.vendor || 'CISA KEV record'}` : record.title; return <button type="button" className={`source-candidate${selectedSource?.id === id ? ' source-candidate--active' : ''}`} key={id} onClick={() => chooseSource(record)}><strong>{title}</strong><span>{record.publisher || record.vendor || record.source?.publisher || sourceType}</span></button> })}</div>}
              {selectedSource && <div className="attach-source-row"><span>Selected: {selectedSource.title}</span><label><span>Evidence relationship</span><select value={sourceRole} onChange={(event) => setSourceRole(event.target.value)}>{evidenceRoles.map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label><button className="primary-button" type="button" onClick={attachSource} disabled={savingSource}>{savingSource ? 'Linking…' : 'Link source'}</button></div>}
            </div>
          </Panel>

          <Panel title="Research notes" description="Append-only entries keep observations, claims, analysis, questions, and contradictions distinct." className="investigation-notes-panel">
            <form className="research-note-form" onSubmit={addNote}><label><span>Entry type</span><select value={noteType} onChange={(event) => setNoteType(event.target.value)}>{noteOptions.map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label><label className="note-content-field"><span>Research entry</span><textarea required minLength="1" maxLength="10000" rows="3" value={noteContent} onChange={(event) => setNoteContent(event.target.value)} placeholder="Write a source-attributed observation, analysis, question, or contradictory report." /></label><button className="secondary-button" type="submit" disabled={savingNote || !noteContent.trim()}>{savingNote ? 'Saving…' : 'Add to evidence trail'}</button></form>
            <div className="note-timeline">{investigation.notes.length === 0 && <EmptyState icon="report" eyebrow="No notes recorded" title="The research log is empty" description="Entries are stored with their category and timestamp and are not edited in place." compact />}{investigation.notes.map((note) => <article className="note-entry" key={note.id}><div className="note-entry-meta"><span className={`note-type note-type--${note.type}`}>{noteLabel(note.type)}</span><time>{formatDate(note.created_at)}</time></div><p>{note.content}</p></article>)}</div>
          </Panel>
        </>}
      </section>
    </div>
  </>
}
