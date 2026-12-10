import { useEffect, useState } from 'react'
import { getHealth } from './api.js'

export default function App() {
  const [connection, setConnection] = useState({ state: 'checking', message: 'Checking services' })

  useEffect(() => {
    const controller = new AbortController()
    getHealth(controller.signal)
      .then((health) => setConnection({ state: health.status, message: 'API and database connected' }))
      .catch((error) => {
        if (error.name !== 'AbortError') {
          setConnection({ state: 'error', message: 'Backend or database unavailable' })
        }
      })
    return () => controller.abort()
  }, [])

  return (
    <main className="shell">
      <header className="masthead">
        <div className="brand-mark" aria-hidden="true">S</div>
        <div>
          <p className="eyebrow">Research platform</p>
          <h1>StratWatch</h1>
        </div>
        <div className={`connection connection--${connection.state}`} role="status">
          <span className="connection-dot" />
          {connection.message}
        </div>
      </header>
      <section className="welcome" aria-labelledby="welcome-title">
        <p className="eyebrow">Application foundation</p>
        <h2 id="welcome-title">Evidence first. Context always.</h2>
        <p className="intro">A research workspace for public cybersecurity and geopolitical information.</p>
        <div className="status-line">
          <span>Data integrations</span>
          <span className="muted">Not configured yet</span>
        </div>
        <p className="note">No intelligence records are loaded in this foundation module.</p>
      </section>
      <footer>STRATWATCH <span>·</span> PUBLIC SOURCE RESEARCH</footer>
    </main>
  )
}
