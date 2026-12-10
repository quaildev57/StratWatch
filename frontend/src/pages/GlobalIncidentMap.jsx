import { useCallback, useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import 'leaflet.markercluster/dist/MarkerCluster.css'
import 'leaflet.markercluster/dist/MarkerCluster.Default.css'
import 'leaflet.markercluster'
import { deleteArticleLocation, getArticles, getGeographicEvents, setArticleLocation } from '../api.js'
import Icon from '../components/Icon.jsx'

const mapTopics = [
  ['cybersecurity', 'Cybersecurity'],
  ['critical_infrastructure', 'Critical infrastructure'],
  ['defence_military', 'Defence and military'],
  ['sanctions_trade', 'Sanctions and trade'],
  ['international_relations', 'International relations'],
  ['regional_security', 'Regional security'],
  ['political_developments', 'Political developments'],
]

function dateLabel(value) {
  if (!value) return 'Publication date not supplied'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Publication date not supplied' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' }).format(date)
}

function popupContent(location) {
  const content = document.createElement('div')
  const title = document.createElement('strong')
  title.textContent = location.article.title
  const label = document.createElement('p')
  label.textContent = `${location.location.label} · ${location.article.publisher || 'Publisher not supplied'}`
  const link = document.createElement('a')
  link.href = location.article.url
  link.target = '_blank'
  link.rel = 'noreferrer'
  link.textContent = 'Open original report'
  content.append(title, label, link)
  return content
}

function MapCanvas({ locations, selectedId, onSelect }) {
  const container = useRef(null)
  const map = useRef(null)
  const clusters = useRef(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    if (!container.current || map.current) return undefined
    map.current = L.map(container.current, { preferCanvas: true, scrollWheelZoom: false, maxZoom: 19 }).setView([20, 0], 2)
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map.current)
    clusters.current = L.markerClusterGroup({ showCoverageOnHover: false, spiderfyOnMaxZoom: true, maxClusterRadius: 54 })
    map.current.addLayer(clusters.current)
    const resize = window.setTimeout(() => map.current?.invalidateSize(), 0)
    setReady(true)
    return () => {
      window.clearTimeout(resize)
      map.current?.remove()
      map.current = null
      clusters.current = null
    }
  }, [])

  useEffect(() => {
    if (!ready || !clusters.current) return
    clusters.current.clearLayers()
    const icon = L.divIcon({ className: 'source-map-marker', html: '<span></span>', iconSize: [20, 20], iconAnchor: [10, 10] })
    locations.forEach((location) => {
      const marker = L.marker([location.location.latitude, location.location.longitude], { icon, title: `${location.location.label}: ${location.article.title}` })
      marker.bindPopup(popupContent(location), { maxWidth: 310 })
      marker.on('click', () => onSelect(location.id))
      clusters.current.addLayer(marker)
    })
    if (selectedId) {
      const selected = locations.find((location) => location.id === selectedId)
      if (selected) {
        map.current.setView([selected.location.latitude, selected.location.longitude], Math.max(map.current.getZoom(), 6))
        clusters.current.eachLayer((marker) => {
          if (marker.options.title === `${selected.location.label}: ${selected.article.title}`) marker.openPopup()
        })
      }
    }
  }, [locations, selectedId, ready, onSelect])

  return <div className="map-canvas-wrap"><div ref={container} className="leaflet-map" aria-label="Map of explicitly source-supported article locations" />{locations.length === 0 && <div className="map-empty-overlay"><span className="map-empty-mark"><Icon name="map" size={20} /></span><strong>No source-supported coordinates</strong><p>Publisher country and article topic are not event locations. A marker appears only after a researcher records coordinates explicitly supported by a cited source.</p></div>}</div>
}

export default function GlobalIncidentMap() {
  const [locations, setLocations] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [topic, setTopic] = useState('')
  const [locationSearch, setLocationSearch] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [applied, setApplied] = useState({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [formOpen, setFormOpen] = useState(false)
  const [candidateSearch, setCandidateSearch] = useState('')
  const [candidates, setCandidates] = useState([])
  const [candidateError, setCandidateError] = useState('')
  const [candidateLoading, setCandidateLoading] = useState(false)
  const [selectedArticle, setSelectedArticle] = useState(null)
  const [label, setLabel] = useState('')
  const [latitude, setLatitude] = useState('')
  const [longitude, setLongitude] = useState('')
  const [evidenceType, setEvidenceType] = useState('source_reported')
  const [evidenceUrl, setEvidenceUrl] = useState('')
  const [evidenceNote, setEvidenceNote] = useState('')
  const [coordinatesSupported, setCoordinatesSupported] = useState(false)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [formMessage, setFormMessage] = useState('')

  const load = useCallback(async (signal) => {
    setLoading(true)
    setError('')
    try {
      const result = await getGeographicEvents({ ...applied, limit: 1000 }, signal)
      setLocations(result.data || [])
      setSelectedId((current) => result.data?.some((item) => item.id === current) ? current : null)
    } catch (cause) {
      if (cause.name !== 'AbortError') setError(cause.message || 'Map locations could not be loaded.')
    } finally {
      if (!signal.aborted) setLoading(false)
    }
  }, [applied, reload])

  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal)
    return () => controller.abort()
  }, [load])

  const loadCandidates = async (event) => {
    event.preventDefault()
    setCandidateLoading(true)
    setCandidateError('')
    try {
      const result = await getArticles({ search: candidateSearch, per_page: 20 })
      setCandidates(result.data || [])
      if (!result.data?.length) setCandidateError('No collected GDELT articles matched. Refresh the Geopolitical Monitor first.')
    } catch (cause) {
      setCandidateError(cause.message || 'Article search failed.')
    } finally {
      setCandidateLoading(false)
    }
  }

  const chooseArticle = (article) => {
    setSelectedArticle(article)
    setFormError('')
    setFormMessage('')
    const existing = locations.find((item) => item.article.id === article.id)
    setLabel(existing?.location.label || '')
    setLatitude(existing ? String(existing.location.latitude) : '')
    setLongitude(existing ? String(existing.location.longitude) : '')
    setEvidenceType(existing?.location.evidence_type || 'source_reported')
    setEvidenceUrl(existing?.location.evidence_url || '')
    setEvidenceNote(existing?.location.evidence_note || '')
    setCoordinatesSupported(Boolean(existing?.location.coordinates_source_supported))
  }

  const applyFilters = (event) => {
    event.preventDefault()
    setApplied({ topic, location: locationSearch, date_from: dateFrom, date_to: dateTo })
  }

  const saveLocation = async (event) => {
    event.preventDefault()
    if (!selectedArticle) return
    setSaving(true)
    setFormError('')
    setFormMessage('')
    try {
      await setArticleLocation(selectedArticle.id, {
        location_label: label,
        latitude,
        longitude,
        evidence_type: evidenceType,
        evidence_url: evidenceUrl,
        evidence_note: evidenceNote,
        coordinates_source_supported: coordinatesSupported,
      })
      setFormMessage('Location evidence saved. The record will appear on the map if it matches the active filters.')
      setReload((value) => value + 1)
    } catch (cause) {
      setFormError(cause.message || 'Location evidence could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  const removeLocation = async (articleId) => {
    setFormError('')
    try {
      await deleteArticleLocation(articleId)
      setLocations((current) => current.filter((item) => item.article.id !== articleId))
      setSelectedArticle((current) => current?.id === articleId ? null : current)
      setSelectedId(null)
    } catch (cause) {
      setFormError(cause.message || 'Location annotation could not be removed.')
    }
  }

  const selectedLocation = locations.find((item) => item.id === selectedId)

  return <>
    <div className="section-heading geo-heading"><div><p className="eyebrow">Geographic intelligence</p><h1>Locations supported by evidence</h1><p className="section-description">Map only coordinates explicitly documented by a source. Reported articles remain unverified leads; unknown geography stays off-map.</p></div><button className="secondary-button map-reload" type="button" onClick={() => setReload((value) => value + 1)}><Icon name="clock" size={14} />Reload locations</button></div>
    <form className="geo-map-filters" onSubmit={applyFilters}>
      <label className="cyber-filter"><span>Research topic</span><select value={topic} onChange={(event) => setTopic(event.target.value)}><option value="">All topics</option>{mapTopics.map(([key, name]) => <option value={key} key={key}>{name}</option>)}</select></label>
      <label className="cyber-filter"><span>Place / region label</span><input value={locationSearch} onChange={(event) => setLocationSearch(event.target.value)} placeholder="Filter documented locations" /></label>
      <label className="cyber-filter"><span>Publication date from</span><input aria-label="Publication date from" type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} /></label>
      <label className="cyber-filter"><span>To</span><input aria-label="Publication date to" type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} /></label>
      <button className="secondary-button map-filter-button" type="submit">Filter map</button>
    </form>
    {error && <div className="cyber-error" role="alert"><Icon name="alert" size={17} /><div><strong>Map records unavailable</strong><p>{error}</p></div><button className="text-button" type="button" onClick={() => setReload((value) => value + 1)}>Retry</button></div>}
    <div className="geo-map-layout">
      <section className="map-panel">
        <div className="map-panel-heading"><div><h2>Global map</h2><p>{loading ? 'Loading supported locations…' : `${locations.length} mapped ${locations.length === 1 ? 'report' : 'reports'} · article publication dates`}</p></div><span className="map-source-legend"><i /> Source-supported coordinates</span></div>
        <MapCanvas locations={locations} selectedId={selectedId} onSelect={setSelectedId} />
        {selectedLocation && <div className="map-selection"><strong>{selectedLocation.location.label}</strong><span>{selectedLocation.article.title}</span><a href={selectedLocation.location.evidence_url} target="_blank" rel="noreferrer">Location evidence · {selectedLocation.location.evidence_type.replace('_', ' ')}</a></div>}
        {locations.length > 0 && <div className="map-record-list">{locations.map((item) => <button className={`map-record${selectedId === item.id ? ' map-record--active' : ''}`} type="button" key={item.id} onClick={() => setSelectedId(item.id)}><span><strong>{item.location.label}</strong><small>{item.article.title}</small></span><time>{dateLabel(item.article.published_at)}</time></button>)}</div>}
      </section>

      <aside className="map-side-panel">
        <div className="map-evidence-intro"><span className="method-icon"><Icon name="shield" size={17} /></span><div><strong>Location evidence is explicit</strong><p>GDELT publisher country is never treated as event geography. No geocoding or inferred coordinates are used.</p></div></div>
        <button className="primary-button location-form-toggle" type="button" onClick={() => setFormOpen((value) => !value)}><Icon name="map" size={15} />{formOpen ? 'Close location form' : 'Document a source location'}</button>
        {formOpen && <div className="location-form-wrap">
          <form className="article-candidate-search" onSubmit={loadCandidates}><label className="cyber-filter"><span>Find a collected GDELT report</span><input value={candidateSearch} onChange={(event) => setCandidateSearch(event.target.value)} placeholder="Search title or publisher" /></label><button className="secondary-button" type="submit" disabled={candidateLoading}>{candidateLoading ? 'Searching…' : 'Search reports'}</button></form>
          {candidateError && <p className="form-error" role="alert">{candidateError}</p>}
          {candidates.length > 0 && <div className="candidate-list" aria-label="Article search results">{candidates.map((article) => <button type="button" className={`candidate-item${selectedArticle?.id === article.id ? ' candidate-item--active' : ''}`} key={article.id} onClick={() => chooseArticle(article)}><strong>{article.title}</strong><span>{article.publisher || 'Publisher not supplied'} · {dateLabel(article.published_at)}</span></button>)}</div>}
          {selectedArticle && <form className="location-evidence-form" onSubmit={saveLocation}>
            <div className="selected-source"><span className="eyebrow">Selected report</span><strong>{selectedArticle.title}</strong><a href={selectedArticle.url} target="_blank" rel="noreferrer">Open report source</a></div>
            <p className="coordinate-instruction">Enter a coordinate pair only when the cited evidence explicitly provides or supports it. Do not geocode a place name or use the publisher's location.</p>
            <label className="cyber-filter"><span>Location name as reported</span><input required minLength="2" maxLength="180" value={label} onChange={(event) => setLabel(event.target.value)} placeholder="Named site, facility, city, or area" /></label>
            <div className="coordinate-row"><label className="cyber-filter"><span>Latitude</span><input required type="number" min="-90" max="90" step="any" value={latitude} onChange={(event) => setLatitude(event.target.value)} placeholder="−90 to 90" /></label><label className="cyber-filter"><span>Longitude</span><input required type="number" min="-180" max="180" step="any" value={longitude} onChange={(event) => setLongitude(event.target.value)} placeholder="−180 to 180" /></label></div>
            <label className="cyber-filter"><span>Location evidence type</span><select value={evidenceType} onChange={(event) => setEvidenceType(event.target.value)}><option value="source_reported">Reported by article source</option><option value="official_statement">Official statement</option></select></label>
            <label className="cyber-filter"><span>URL supporting the coordinates</span><input required type="url" value={evidenceUrl} onChange={(event) => setEvidenceUrl(event.target.value)} placeholder="https://…" /></label>
            <label className="cyber-filter"><span>What in this source supports the location?</span><textarea required minLength="20" maxLength="2000" value={evidenceNote} onChange={(event) => setEvidenceNote(event.target.value)} placeholder="Record the source's location wording and how it supports these coordinates." rows="3" /></label>
            <label className="coordinate-attestation"><input type="checkbox" required checked={coordinatesSupported} onChange={(event) => setCoordinatesSupported(event.target.checked)} /><span>The cited source explicitly supports this coordinate pair.</span></label>
            {formError && <p className="form-error" role="alert">{formError}</p>}{formMessage && <p className="form-success" role="status">{formMessage}</p>}
            <button className="primary-button location-submit" type="submit" disabled={saving}>{saving ? 'Saving evidence…' : 'Save location evidence'}</button>
          </form>}
        </div>}
        {selectedLocation && <div className="selected-location-detail"><p className="eyebrow">Selected map record</p><strong>{selectedLocation.location.label}</strong><p>{selectedLocation.location.evidence_note}</p><a href={selectedLocation.location.evidence_url} target="_blank" rel="noreferrer">Open location evidence</a><button className="text-button remove-location" type="button" onClick={() => removeLocation(selectedLocation.article.id)}>Remove map annotation</button></div>}
        <p className="map-tile-note">Map tiles © OpenStreetMap contributors. Coordinates are researcher-entered with a cited evidence trail; StratWatch does not independently verify the linked source.</p>
      </aside>
    </div>
  </>
}
