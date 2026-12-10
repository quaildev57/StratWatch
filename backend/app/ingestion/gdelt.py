import hashlib
import logging
import os
from datetime import datetime, timezone
import time
from urllib.parse import urlencode

from app.ingestion.base import SyncResult, parse_datetime
from app.ingestion.catalog import ensure_source
from app.ingestion.http import ExternalSourceError, fetch_json
from app.models import Article, ArticleTopic

logger = logging.getLogger(__name__)
SOURCE_KEY = "gdelt"
DEFAULT_TOPICS = {
    "cybersecurity": "(cybersecurity OR cyberattack OR ransomware)",
    "defence_military": "(defence OR military OR armed forces)",
    "critical_infrastructure": '"critical infrastructure"',
    "sanctions_trade": "(sanctions OR trade restrictions)",
    "international_relations": '"international relations"',
    "regional_security": '"regional security"',
    "political_developments": "(election OR parliament OR government)",
}


def configured_topics():
    raw = os.getenv("GDELT_TOPICS_JSON")
    if not raw:
        return DEFAULT_TOPICS
    import json
    try:
        topics = json.loads(raw)
    except json.JSONDecodeError as error:
        raise ExternalSourceError("GDELT_TOPICS_JSON must be a JSON object.") from error
    if not isinstance(topics, dict) or not all(isinstance(k, str) and isinstance(v, str) for k, v in topics.items()):
        raise ExternalSourceError("GDELT topics must map string labels to string queries.")
    return topics


def sync(session):
    source = ensure_source(session, SOURCE_KEY)
    topics = configured_topics()
    base = source.source_url
    result = SyncResult()
    for index, (topic, query) in enumerate(topics.items()):
        if index:
            time.sleep(5)
        params = urlencode({"query": query, "mode": "ArtList", "format": "json", "maxrecords": 75, "timespan": "7d", "sort": "HybridRel"})
        payload = fetch_json(f"{base}?{params}")
        if not isinstance(payload, dict) or not isinstance(payload.get("articles", []), list):
            raise ExternalSourceError("GDELT response did not contain an article list.")
        articles = payload.get("articles", [])
        result.records_seen += len(articles)
        for item in articles:
            if not isinstance(item, dict):
                result.warnings.append("Skipped a GDELT item that was not an object.")
                continue
            url = str(item.get("url") or "").strip()
            title = str(item.get("title") or "").strip()
            if not url.startswith(("https://", "http://")) or not title:
                result.warnings.append("Skipped GDELT article without a valid title and URL.")
                continue
            external_id = hashlib.sha256(url.encode("utf-8")).hexdigest()
            article = session.query(Article).filter_by(external_id=external_id).one_or_none()
            created = article is None
            if created:
                article = Article(external_id=external_id, source_id=source.id, title=title, url=url)
                session.add(article)
            article.source_id = source.id
            article.title = title
            article.url = url
            article.publisher = item.get("domain")
            article.published_at = parse_datetime(item.get("seendate")) or parse_gdelt_datetime(item.get("seendate"))
            article.classification = "reported_news"
            article.source_metadata = {key: item[key] for key in ("sourceCountry", "language", "domain") if item.get(key) is not None}
            if session.get(ArticleTopic, (article.id, topic)) is None if article.id is not None else True:
                article.topic_tags.append(ArticleTopic(topic_key=topic))
            if created:
                result.records_created += 1
            else:
                result.records_updated += 1
    return result


def parse_gdelt_datetime(value):
    if not value:
        return None
    try:
        return datetime.strptime(str(value), "%Y%m%dT%H%M%SZ").replace(tzinfo=timezone.utc)
    except ValueError:
        return None
