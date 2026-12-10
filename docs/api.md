# StratWatch REST API

Base URL: `http://localhost:5000/api`. The API returns JSON unless an endpoint is documented as a download. Collection responses use `{"data":[...]}`; paginated collections also include a `pagination` object. Errors use `{"error":{"code":"...","message":"..."}}` and do not include stack traces. All query and body values are validated by the Flask API; SQLAlchemy binds query values rather than interpolating SQL.

This first version has no authentication or user isolation. Local saved records, investigations, and reports are shared by anyone who can access the application. Keep the Flask service on a trusted network and set `FRONTEND_ORIGINS` to the exact browser origins allowed to call it.

## Health, sources, and collection

| Method and path | Purpose |
| --- | --- |
| `GET /health` | API and database connectivity status; returns `200` or degraded `503`. |
| `GET /sources` | Configured public sources and their last-attempt/success status. |
| `GET /ingestion/status` | Sources and recent collection run logs. |
| `POST /ingestion/refresh` | Start an asynchronous refresh. Optional body: `{"sources":["cisa_kev","gdelt"]}`. Omit `sources` to request all; returns `202` and a `run_id`, or `409` if a refresh is already running. |

## Cyber intelligence and reference data

| Method and path | Query/body | Purpose |
| --- | --- | --- |
| `GET /vulnerabilities` | `search`, `vendor`, `product`, `date_from`, `date_to`, `saved`, `page`, `per_page` | Filter stored CISA KEV records. Dates use `YYYY-MM-DD`; page size is capped at 100. |
| `GET /vulnerabilities/{cve_id}` | — | Retrieve one stored CVE record. |
| `PUT /vulnerabilities/{cve_id}/saved` | `{"saved":true}` or `{"saved":false}` | Persistently save/unsave a vulnerability in this shared workspace. |
| `GET /advisories` | `search`, `date_from`, `date_to`, `page`, `per_page` | List stored CISA advisories. |
| `GET /mitre/tactics` | — | List stored ATT&CK tactics. |
| `GET /mitre/techniques` | — | List stored ATT&CK techniques and tactic references. |

## Articles and geography

| Method and path | Query/body | Purpose |
| --- | --- | --- |
| `GET /articles` | `search`, `topic`, `publisher`, `publisher_country`, `date_from`, `date_to`, `saved`, `page`, `per_page` | Search/filter stored GDELT discovery articles. `publisher_country` is source metadata, not event location. |
| `GET /articles/{id}` | — | Retrieve one stored article with original URL and source attribution. |
| `PUT /articles/{id}/saved` | `{"saved":true}` or `{"saved":false}` | Persistently save/unsave an article. |
| `GET /geography/events` | `topic`, `location`, `search`, `date_from`, `date_to`, `limit` (1–5000) | List only records with researcher-entered, source-supported coordinates. |
| `POST /geography/events/{article_id}/location` | `location_label`, `latitude`, `longitude`, `evidence_type`, `evidence_url`, `evidence_note`, `coordinates_source_supported:true` | Create/update a documented map annotation. The API validates coordinate bounds and requires a public HTTP(S) evidence URL and researcher attestation. |
| `DELETE /geography/events/{article_id}/location` | — | Remove the article's location annotation. |

## Investigations and reports

| Method and path | Query/body | Purpose |
| --- | --- | --- |
| `GET /investigations` | `search`, `status`, `verification_status`, `page`, `per_page` | List investigations. |
| `POST /investigations` | `title`, optional `summary` | Create a researcher workspace. |
| `GET /investigations/{id}` | — | Return investigation, evidence links, and notes. |
| `PUT /investigations/{id}` | `title`, `summary`, `status`, `verification_status`, `confidence_level` | Update researcher-managed fields; assessment changes are recorded in the note trail. |
| `POST /investigations/{id}/notes` | `type`, `content` | Append a categorized researcher note. |
| `POST /investigations/{id}/sources` | `type` (`article`, `advisory`, `vulnerability`), `id`, optional `link_role` | Link an existing stored source record. |
| `DELETE /investigations/{id}/sources/{evidence_id}` | — | Remove a link without deleting its source record. |
| `GET /reports` | `search`, `page`, `per_page` | List saved reports. |
| `POST /reports` | `investigation_id`, optional `title` | Generate a report from an investigation that has linked source records. |
| `GET /reports/{id}` | — | Retrieve editable report sections and its bibliography snapshot. |
| `PUT /reports/{id}` | optional `title`, optional `sections` object | Save researcher edits. |
| `GET /reports/{id}/export` | — | Download the report as a PDF attachment. |

## Analytics

`GET /analytics/summary?period=30|90|365` returns period-bounded record counts and monthly trends, GDELT topic and publisher-country distributions, article classifications, source coverage, and recent ingestion health. The method and date-basis caveats are included in [analytics methodology](analytics.md).

## Error handling and limits

Common validation errors return `400`; missing records return `404`; concurrent source refreshes return `409`; database unavailability returns `503`; unexpected server errors return a generic `500` response. Query pagination uses `page` (minimum 1) and `per_page` (1–100). Endpoints with explicitly bounded limits apply their documented cap. See the feature-specific documents for source classifications, evidence rules, and research limitations.
