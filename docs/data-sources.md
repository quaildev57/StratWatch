# Public data sources and ingestion

StratWatch ingests public, source-attributed material. It does not assert that a news story is true or that a listed vulnerability was used against a particular organisation. Researcher verification is separate from source collection.

| Source | Public method | Stored data and classification |
| --- | --- | --- |
| CISA KEV | [JSON catalogue](https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json) | CISA vulnerability fields, CVE identifier, dates, ransomware-use field, and catalogue URL. Inclusion means CISA lists it as known exploited; it is not evidence of an attack on a named victim. |
| CISA advisories | [RSS feed](https://www.cisa.gov/cybersecurity-advisories/all.xml) | Feed title, summary, publication date, publisher, original URL, and CVE identifiers present in feed text. Classified as an official advisory. |
| GDELT DOC 2.0 | [Documented DOC API](https://blog.gdeltproject.org/gdelt-doc-2-0-api-debuts/) | Recent article results, title, original URL, domain, seen date, and available country/language metadata. Classified as reported news, not confirmed events. |
| MITRE ATT&CK Enterprise | [Official STIX data](https://attack.mitre.org/resources/attack-data-and-tools/) | Tactic and technique reference records with official links. This knowledge base is not automatically attributed to collected articles or incidents. |

Public-source responses are bounded at 64 MiB so the official ATT&CK Enterprise STIX bundle (about 53 MiB) can be collected while unusually large responses remain capped.

## Refresh and status

`POST /api/ingestion/refresh` accepts an optional JSON body such as `{"sources":["cisa_kev","gdelt"]}`. Omitting `sources` requests all configured sources. The API returns `202` and a run identifier; ingestion proceeds in a single background worker. A concurrent refresh returns `409`. `GET /api/ingestion/status` reports source last-attempt, last-success, last-status, upstream update date when available, and recent per-source logs. Failures are recorded without inserting replacement or synthetic records.

The GDELT worker runs seven configurable topic searches, requests at most 75 articles per topic over the most recent seven days, and waits five seconds between searches. This conservative pacing can make a full refresh take a minute or longer. `GDELT_TOPICS_JSON` may replace the topic map with a JSON object mapping labels to query strings. It does not expand GDELT's available time window or guarantee comprehensive coverage. GDELT results are discovery leads; researchers should consult and cite the original publisher.

Article records are deduplicated by SHA-256 of the original URL. Topic labels are stored separately so a duplicate article returned for more than one search remains one article with multiple topics. CISA KEV records use the CVE identifier; advisories use their feed GUID (or original link); MITRE objects use official ATT&CK identifiers. Ingestion updates source-derived fields and leaves researcher notes intact.

## API collections

- `GET /api/sources`
- `GET /api/ingestion/status`
- `POST /api/ingestion/refresh`
- `GET /api/vulnerabilities?search=&vendor=&product=&date_from=&date_to=&page=1&per_page=25`
- `GET /api/vulnerabilities/<CVE-ID>`
- `GET /api/advisories?search=&date_from=&date_to=&page=1&per_page=25`
- `GET /api/articles?search=&topic=&publisher=&publisher_country=&date_from=&date_to=&saved=true&page=1&per_page=25`
- `GET /api/articles/<id>`
- `PUT /api/articles/<id>/saved` with `{"saved":true}` or `{"saved":false}`
- `GET /api/geography/events?topic=&location=&date_from=&date_to=&limit=1000`
- `POST /api/geography/events/<article_id>/location`
- `DELETE /api/geography/events/<article_id>/location`
- `GET /api/investigations`
- `POST /api/investigations`
- `GET /api/investigations/<id>`
- `PUT /api/investigations/<id>`
- `POST /api/investigations/<id>/notes`
- `POST /api/investigations/<id>/sources`
- `GET /api/mitre/tactics`
- `GET /api/mitre/techniques`

Collection endpoints return `data`; paginated endpoints also include `pagination`. Errors have a stable `error.code` and user-safe `error.message`.

The Geopolitical Monitor exposes the seven GDELT topic labels as research filters, plus keyword, date, publisher, and publisher-country filtering. The country field comes from GDELT `sourceCountry` metadata and describes the publisher/source context. It is not event geography and is not used as a map location. Every result remains classified as reported news. Saved articles are stored in SQLite and can be queried with `GET /api/articles?saved=true`; the boolean saved state can be toggled through the `PUT` endpoint above. This first version has a single shared local research workspace and does not associate saved records with individual user accounts.

## Geographic location evidence

The map contains only article records with an explicit `GeographicLocation` annotation. The GDELT source does not supply event coordinates, and the application does not geocode article text, infer locations from publisher metadata, or seed demonstration markers. Unknown locations remain absent from the map.

To document a map point, the researcher selects a stored GDELT article and supplies a location label, latitude and longitude, evidence type (`source_reported` or `official_statement`), public evidence URL, and a note describing the source support. The API validates coordinate bounds and requires an explicit researcher attestation that the cited source supports the coordinate pair. This captures a traceable research claim; StratWatch does not independently verify the linked source. The UI keeps the article’s publication date separate from any event date, which remains unknown unless independently recorded later. Location annotations can be filtered by article topic, publication date, and the researcher-entered location label.

The map uses Leaflet and the OpenStreetMap standard tile service with visible attribution. Tile requests go to OpenStreetMap servers under their usage policy; deployments with sustained traffic should use a suitable tile provider or self-hosted tiles. Leaflet.markercluster groups overlapping points at low zoom levels.

## Limitations

The application stores ingestion status and records in its configured SQLAlchemy database, SQLite by default. GDELT is an external discovery API whose availability, indexing and metadata may vary. The CISA RSS format can change; malformed or unavailable feeds are logged. Source metadata is not treated as verified geolocation. The first version does not geocode articles or infer event locations, responsibility, severity, or affected organisations.
