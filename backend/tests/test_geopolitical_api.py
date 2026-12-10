from datetime import datetime, timezone

from app import create_app
from app.extensions import db
from app.ingestion.catalog import ensure_source
from app.models import Article, ArticleTopic, SavedArticle


class TestConfig:
    TESTING = True
    SECRET_KEY = "test-only"
    SQLALCHEMY_DATABASE_URI = "sqlite://"
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    FRONTEND_ORIGINS = ["http://localhost:5173"]
    LOG_LEVEL = "CRITICAL"


def geopolitical_client():
    app = create_app(TestConfig)
    with app.app_context():
        db.create_all()
        source = ensure_source(db.session, "gdelt")
        critical = Article(external_id="a" * 64, source=source, title="Critical infrastructure reported", url="https://publisher.example/report", publisher="Example Publisher", published_at=datetime(2026, 12, 1, tzinfo=timezone.utc), classification="reported_news", source_metadata={"sourceCountry": "United States", "language": "English"})
        relations = Article(external_id="b" * 64, source=source, title="Diplomatic relations", url="https://publisher.example/diplomacy", publisher="Other Publisher", published_at=datetime(2026, 11, 1, tzinfo=timezone.utc), classification="reported_news", source_metadata={"language": "English"})
        critical.topic_tags.append(ArticleTopic(topic_key="critical_infrastructure"))
        relations.topic_tags.append(ArticleTopic(topic_key="international_relations"))
        db.session.add_all([critical, relations])
        db.session.commit()
        db.session.add(SavedArticle(article_id=relations.id))
        db.session.commit()
    return app.test_client()


def test_article_filters_use_source_topics_and_publisher_country_metadata():
    client = geopolitical_client()
    response = client.get("/api/articles?topic=critical_infrastructure&publisher=Example&publisher_country=United%20States&date_from=2026-12-01&date_to=2026-12-02")
    assert response.status_code == 200
    result = response.get_json()
    assert result["pagination"]["total"] == 1
    article = result["data"][0]
    assert article["classification"] == "reported_news"
    assert article["source_metadata"]["sourceCountry"] == "United States"
    assert article["is_saved"] is False


def test_saved_article_api_persists_toggle_and_saved_only_filter():
    client = geopolitical_client()
    records = client.get("/api/articles?saved=true").get_json()["data"]
    assert len(records) == 1
    saved = records[0]
    assert saved["title"] == "Diplomatic relations"
    response = client.put(f"/api/articles/{saved['id']}/saved", json={"saved": False})
    assert response.status_code == 200
    assert response.get_json()["data"]["is_saved"] is False
    assert client.get("/api/articles?saved=true").get_json()["data"] == []
    assert client.get("/api/articles?saved=false").get_json()["pagination"]["total"] == 2
    saved_again = client.put(f"/api/articles/{saved['id']}/saved", json={"saved": True})
    client.put(f"/api/articles/{saved['id']}/saved", json={"saved": True})
    assert saved_again.get_json()["data"]["saved_at"]
    assert client.get("/api/articles?saved=true").get_json()["pagination"]["total"] == 1


def test_saved_state_requires_boolean_and_preserves_original_article_link():
    client = geopolitical_client()
    item = client.get("/api/articles").get_json()["data"][0]
    invalid = client.put(f"/api/articles/{item['id']}/saved", json={"saved": "yes"})
    assert invalid.status_code == 400
    detail = client.get(f"/api/articles/{item['id']}").get_json()["data"]
    assert detail["url"].startswith("https://publisher.example/")
