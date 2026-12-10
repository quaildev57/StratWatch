# Testing and security notes

## Verification commands

Run from the repository root:

```powershell
backend\.venv\Scripts\python.exe -m pytest
backend\.venv\Scripts\python.exe -m pip_audit --local
npm --prefix frontend test
npm --prefix frontend run build
npm --prefix frontend audit
```

Pytest covers health and database errors, CORS, ingestion parsing and failures, cyber/geopolitical collections, filters and saved states, evidence-backed geography, investigations/reports/PDF exports, and analytics aggregates. The frontend test command runs Node's built-in API-client tests plus focused React component tests in jsdom. Plotly itself is mocked in component tests; the production Vite build verifies its actual package import and chunk output.

Use `backend\.venv\Scripts\python.exe -m flask --app wsgi db check` from `backend/` after model changes to check migration drift. For migrations, inspect the generated upgrade/downgrade operations before applying them. `pip-audit` is included in development requirements; it checks installed Python dependencies against known advisories. `npm audit` performs the corresponding check for JavaScript dependencies.

## Security controls

- Flask refuses to start if `SECRET_KEY` is missing or still uses an example placeholder. Create a private repository-root `.env` with a unique secret; `.env` is ignored by Git.
- CORS only reflects origins from `FRONTEND_ORIGINS`. Use exact trusted origins for a deployment.
- SQL is composed through SQLAlchemy ORM filters and bound values; user text is not interpolated into SQL statements.
- Error handlers return structured messages without stack traces. Unexpected errors are recorded in server logs.
- Public-source ingestion has response-size, timeout, and pacing limits; it does not collect private information or perform scanning or exploitation.
- Coordinate annotations require bounded coordinates, a public HTTP(S) evidence URL, source-support notes, and researcher attestation. No geocoding or publisher-country mapping is performed.
- Secrets, local environment files, SQLite databases, Python environments, Node dependencies, and build outputs are excluded by `.gitignore`.

## Scope and limitations

The app does not implement authentication or per-user authorization. Investigation notes, saved records, and reports are shared by users who can access the service. Run it on a trusted network; do not expose it as a multi-user public service without adding authentication and authorization. The suite uses temporary SQLite databases and mocked upstream HTTP responses for deterministic checks; it does not guarantee that external feeds are currently reachable. Advisory checks require network access to package security databases.
