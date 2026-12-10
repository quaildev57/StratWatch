from unittest.mock import patch

from app import create_app
from app.extensions import db
from app.ingestion.cisa_advisories import sync as sync_advisories
from app.ingestion.cisa_kev import sync as sync_kev
from app.ingestion.gdelt import sync as sync_gdelt
from app.ingestion.mitre_attack import sync as sync_mitre
from app.models import Advisory, Article, AttackTactic, AttackTechnique, IngestionLog, Vulnerability


class TestConfig:
    TESTING = True
    SECRET_KEY = "test-only"
    SQLALCHEMY_DATABASE_URI = "sqlite://"
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    FRONTEND_ORIGINS = ["http://localhost:5173"]
    LOG_LEVEL = "CRITICAL"


def setup_app():
    app = create_app(TestConfig)
    with app.app_context():
        db.create_all()
    return app


def test_kev_normalizes_deduplicates_and_preserves_researcher_notes():
    app = setup_app()
    payload = {"dateReleased": "2026-12-01T00:00:00.000Z", "vulnerabilities": [{"cveID": "CVE-2026-12345", "vendorProject": "Acme", "product": "Widget", "vulnerabilityName": "Example", "shortDescription": "Exploit observed", "dateAdded": "2026-11-20", "dueDate": "2026-12-20", "knownRansomwareCampaignUse": "Unknown"}]}
    with app.app_context(), patch("app.ingestion.cisa_kev.fetch_json", return_value=payload):
        first = sync_kev(db.session)
        db.session.commit()
        record = db.session.query(Vulnerability).one()
        record.researcher_notes = "Keep this note"
        db.session.commit()
        again = sync_kev(db.session)
        db.session.commit()
        assert record.researcher_notes == "Keep this note"
        assert db.session.query(Vulnerability).count() == 1
        assert first.records_created == 1
        assert again.records_updated == 1


def test_advisory_feed_creates_source_attributed_records():
    app = setup_app()
    xml = b"<rss><channel><lastBuildDate>Tue, 01 Dec 2026 10:00:00 GMT</lastBuildDate><item><title>Security Advisory CVE-2026-7777</title><link>https://www.cisa.gov/news-events/alerts/example</link><guid>cisa-example</guid><description>Official notice</description><pubDate>Tue, 01 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>"
    with app.app_context(), patch("app.ingestion.cisa_advisories.fetch_bytes", return_value=xml):
        result = sync_advisories(db.session)
        db.session.commit()
        item = db.session.query(Advisory).one()
        assert result.records_created == 1
        assert item.identifiers == ["CVE-2026-7777"]
        assert item.source_url.endswith("example")


def test_gdelt_deduplicates_urls_and_marks_as_reported_news():
    app = setup_app()
    payloads = [
        {"articles": [{"title": "Reported development", "url": "https://news.example/story", "domain": "news.example", "seendate": "20261201T120000Z"}]},
        {"articles": [{"title": "Reported development", "url": "https://news.example/story", "domain": "news.example", "seendate": "20261201T120000Z"}]},
    ]
    with app.app_context(), patch("app.ingestion.gdelt.configured_topics", return_value={"one": "query one", "two": "query two"}), patch("app.ingestion.gdelt.time.sleep"), patch("app.ingestion.gdelt.fetch_json", side_effect=payloads):
        result = sync_gdelt(db.session)
        db.session.commit()
        article = db.session.query(Article).one()
        assert result.records_created == 1
        assert result.records_updated == 1
        assert article.classification == "reported_news"
        assert article.published_at.year == 2026
        assert {tag.topic_key for tag in article.topic_tags} == {"one", "two"}


def test_mitre_sync_adds_reference_tactics_and_techniques_without_attribution():
    app = setup_app()
    payload = {"objects": [
        {"type": "x-mitre-tactic", "name": "Initial Access", "x_mitre_shortname": "initial-access", "external_references": [{"source_name": "enterprise-attack", "external_id": "TA0001", "url": "https://attack.mitre.org/tactics/TA0001/"}]},
        {"type": "attack-pattern", "name": "Exploit Public-Facing Application", "description": "Reference description", "x_mitre_is_subtechnique": False, "kill_chain_phases": [{"kill_chain_name": "enterprise-attack", "phase_name": "initial-access"}], "external_references": [{"source_name": "enterprise-attack", "external_id": "T1190", "url": "https://attack.mitre.org/techniques/T1190/"}]},
        {"type": "attack-pattern", "name": "Deprecated", "x_mitre_deprecated": True, "external_references": [{"source_name": "enterprise-attack", "external_id": "T9999"}]},
    ]}
    with app.app_context(), patch("app.ingestion.mitre_attack.fetch_json", return_value=payload):
        sync_mitre(db.session)
        db.session.commit()
        technique = db.session.query(AttackTechnique).one()
        assert technique.external_id == "T1190"
        assert [t.external_id for t in technique.tactics] == ["TA0001"]
        assert db.session.query(AttackTactic).count() == 1


def test_api_empty_collections_and_invalid_pagination_are_explicit():
    app = setup_app()
    client = app.test_client()
    response = client.get("/api/articles")
    assert response.status_code == 200
    assert response.get_json()["data"] == []
    response = client.get("/api/vulnerabilities?page=bad")
    assert response.status_code == 400
    assert response.get_json()["error"]["code"] == "invalid_pagination"
    assert client.get("/api/articles?date_from=yesterday").get_json()["error"]["code"] == "invalid_date"
    assert client.post("/api/ingestion/refresh", json=["cisa_kev"]).get_json()["error"]["code"] == "invalid_refresh"


def test_refresh_failure_is_logged_without_fabricating_records():
    app = setup_app()
    from app.ingestion.manager import _run
    with patch("app.ingestion.cisa_kev.sync", side_effect=RuntimeError("test upstream failure")):
        # The manager registry uses import-time function references; inject the failure directly.
        with patch("app.ingestion.manager.SYNCERS", {"cisa_kev": lambda _session: (_ for _ in ()).throw(RuntimeError("test upstream failure"))}):
            _run(app, "test-run", ["cisa_kev"])
    with app.app_context():
        assert db.session.query(Vulnerability).count() == 0
        log = db.session.query(IngestionLog).one()
        assert log.status == "failed"
        assert log.error_summary == "Unexpected ingestion failure; details are in server logs."
        assert db.session.query(IngestionLog).count() == 1
