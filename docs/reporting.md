# Intelligence reports

StratWatch reports are persistent, editable research documents generated from an existing investigation. The report creation endpoint requires at least one linked article, CISA advisory, or CISA KEV record. The bibliography preserves each record's original URL, publisher, source-provided date, classification, and the researcher's evidence relationship as a snapshot from generation time.

Generated text is deliberately limited to stored information: the Background section uses the investigator-entered summary; Key Developments contains observed information, source-reported claims, and contradictory reports; Analytical Assessment contains researcher interpretations and confidence assessments; Confidence and Limitations records the current researcher-controlled verification/confidence labels and outstanding-question notes. Executive Summary and Conclusion start blank. No AI-written conclusions, inferred event facts, or invented details are added.

Researchers can edit the title and seven narrative sections. Editing does not rewrite the bibliography snapshot or the original source records. PDF export is produced by the Flask API using ReportLab and includes generation time, the editable section text, and linked source references. Reports are shared in the local workspace; authentication and per-user access controls are not implemented.

## Endpoints

- `GET /api/reports?search=&page=&per_page=` lists saved reports.
- `POST /api/reports` accepts `{"investigation_id": 1, "title": "Optional title"}` and generates a report from linked evidence.
- `GET /api/reports/{id}` returns a saved report, editable sections, and bibliography.
- `PUT /api/reports/{id}` accepts an optional `title` and/or `sections` object containing any of `executive_summary`, `background`, `key_developments`, `evidence_sources`, `analytical_assessment`, `confidence_limitations`, or `conclusion`.
- `GET /api/reports/{id}/export` downloads an `application/pdf` attachment.

Invalid data returns a structured 4xx response. Missing reports return 404, and generating from an investigation with no linked evidence returns 400.
