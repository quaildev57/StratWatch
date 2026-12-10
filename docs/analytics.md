# Dashboard analytics

The Overview dashboard calls `GET /api/analytics/summary?period=30|90|365`. The endpoint aggregates persisted SQLite records and ingestion logs; it does not create sample metrics. `record_counts` and both monthly trend series cover the selected trailing calendar-day period, using article/advisory publication dates and CISA KEV date-added dates. Monthly buckets can overlap the exact day boundary at the first and last month; the API also returns the precise start and end dates. Article topic tags can overlap, so topic totals need not equal the article count.

Publisher-country distribution uses GDELT's `sourceCountry` article metadata only. It does not identify an event location. Article classification counts show stored source classifications. StratWatch does not yet have a normalized confirmed-incident category dataset, so these are not presented as confirmed incident analytics. Geography can be entered as evidence-backed article locations in the map workspace, but it is not rolled up here as event attribution.

Source coverage shows database record counts and the latest source sync state. Ingestion health summarizes the most recent 100 ingestion runs and lists up to 12 individual outcomes, including source error summaries. An empty period produces zero totals and explanatory empty chart states.

## Endpoint

`GET /api/analytics/summary?period=90` returns the period boundaries, record counts, monthly CISA trends, GDELT topic/publisher-country/classification distributions, per-source record coverage, and recent ingestion health. Only `30`, `90`, and `365` day windows are accepted. Invalid periods return a structured 400 response.
