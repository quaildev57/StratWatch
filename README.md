# StratWatch

StratWatch is a research platform for publicly available cybersecurity and geopolitical information. It is designed for passive research and source-attributed analysis.

## Repository structure

```text
backend/
  app/
    __init__.py       Flask application factory, extensions, routes, and error handling
    analytics.py      Database aggregates for dashboard trends and ingestion health
    config.py         Environment-based configuration
    extensions.py     SQLAlchemy and migration extensions
    health.py         Health endpoint
    intelligence.py   Source registry, ingestion status, and research APIs
    ingestion/        CISA, GDELT, and MITRE public-source adapters
    models.py         Normalised SQLAlchemy records
    logging_config.py Structured application logging setup
  migrations/         Database migration repository
  wsgi.py             Flask CLI and WSGI entry point
  requirements.txt
  .flaskenv.example
frontend/
  src/
    components/       Shared navigation, status, table, panel, filter, and empty-state components
    App.jsx            Responsive research dashboard and section navigation
    api.js             Reusable API client
  index.html
  package.json
  vite.config.js
.env.example
```

## Requirements

- Python 3.11 or newer
- Node.js 20 or newer and npm
- SQLite (included with Python)

## Local setup

1. Copy `.env.example` to `.env` and set a unique `SECRET_KEY`. SQLite is the default; no database server or `DATABASE_URL` override is needed.
2. Set up the backend:

   ```powershell
   cd backend
   py -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements-dev.txt
   flask --app wsgi db upgrade
   flask --app wsgi run
   ```

3. In another terminal, start the frontend:

   ```powershell
   cd frontend
   npm install
   npm run dev
   ```

The React app runs at `http://localhost:5173`; the Flask API runs at `http://localhost:5000`. The frontend reads its API base URL from `VITE_API_BASE_URL` in the repository `.env` file. The API health route is `GET /api/health`; it returns service status and whether the database can be reached. It does not expose credentials or internal errors.

The SQLite database file is created at `backend/instance/stratwatch.db` when the application first connects. Keep this local database file out of Git; the repository ignore rules already exclude SQLite files.

## Configuration

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | SQLAlchemy database URL; defaults to `sqlite:///stratwatch.db` in Flask's instance directory |
| `SECRET_KEY` | Flask secret key; set locally and never commit it |
| `FRONTEND_ORIGINS` | Comma-separated allowed browser origins |
| `VITE_API_BASE_URL` | API base URL used by the browser client |
| `LOG_LEVEL` | Python log level (defaults to `INFO`) |

The backend also loads `backend/.flaskenv` if present. See `backend/.flaskenv.example` for local CLI configuration.

## Supporting libraries

- Flask-Migrate provides versioned Alembic database migrations for SQLAlchemy.
- SQLite is provided by Python's standard library, so local development needs no separate database service.
- Flask-Cors restricts browser API access to configured frontend origins.
- python-dotenv loads local `.env` and Flask CLI configuration files without committing secrets.
- Vite provides the React development server and production asset build.
- Leaflet renders the interactive geographic map; Leaflet.markercluster groups overlapping points when the map contains many supported locations.
- ReportLab creates downloadable, server-rendered PDF reports from saved report content and its source bibliography.
- Plotly.js Basic renders the dashboard's interactive bar charts without shipping unused chart types; it is loaded on demand when the Overview is opened.

## Database migrations

After changing SQLAlchemy models, generate and review a migration before applying it:

```powershell
cd backend
flask --app wsgi db migrate -m "describe schema change"
flask --app wsgi db upgrade
```

The initial migration creates source, article, vulnerability, advisory, ATT&CK reference, and ingestion-log tables. PostgreSQL remains a possible future target by changing `DATABASE_URL`, adding the appropriate driver, and migrating the stored data.

## Backend checks

```powershell
backend\.venv\Scripts\python.exe -m pytest
```

## Data ingestion

After starting Flask, request a real data refresh with:

```powershell
Invoke-RestMethod -Method Post -Uri http://localhost:5000/api/ingestion/refresh -ContentType 'application/json' -Body '{}'
Invoke-RestMethod -Uri http://localhost:5000/api/ingestion/status
```

Source documentation, classifications, API filters, rate pacing, and limitations are described in [docs/data-sources.md](docs/data-sources.md). Ingestion is explicit; no intelligence records or sample metrics are seeded. Source failures are retained in ingestion status and never replaced by fabricated data.

The interface uses a restrained charcoal, olive, and amber palette with shared panels, navigation, filters, tables, and explicit empty and connection states. Source-backed API collections are available for the cyber and news research modules.

The Cyber Intelligence workspace reads CISA KEV, CISA advisory, and MITRE ATT&CK records from the Flask API. Use **Refresh sources** to request a real source sync; collection can take time and upstream failures are shown as errors/status rather than replaced with sample records. Vulnerability detail rows retain CISA's supplied fields and make no severity assertion. ATT&CK remains a reference knowledge base and is not automatically attributed to a vulnerability or incident.

The Geopolitical Monitor reads persisted GDELT articles with topic, date, publisher, keyword, and GDELT source-country filters. Source country means publisher metadata, not event location. Article saving persists to SQLite for the shared local workspace; user accounts and per-user saved lists are not implemented yet. News discovery records remain reported articles, not confirmed events.

The Global Incident Map uses Leaflet with marker clustering. Locations require a public evidence URL, a note explaining the coordinate support, and explicit confirmation that the source supports the coordinate pair. The map does not geocode, estimate coordinates, or treat publisher locations as event locations. See [map methodology and endpoints](docs/data-sources.md#geographic-location-evidence).

The Saved Investigations workspace supports researcher-controlled verification labels, confidence, append-only categorized notes, and source links to collected articles, CISA advisories, and KEV vulnerabilities. Saved articles and vulnerabilities persist in SQLite for this shared local workspace. See [research workspace behavior and API](docs/research-workspace.md).

The Intelligence Reports workspace creates reports from investigations with linked stored sources. Generated sections use only the investigation summary, its typed researcher notes, current researcher-controlled confidence/verification labels, and a bibliography snapshot of linked records. Executive summary and conclusion remain blank for researcher authorship. Reports can be edited, saved in SQLite, and exported to PDF with original-source references. See [report generation and API behavior](docs/reporting.md).

The Overview dashboard now reads monthly CISA KEV/advisory trends, GDELT topic and publisher metadata distributions, source record coverage, and the latest ingestion outcomes from SQLite through `GET /api/analytics/summary`. Date windows and record totals are visible with each chart. GDELT country metadata is a publisher field rather than event geography; GDELT topic/classification counts are not verified incident categories. See [analytics methodology and API](docs/analytics.md).

Frontend API tests run with `npm test` from `frontend/` (Node's built-in test runner, no extra test framework dependency).
