import logging
import re

from app.ingestion.base import SyncResult, parse_date, parse_datetime
from app.ingestion.catalog import ensure_source
from app.ingestion.http import ExternalSourceError, fetch_json
from app.models import Vulnerability


logger = logging.getLogger(__name__)
SOURCE_KEY = "cisa_kev"
CVE_PATTERN = re.compile(r"^CVE-\d{4}-\d{4,}$", re.IGNORECASE)


def sync(session):
    source = ensure_source(session, SOURCE_KEY)
    payload = fetch_json(source.source_url)
    if not isinstance(payload, dict) or not isinstance(payload.get("vulnerabilities"), list):
        raise ExternalSourceError("CISA KEV response did not contain a vulnerability list.")

    result = SyncResult(records_seen=len(payload["vulnerabilities"]))
    result.source_updated_at = parse_datetime(payload.get("dateReleased"))
    for item in payload["vulnerabilities"]:
        if not isinstance(item, dict):
            result.warnings.append("Skipped a catalog item that was not an object.")
            continue
        cve_id = str(item.get("cveID", "")).strip().upper()
        date_added = parse_date(item.get("dateAdded"))
        if not CVE_PATTERN.fullmatch(cve_id) or date_added is None:
            result.warnings.append(f"Skipped an invalid catalog item ({cve_id or 'missing CVE'}).")
            continue

        vulnerability = session.query(Vulnerability).filter_by(cve_id=cve_id).one_or_none()
        created = vulnerability is None
        if created:
            vulnerability = Vulnerability(cve_id=cve_id, source_id=source.id)
            session.add(vulnerability)
        vulnerability.source_id = source.id
        vulnerability.vendor_project = clean_text(item.get("vendorProject"))
        vulnerability.product = clean_text(item.get("product"))
        vulnerability.vulnerability_name = clean_text(item.get("vulnerabilityName"))
        vulnerability.description = clean_text(item.get("shortDescription"))
        vulnerability.date_added = date_added
        vulnerability.due_date = parse_date(item.get("dueDate"))
        vulnerability.known_ransomware_use = clean_text(item.get("knownRansomwareCampaignUse"))
        vulnerability.source_url = source.source_url
        if created:
            result.records_created += 1
        else:
            result.records_updated += 1

    if result.warnings:
        logger.warning("CISA KEV skipped %s invalid catalog records", len(result.warnings))
    return result


def clean_text(value):
    if value is None:
        return None
    text = " ".join(str(value).split()).strip()
    return text or None
