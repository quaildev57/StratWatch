# StratWatch

StratWatch is a research platform for publicly available cybersecurity and geopolitical information. It is designed for passive research and source-attributed analysis.

## Repository structure

```text
backend/
  app/
    __init__.py       Flask application factory, extensions, routes, and error handling
    config.py         Environment-based configuration
    extensions.py     SQLAlchemy and migration extensions
    health.py         Health endpoint
    logging_config.py Structured application logging setup
  migrations/         Database migration repository
  wsgi.py             Flask CLI and WSGI entry point
  requirements.txt
  .flaskenv.example
frontend/
  src/                React application and API client
  index.html
  package.json
  vite.config.js
.env.example
```

## Requirements

- Python 3.11 or newer
- Node.js 20 or newer and npm
- PostgreSQL 14 or newer

## Local setup

1. Create a PostgreSQL database and user, for example `stratwatch`.
2. Copy `.env.example` to `.env` and set a unique `SECRET_KEY` and the correct `DATABASE_URL`.
3. Set up the backend:

   ```powershell
   cd backend
   py -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements-dev.txt
   flask --app wsgi db upgrade
   flask --app wsgi run
   ```

4. In another terminal, start the frontend:

   ```powershell
   cd frontend
   npm install
   npm run dev
   ```

The React app runs at `http://localhost:5173`; the Flask API runs at `http://localhost:5000`. The frontend reads its API base URL from `VITE_API_BASE_URL` in the repository `.env` file. The API health route is `GET /api/health`; it returns service status and whether the database can be reached. It does not expose credentials or internal errors.

## Configuration

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | SQLAlchemy PostgreSQL connection URL (`postgresql+psycopg://...`) |
| `SECRET_KEY` | Flask secret key; set locally and never commit it |
| `FRONTEND_ORIGINS` | Comma-separated allowed browser origins |
| `VITE_API_BASE_URL` | API base URL used by the browser client |
| `LOG_LEVEL` | Python log level (defaults to `INFO`) |

The backend also loads `backend/.flaskenv` if present. See `backend/.flaskenv.example` for local CLI configuration.

## Supporting libraries

- Flask-Migrate provides versioned Alembic database migrations for SQLAlchemy.
- psycopg is the PostgreSQL driver used by SQLAlchemy.
- Flask-Cors restricts browser API access to configured frontend origins.
- python-dotenv loads local `.env` and Flask CLI configuration files without committing secrets.
- Vite provides the React development server and production asset build.

## Database migrations

After changing SQLAlchemy models, generate and review a migration before applying it:

```powershell
cd backend
flask --app wsgi db migrate -m "describe schema change"
flask --app wsgi db upgrade
```

The initial migration repository is configured; application data models will be introduced with the ingestion module.

## Backend checks

```powershell
..\backend\.venv\Scripts\python.exe -m pytest
```

## Current scope

Module 1 establishes the application foundation and a service/database health check. No intelligence records or sample metrics are seeded. Data-source ingestion and research features will be added in later modules.
