from datetime import date, datetime, timezone

from app import create_app
from app.extensions import db
from app.ingestion.catalog import ensure_source
from app.models import Advisory, Vulnerability


class TestConfig:
    TESTING = True
    SECRET_KEY = "test-only"
    SQLALCHEMY_DATABASE_URI = "sqlite://"
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    FRONTEND_ORIGINS = ["http://localhost:5173"]
    LOG_LEVEL = "CRITICAL"


def client_with_records():
    app = create_app(TestConfig)
    with app.app_context():
        db.create_all()
        kev = ensure_source(db.session, "cisa_kev")
        advisory_source = ensure_source(db.session, "cisa_advisories")
        db.session.add_all([
            Vulnerability(cve_id="CVE-2026-1357", source=kev, vendor_project="Example Vendor", product="Desktop Client", vulnerability_name="Memory handling issue", description="Source supplied description", date_added=date(2026, 10, 1), due_date=date(2026, 10, 20), known_ransomware_use="Unknown", source_url=kev.source_url),
            Vulnerability(cve_id="CVE-2026-2468", source=kev, vendor_project="Other Vendor", product="Gateway", vulnerability_name="Request validation issue", description="Another source description", date_added=date(2026, 11, 1), source_url=kev.source_url),
            Advisory(external_id="advisory-example", source=advisory_source, title="CISA Advisory CVE-2026-1357", description="Official advisory description", source_url="https://www.cisa.gov/example", publisher="CISA", published_at=datetime(2026, 10, 5, tzinfo=timezone.utc), identifiers=["CVE-2026-1357"], classification="official_advisory"),
        ])
        db.session.commit()
    return app.test_client()


def test_cve_filters_and_detail_preserve_source_fields_without_invented_severity():
    client = client_with_records()
    response = client.get("/api/vulnerabilities?search=desktop&vendor=example&date_from=2026-10-01&date_to=2026-10-31")
    assert response.status_code == 200
    payload = response.get_json()
    assert payload["pagination"]["total"] == 1
    assert payload["data"][0]["cve_id"] == "CVE-2026-1357"
    assert "severity" not in payload["data"][0]

    detail = client.get("/api/vulnerabilities/cve-2026-1357")
    assert detail.status_code == 200
    assert detail.get_json()["data"]["known_ransomware_use"] == "Unknown"
    assert detail.get_json()["data"]["source"]["publisher"] == "CISA"


def test_advisory_api_returns_original_url_and_publication_date():
    response = client_with_records().get("/api/advisories?date_from=2026-10-01&date_to=2026-10-31")
    assert response.status_code == 200
    advisory = response.get_json()["data"][0]
    assert advisory["source_url"] == "https://www.cisa.gov/example"
    assert advisory["published_at"].startswith("2026-10-05")
    assert advisory["classification"] == "official_advisory"
