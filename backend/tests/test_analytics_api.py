from datetime import date, datetime, timezone

from app import create_app
from app.extensions import db
from app.ingestion.catalog import ensure_source
from app.models import Advisory, Article, ArticleTopic, IngestionLog, Vulnerability


class TestConfig:
    TESTING = True
    SECRET_KEY = "test-only"
    SQLALCHEMY_DATABASE_URI = "sqlite://"
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    FRONTEND_ORIGINS = ["http://localhost:5173"]
    LOG_LEVEL = "CRITICAL"


def analytics_client():
    app = create_app(TestConfig)
    with app.app_context():
        db.create_all()
        gdelt = ensure_source(db.session, "gdelt")
        kev = ensure_source(db.session, "cisa_kev")
        advisories = ensure_source(db.session, "cisa_advisories")
        today = datetime.now(timezone.utc)
        article = Article(external_id="e" * 64, source=gdelt, title="Reported public development", url="https://publisher.example/story", publisher="Example Press", published_at=today, classification="reported_news", source_metadata={"sourceCountry": "Japan"})
        article.topic_tags.append(ArticleTopic(topic_key="regional_security"))
        db.session.add_all([article, Vulnerability(cve_id="CVE-2026-0001", source=kev, date_added=date.today(), source_url=kev.source_url), Advisory(external_id="test-advisory", source=advisories, title="Official advisory", source_url="https://cisa.gov/advisory", published_at=today), IngestionLog(run_id="test-run", source=gdelt, status="success", records_seen=1, records_created=1)])
        db.session.commit()
    return app.test_client()


def test_analytics_are_aggregated_from_persisted_records():
    client = analytics_client()
    response = client.get("/api/analytics/summary?period=30")
    assert response.status_code == 200
    data = response.get_json()["data"]
    assert data["record_counts"] == {"articles": 1, "advisories": 1, "vulnerabilities": 1, "total": 3}
    assert data["article_topics"] == [{"label": "regional_security", "count": 1}]
    assert data["publisher_country_distribution"] == [{"label": "Japan", "count": 1}]
    assert data["ingestion_health"]["counts"]["success"] == 1
    assert any(item["key"] == "cisa_kev" and item["counts"]["vulnerabilities"] == 1 for item in data["source_coverage"])
    assert "event location" in data["methodology"]["country"]


def test_analytics_period_validation_and_empty_database():
    client = analytics_client()
    assert client.get("/api/analytics/summary?period=all").status_code == 400
    empty_app = create_app(TestConfig)
    with empty_app.app_context():
        db.create_all()
    response = empty_app.test_client().get("/api/analytics/summary")
    assert response.status_code == 200
    assert response.get_json()["data"]["record_counts"]["total"] == 0
