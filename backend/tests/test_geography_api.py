from datetime import datetime, timezone

from app import create_app
from app.extensions import db
from app.ingestion.catalog import ensure_source
from app.models import Article, ArticleTopic


class TestConfig:
    TESTING = True
    SECRET_KEY = "test-only"
    SQLALCHEMY_DATABASE_URI = "sqlite://"
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    FRONTEND_ORIGINS = ["http://localhost:5173"]
    LOG_LEVEL = "CRITICAL"


def geography_client():
    app = create_app(TestConfig)
    with app.app_context():
        db.create_all()
        source = ensure_source(db.session, "gdelt")
        article = Article(external_id="c" * 64, source=source, title="Reported facility incident", url="https://publisher.example/incident", publisher="Example Publisher", published_at=datetime(2026, 12, 5, tzinfo=timezone.utc), classification="reported_news", source_metadata={"sourceCountry": "United States"})
        article.topic_tags.append(ArticleTopic(topic_key="critical_infrastructure"))
        db.session.add(article)
        db.session.commit()
        article_id = article.id
    return app.test_client(), article_id


def supported_location():
    return {
        "location_label": "Example publicly named facility",
        "latitude": 35.1,
        "longitude": 129.04,
        "evidence_type": "source_reported",
        "evidence_url": "https://publisher.example/incident",
        "evidence_note": "The cited article explicitly lists these coordinates for the named facility.",
        "coordinates_source_supported": True,
    }


def test_map_excludes_unknown_locations_until_explicit_evidence_is_saved():
    client, article_id = geography_client()
    before = client.get("/api/geography/events")
    assert before.status_code == 200
    assert before.get_json()["data"] == []

    response = client.post(f"/api/geography/events/{article_id}/location", json=supported_location())
    assert response.status_code == 201
    result = response.get_json()["data"]
    assert result["location"]["latitude"] == 35.1
    assert result["location"]["evidence_url"].startswith("https://")
    assert result["article"]["classification"] == "reported_news"
    assert "event_date" not in result["article"]

    filtered = client.get("/api/geography/events?topic=critical_infrastructure&location=facility&date_from=2026-12-01&date_to=2026-12-31")
    assert filtered.status_code == 200
    assert filtered.get_json()["meta"]["count"] == 1
    assert client.delete(f"/api/geography/events/{article_id}/location").get_json()["data"]["removed"] is True
    assert client.get("/api/geography/events").get_json()["data"] == []


def test_api_rejects_coordinates_without_explicit_source_support_or_valid_bounds():
    client, article_id = geography_client()
    payload = supported_location()
    payload["coordinates_source_supported"] = False
    response = client.post(f"/api/geography/events/{article_id}/location", json=payload)
    assert response.status_code == 400
    assert response.get_json()["error"]["code"] == "unsupported_coordinates"

    payload = supported_location()
    payload["longitude"] = 181
    response = client.post(f"/api/geography/events/{article_id}/location", json=payload)
    assert response.status_code == 400
    assert response.get_json()["error"]["code"] == "invalid_coordinates"
    assert client.get("/api/geography/events").get_json()["data"] == []

    payload = supported_location()
    payload["evidence_type"] = []
    response = client.post(f"/api/geography/events/{article_id}/location", json=payload)
    assert response.status_code == 400
    assert response.get_json()["error"]["code"] == "invalid_evidence_type"


def test_map_filters_use_location_label_not_publisher_country():
    client, article_id = geography_client()
    client.post(f"/api/geography/events/{article_id}/location", json=supported_location())
    publisher_country = client.get("/api/geography/events?location=United%20States")
    assert publisher_country.status_code == 200
    assert publisher_country.get_json()["data"] == []
