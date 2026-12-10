from datetime import date, datetime, timezone

from app import create_app
from app.extensions import db
from app.ingestion.catalog import ensure_source
from app.models import Advisory, Article, ArticleTopic, Vulnerability


class TestConfig:
    TESTING = True
    SECRET_KEY = "test-only"
    SQLALCHEMY_DATABASE_URI = "sqlite://"
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    FRONTEND_ORIGINS = ["http://localhost:5173"]
    LOG_LEVEL = "CRITICAL"


def workspace_client():
    app = create_app(TestConfig)
    with app.app_context():
        db.create_all()
        gdelt = ensure_source(db.session, "gdelt")
        cisa_kev = ensure_source(db.session, "cisa_kev")
        cisa_advisories = ensure_source(db.session, "cisa_advisories")
        article = Article(external_id="d" * 64, source=gdelt, title="Reported infrastructure development", url="https://publisher.example/report", publisher="Example Publisher", published_at=datetime(2026, 12, 1, tzinfo=timezone.utc), classification="reported_news", source_metadata={"language": "English"})
        article.topic_tags.append(ArticleTopic(topic_key="critical_infrastructure"))
        vulnerability = Vulnerability(cve_id="CVE-2026-5512", source=cisa_kev, vendor_project="Example", product="Router", vulnerability_name="Router issue", description="CISA supplied text", date_added=date(2026, 11, 20), source_url=cisa_kev.source_url)
        advisory = Advisory(external_id="cisa-advisory-1", source=cisa_advisories, title="Official advisory", description="Official source statement", source_url="https://www.cisa.gov/advisory", publisher="CISA", published_at=datetime(2026, 11, 30, tzinfo=timezone.utc), identifiers=[], classification="official_advisory")
        db.session.add_all([article, vulnerability, advisory])
        db.session.commit()
        ids = {"article": article.id, "vulnerability": vulnerability.cve_id, "advisory": advisory.id}
    return app.test_client(), ids


def test_investigation_creation_researcher_status_notes_and_source_trail():
    client, ids = workspace_client()
    created = client.post("/api/investigations", json={"title": "Infrastructure reporting review", "summary": "Assess the publicly reported claims."})
    assert created.status_code == 201
    investigation = created.get_json()["data"]
    investigation_id = investigation["id"]
    assert investigation["verification_status"] == "unreviewed"
    assert investigation["confidence_level"] == "unassessed"
    assert investigation["notes"][0]["type"] == "workflow_change"

    attached_article = client.post(f"/api/investigations/{investigation_id}/sources", json={"type": "article", "id": ids["article"], "link_role": "supporting"})
    assert attached_article.status_code == 201
    assert attached_article.get_json()["data"]["url"] == "https://publisher.example/report"
    duplicate = client.post(f"/api/investigations/{investigation_id}/sources", json={"type": "article", "id": ids["article"], "link_role": "contradictory"})
    assert duplicate.status_code == 200
    assert duplicate.get_json()["data"]["link_role"] == "contradictory"

    assert client.post(f"/api/investigations/{investigation_id}/sources", json={"type": "advisory", "id": ids["advisory"], "link_role": "context"}).status_code == 201
    assert client.post(f"/api/investigations/{investigation_id}/sources", json={"type": "vulnerability", "id": ids["vulnerability"], "link_role": "related"}).status_code == 201
    note = client.post(f"/api/investigations/{investigation_id}/notes", json={"type": "contradictory_report", "content": "A second source gives a different date for this development."})
    assert note.status_code == 201

    updated = client.put(f"/api/investigations/{investigation_id}", json={"verification_status": "partially_corroborated", "confidence_level": "moderate", "status": "monitoring"})
    payload = updated.get_json()["data"]
    assert payload["verification_status"] == "partially_corroborated"
    assert payload["confidence_level"] == "moderate"
    assert payload["status"] == "monitoring"
    assert payload["evidence_count"] == 3
    assert any(entry["type"] == "contradictory_report" for entry in payload["notes"])
    assert sum(entry["type"] == "verification_change" for entry in payload["notes"]) == 1

    link_id = attached_article.get_json()["data"]["id"]
    removed = client.delete(f"/api/investigations/{investigation_id}/sources/{link_id}")
    assert removed.status_code == 200
    assert client.get(f"/api/investigations/{investigation_id}").get_json()["data"]["evidence_count"] == 2
    assert client.get(f"/api/articles/{ids['article']}").status_code == 200

    listing = client.get("/api/investigations?verification_status=partially_corroborated").get_json()
    assert listing["pagination"]["total"] == 1
    assert listing["data"][0]["id"] == investigation_id


def test_research_labels_and_source_types_are_validated_and_researcher_controlled():
    client, _ = workspace_client()
    invalid = client.post("/api/investigations", json={"title": "x", "verification_status": "automatically_verified"})
    assert invalid.status_code == 400
    created = client.post("/api/investigations", json={"title": "Evidence review"})
    investigation_id = created.get_json()["data"]["id"]
    invalid_update = client.put(f"/api/investigations/{investigation_id}", json={"verification_status": "automatically_verified"})
    assert invalid_update.status_code == 400
    invalid_note = client.post(f"/api/investigations/{investigation_id}/notes", json={"type": "made_up_type", "content": "Claim"})
    assert invalid_note.status_code == 400
    invalid_source = client.post(f"/api/investigations/{investigation_id}/sources", json={"type": "article", "id": True})
    assert invalid_source.status_code == 404
    assert client.get(f"/api/investigations/{investigation_id}").status_code == 200


def test_saved_vulnerability_can_be_persistently_toggled_and_filtered():
    client, ids = workspace_client()
    assert client.get("/api/vulnerabilities?saved=true").get_json()["pagination"]["total"] == 0
    saved = client.put(f"/api/vulnerabilities/{ids['vulnerability']}/saved", json={"saved": True})
    assert saved.status_code == 200
    assert saved.get_json()["data"]["is_saved"] is True
    assert client.get("/api/vulnerabilities?saved=true").get_json()["data"][0]["cve_id"] == ids["vulnerability"]
    assert client.put(f"/api/vulnerabilities/{ids['vulnerability']}/saved", json={"saved": False}).get_json()["data"]["is_saved"] is False


def test_report_generation_editing_and_pdf_export_are_evidence_backed():
    from app.models import Investigation, InvestigationEvidence, InvestigationNote
    client, ids = workspace_client()
    with client.application.app_context():
        investigation = Investigation(title="Infrastructure evidence review", summary="Researcher supplied background.", verification_status="partially_corroborated", confidence_level="moderate")
        db.session.add(investigation)
        db.session.flush()
        db.session.add(InvestigationEvidence(investigation=investigation, article_id=ids["article"], link_role="supporting"))
        db.session.add(InvestigationNote(investigation=investigation, note_type="researcher_interpretation", content="Researcher assessment text."))
        db.session.commit()
        investigation_id = investigation.id

    generated = client.post("/api/reports", json={"investigation_id": investigation_id})
    assert generated.status_code == 201
    report = generated.get_json()["data"]
    assert report["sections"]["background"] == "Researcher supplied background."
    assert "Researcher assessment text." in report["sections"]["analytical_assessment"]
    assert report["sections"]["executive_summary"] == ""
    assert report["bibliography"][0]["url"] == "https://publisher.example/report"
    report_id = report["id"]

    edited = client.put(f"/api/reports/{report_id}", json={"sections": {"executive_summary": "Researcher authored summary."}})
    assert edited.status_code == 200
    assert edited.get_json()["data"]["sections"]["executive_summary"] == "Researcher authored summary."
    assert edited.get_json()["data"]["bibliography"] == report["bibliography"]
    exported = client.get(f"/api/reports/{report_id}/export")
    assert exported.status_code == 200
    assert exported.mimetype == "application/pdf"
    assert exported.data.startswith(b"%PDF-")


def test_report_requires_linked_evidence_and_missing_report_is_404():
    from app.models import Investigation
    client, _ = workspace_client()
    with client.application.app_context():
        investigation = Investigation(title="No evidence yet")
        db.session.add(investigation)
        db.session.commit()
        investigation_id = investigation.id
    assert client.post("/api/reports", json={"investigation_id": investigation_id}).status_code == 400
    assert client.get("/api/reports/99999").status_code == 404
