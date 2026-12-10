import logging
import re
from email.utils import parsedate_to_datetime
from xml.etree import ElementTree

from app.ingestion.base import SyncResult, parse_datetime
from app.ingestion.catalog import ensure_source
from app.ingestion.http import ExternalSourceError, fetch_bytes
from app.models import Advisory


logger = logging.getLogger(__name__)
SOURCE_KEY = "cisa_advisories"
CVE_PATTERN = re.compile(r"\bCVE-\d{4}-\d{4,}\b", re.IGNORECASE)


def sync(session):
    source = ensure_source(session, SOURCE_KEY)
    payload = fetch_bytes(source.source_url)
    try:
        root = ElementTree.fromstring(payload)
    except ElementTree.ParseError as error:
        raise ExternalSourceError("CISA advisory feed returned invalid XML.") from error

    channel = root.find("channel")
    if channel is None:
        channel = root.find("{http://www.w3.org/2005/Atom}entry")
    if channel is None:
        raise ExternalSourceError("CISA advisory feed did not contain an RSS channel.")

    items = channel.findall("item")
    if not items:
        items = root.findall(".//item")
    result = SyncResult(records_seen=len(items))
    result.source_updated_at = parse_feed_date(channel.findtext("lastBuildDate"))

    for item in items:
        title = clean_text(item.findtext("title"))
        link = clean_text(item.findtext("link"))
        if not title or not link or not link.startswith(("https://", "http://")):
            result.warnings.append("Skipped an advisory without a valid title and absolute link.")
            continue
        external_id = clean_text(item.findtext("guid")) or link
        description = clean_text(item.findtext("description"))
        published_at = parse_feed_date(item.findtext("pubDate"))
        identifiers = sorted(set(CVE_PATTERN.findall(f"{title} {description or ''}")), key=str.casefold)

        advisory = session.query(Advisory).filter_by(external_id=external_id).one_or_none()
        created = advisory is None
        if created:
            advisory = Advisory(external_id=external_id, source_id=source.id, title=title, source_url=link)
            session.add(advisory)
        advisory.source_id = source.id
        advisory.title = title
        advisory.description = description
        advisory.source_url = link
        advisory.publisher = source.publisher
        advisory.published_at = published_at
        advisory.identifiers = identifiers
        if created:
            result.records_created += 1
        else:
            result.records_updated += 1

    if result.warnings:
        logger.warning("CISA advisory feed skipped %s invalid items", len(result.warnings))
    return result


def parse_feed_date(value):
    if not value:
        return None
    parsed = parse_datetime(value)
    if parsed:
        return parsed
    try:
        parsed = parsedate_to_datetime(value)
    except (TypeError, ValueError, OverflowError):
        return None
    return parse_datetime(parsed)


def clean_text(value):
    if value is None:
        return None
    text = " ".join(str(value).split()).strip()
    return text or None
