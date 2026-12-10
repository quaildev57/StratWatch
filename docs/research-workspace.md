# Research and verification workspace

The Saved Investigations section stores research in SQLite. It links existing source records; it does not create replacement or paraphrased source records. Original publisher URLs and source classifications remain attached to evidence items.

## Researcher-controlled assessment

Verification is only changed by a researcher through the investigation API or interface:

- `unreviewed` — no researcher review recorded
- `partially_corroborated` — some supporting evidence is recorded, with gaps remaining
- `corroborated` — the researcher considers the claim corroborated by the linked evidence
- `disputed` — contradictory evidence is recorded

The current confidence value is independently researcher-controlled (`unassessed`, `low`, `moderate`, or `high`). Neither value is inferred from the number of sources or assigned by the application.

## Evidence and notes

An investigation can link multiple stored GDELT articles, CISA advisories, and CISA KEV vulnerabilities. Each link is marked by the researcher as `supporting`, `contradictory`, `context`, or `related`. Linking a record does not change that source's original classification. In particular, a news report remains reported news, and a KEV entry does not become evidence of an attack against a named organisation.

Notes are append-only and require a category:

- Observed information
- Source-reported claim
- Researcher interpretation
- Outstanding question
- Contradictory report
- Confidence assessment
- Researcher note

The interface labels each category and timestamp. Changes to workflow status, verification status, and confidence are also recorded in the note trail. Source links may be removed from an investigation, but the underlying source record remains stored.

## API

- `GET /api/investigations?search=&status=&verification_status=&page=1&per_page=25`
- `POST /api/investigations` with `title` and optional `summary`
- `GET /api/investigations/<id>`
- `PUT /api/investigations/<id>` with `title`, `summary`, `status`, `verification_status`, and/or `confidence_level`
- `POST /api/investigations/<id>/notes` with `type` and `content`
- `POST /api/investigations/<id>/sources` with `type`, `id`, and optional `link_role`
- `DELETE /api/investigations/<id>/sources/<evidence_id>` to unlink one source
- `PUT /api/vulnerabilities/<CVE-ID>/saved` with `{"saved":true}` or `{"saved":false}`
- `GET /api/vulnerabilities?saved=true` to find saved KEV records
- `GET /api/articles?saved=true` to find saved GDELT articles

## Workspace limits

Authentication and per-user workspaces are not part of this module. Saved articles, vulnerabilities, notes, verification, and investigation records are shared by users of this local application instance. Researchers should avoid storing sensitive personal information; the application is intended for public-source research.
