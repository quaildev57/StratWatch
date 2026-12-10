from flask import Blueprint, current_app, jsonify, request
from sqlalchemy import or_
from sqlalchemy.orm import joinedload, selectinload
import math
from datetime import date
from urllib.parse import urlsplit

from app.extensions import db
from app.ingestion.catalog import SOURCE_DEFINITIONS, ensure_source
from app.ingestion.manager import refresh_status, start_refresh
from app.models import Advisory, Article, AttackTactic, AttackTechnique, GeographicLocation, Investigation, InvestigationEvidence, InvestigationNote, SavedArticle, SavedVulnerability, Source, Vulnerability, utc_now

intelligence_bp = Blueprint("intelligence", __name__)


def page_args():
    try:
        page = max(1, int(request.args.get("page", 1)))
        per_page = min(100, max(1, int(request.args.get("per_page", 25))))
    except ValueError:
        return None
    return page, per_page


def paginate(query):
    args = page_args()
    if args is None:
        return None, (jsonify(error={"code": "invalid_pagination", "message": "page and per_page must be integers."}), 400)
    page, per_page = args
    entity = query.column_descriptions[0]["entity"]
    if entity is Article:
        query = query.order_by(Article.published_at.desc().nullslast())
    elif hasattr(entity, "updated_at"):
        query = query.order_by(entity.updated_at.desc())
    else:
        query = query.order_by(entity.id.desc())
    result = query.paginate(page=page, per_page=per_page, error_out=False)
    return result, None


def source_json(source):
    return {"key": source.source_key, "name": source.name, "publisher": source.publisher, "type": source.source_type, "url": source.source_url, "enabled": source.enabled, "last_attempt_at": iso(source.last_attempt_at), "last_success_at": iso(source.last_success_at), "last_status": source.last_status, "last_error": source.last_error, "source_updated_at": iso(source.source_updated_at)}


def iso(value):
    return value.isoformat() if value else None


def article_json(record):
    return {"id": record.id, "title": record.title, "url": record.url, "publisher": record.publisher, "description": record.description, "published_at": iso(record.published_at), "classification": record.classification, "topics": sorted(tag.topic_key for tag in record.topic_tags), "source_metadata": record.source_metadata, "researcher_notes": record.researcher_notes, "is_saved": record.saved_record is not None, "saved_at": iso(record.saved_record.saved_at) if record.saved_record else None, "source": source_json(record.source)}


def geographic_json(location):
    article = location.article
    return {"id": location.id, "location": {"label": location.location_label, "latitude": location.latitude, "longitude": location.longitude, "evidence_type": location.evidence_type, "evidence_url": location.evidence_url, "evidence_note": location.evidence_note, "coordinates_source_supported": location.coordinates_source_supported}, "article": {"id": article.id, "title": article.title, "url": article.url, "publisher": article.publisher, "published_at": iso(article.published_at), "classification": article.classification, "topics": sorted(tag.topic_key for tag in article.topic_tags), "source": source_json(article.source)}}


VERIFICATION_STATUSES = {"unreviewed", "partially_corroborated", "corroborated", "disputed"}
INVESTIGATION_STATES = {"open", "monitoring", "closed"}
CONFIDENCE_LEVELS = {"unassessed", "low", "moderate", "high"}
NOTE_TYPES = {"observed_information", "source_reported_claim", "researcher_interpretation", "outstanding_question", "contradictory_report", "confidence_assessment", "researcher_note"}
EVIDENCE_ROLES = {"supporting", "contradictory", "context", "related"}


def evidence_json(item):
    if item.article:
        record = item.article
        return {"id": item.id, "type": "article", "record_id": record.id, "title": record.title, "url": record.url, "publisher": record.publisher, "date": iso(record.published_at), "classification": record.classification, "topics": sorted(tag.topic_key for tag in record.topic_tags), "link_role": item.link_role, "added_at": iso(item.added_at)}
    if item.advisory:
        record = item.advisory
        return {"id": item.id, "type": "advisory", "record_id": record.id, "title": record.title, "url": record.source_url, "publisher": record.publisher, "date": iso(record.published_at), "classification": record.classification, "identifiers": record.identifiers, "link_role": item.link_role, "added_at": iso(item.added_at)}
    record = item.vulnerability
    return {"id": item.id, "type": "vulnerability", "record_id": record.cve_id, "title": record.vulnerability_name or record.cve_id, "url": record.source_url, "publisher": record.source.publisher, "date": record.date_added.isoformat(), "classification": "known_exploited_vulnerability_catalogue", "vendor": record.vendor_project, "product": record.product, "link_role": item.link_role, "added_at": iso(item.added_at)}


def investigation_summary(item):
    return {"id": item.id, "title": item.title, "summary": item.summary, "status": item.status, "verification_status": item.verification_status, "confidence_level": item.confidence_level, "evidence_count": len(item.evidence_items), "note_count": len(item.notes), "created_at": iso(item.created_at), "updated_at": iso(item.updated_at)}


def investigation_json(item):
    return {**investigation_summary(item), "evidence": [evidence_json(entry) for entry in item.evidence_items], "notes": [{"id": note.id, "type": note.note_type, "content": note.content, "created_at": iso(note.created_at)} for note in item.notes]}


@intelligence_bp.get("/sources")
def sources():
    for key in SOURCE_DEFINITIONS:
        ensure_source(db.session, key)
    db.session.commit()
    return jsonify(data=[source_json(item) for item in db.session.query(Source).order_by(Source.name).all()])


@intelligence_bp.get("/ingestion/status")
def ingestion_status():
    for key in SOURCE_DEFINITIONS:
        ensure_source(db.session, key)
    db.session.commit()
    logs = refresh_status(db.session)
    return jsonify(data={"sources": [source_json(item) for item in db.session.query(Source).order_by(Source.name).all()], "runs": [{"run_id": item.run_id, "source": item.source.source_key, "status": item.status, "started_at": iso(item.started_at), "finished_at": iso(item.finished_at), "records_seen": item.records_seen, "records_created": item.records_created, "records_updated": item.records_updated, "error": item.error_summary} for item in logs]})


@intelligence_bp.post("/ingestion/refresh")
def refresh():
    body = request.get_json(silent=True)
    if body is None:
        body = {}
    if not isinstance(body, dict):
        return jsonify(error={"code": "invalid_refresh", "message": "A JSON object is required for a source refresh request."}), 400
    keys = body.get("sources")
    if keys is not None and (not isinstance(keys, list) or not all(isinstance(key, str) for key in keys)):
        return jsonify(error={"code": "invalid_sources", "message": "sources must be an array of source keys."}), 400
    if keys == []:
        return jsonify(error={"code": "invalid_sources", "message": "Select at least one source to refresh."}), 400
    try:
        run_id = start_refresh(current_app._get_current_object(), keys)
    except ValueError as error:
        return jsonify(error={"code": "invalid_sources", "message": str(error)}), 400
    if run_id is None:
        return jsonify(error={"code": "refresh_in_progress", "message": "A source refresh is already running."}), 409
    return jsonify(data={"run_id": run_id, "status": "accepted"}), 202


@intelligence_bp.get("/vulnerabilities")
def vulnerabilities():
    query = db.session.query(Vulnerability)
    search = request.args.get("search", "").strip()
    if search:
        query = query.filter(or_(Vulnerability.cve_id.ilike(f"%{search}%"), Vulnerability.vendor_project.ilike(f"%{search}%"), Vulnerability.product.ilike(f"%{search}%"), Vulnerability.vulnerability_name.ilike(f"%{search}%")))
    if request.args.get("vendor"):
        query = query.filter(Vulnerability.vendor_project.ilike(f"%{request.args['vendor'].strip()}%"))
    if request.args.get("product"):
        query = query.filter(Vulnerability.product.ilike(f"%{request.args['product'].strip()}%"))
    saved_only = request.args.get("saved", "").lower()
    if saved_only not in ("", "true", "false"):
        return jsonify(error={"code": "invalid_saved_filter", "message": "saved must be true or false."}), 400
    if saved_only:
        query = query.outerjoin(SavedVulnerability, SavedVulnerability.vulnerability_id == Vulnerability.id)
        query = query.filter(SavedVulnerability.id.isnot(None) if saved_only == "true" else SavedVulnerability.id.is_(None))
    for key, column in (("date_from", Vulnerability.date_added), ("date_to", Vulnerability.date_added)):
        value = request.args.get(key)
        if value:
            try:
                parsed = date.fromisoformat(value)
            except ValueError:
                return jsonify(error={"code": "invalid_date", "message": f"{key} must use YYYY-MM-DD."}), 400
            query = query.filter(column >= parsed if key == "date_from" else column <= parsed)
    page, error = paginate(query)
    if error:
        return error
    return jsonify(data=[{"cve_id": v.cve_id, "vendor": v.vendor_project, "product": v.product, "name": v.vulnerability_name, "description": v.description, "date_added": v.date_added.isoformat(), "due_date": v.due_date.isoformat() if v.due_date else None, "known_ransomware_use": v.known_ransomware_use, "source_url": v.source_url, "researcher_notes": v.researcher_notes, "is_saved": v.saved_record is not None} for v in page.items], pagination={"page": page.page, "per_page": page.per_page, "total": page.total, "pages": page.pages})


@intelligence_bp.get("/vulnerabilities/<cve_id>")
def vulnerability(cve_id):
    item = db.session.query(Vulnerability).filter_by(cve_id=cve_id.upper()).one_or_none()
    if item is None:
        return jsonify(error={"code": "not_found", "message": "Vulnerability not found."}), 404
    return jsonify(data={"cve_id": item.cve_id, "vendor": item.vendor_project, "product": item.product, "name": item.vulnerability_name, "description": item.description, "date_added": item.date_added.isoformat(), "due_date": item.due_date.isoformat() if item.due_date else None, "known_ransomware_use": item.known_ransomware_use, "source_url": item.source_url, "researcher_notes": item.researcher_notes, "is_saved": item.saved_record is not None, "source": source_json(item.source)})


@intelligence_bp.put("/vulnerabilities/<cve_id>/saved")
def set_vulnerability_saved(cve_id):
    item = db.session.query(Vulnerability).filter_by(cve_id=cve_id.upper()).one_or_none()
    if item is None:
        return jsonify(error={"code": "not_found", "message": "Vulnerability not found."}), 404
    body = request.get_json(silent=True)
    if not isinstance(body, dict) or not isinstance(body.get("saved"), bool):
        return jsonify(error={"code": "invalid_saved_state", "message": "saved must be a boolean."}), 400
    saved = db.session.query(SavedVulnerability).filter_by(vulnerability_id=item.id).one_or_none()
    if body["saved"] and saved is None:
        saved = SavedVulnerability(vulnerability=item)
        db.session.add(saved)
    elif not body["saved"] and saved is not None:
        db.session.delete(saved)
    db.session.commit()
    return jsonify(data={"cve_id": item.cve_id, "is_saved": body["saved"], "saved_at": iso(saved.saved_at) if body["saved"] and saved else None})


@intelligence_bp.get("/advisories")
def advisories():
    query = db.session.query(Advisory)
    search = request.args.get("search", "").strip()
    if search:
        query = query.filter(or_(Advisory.title.ilike(f"%{search}%"), Advisory.description.ilike(f"%{search}%")))
    query, error = apply_datetime_filters(query, Advisory.published_at)
    if error:
        return error
    page, error = paginate(query)
    if error:
        return error
    return jsonify(data=[{"id": x.id, "title": x.title, "description": x.description, "source_url": x.source_url, "publisher": x.publisher, "published_at": iso(x.published_at), "identifiers": x.identifiers, "classification": x.classification, "researcher_notes": x.researcher_notes} for x in page.items], pagination={"page": page.page, "per_page": page.per_page, "total": page.total, "pages": page.pages})


@intelligence_bp.get("/articles")
def articles():
    query = db.session.query(Article)
    search = request.args.get("search", "").strip()
    if search:
        query = query.filter(or_(Article.title.ilike(f"%{search}%"), Article.publisher.ilike(f"%{search}%")))
    if request.args.get("topic"):
        query = query.filter(Article.topic_tags.any(topic_key=request.args["topic"].strip()))
    if request.args.get("publisher"):
        query = query.filter(Article.publisher.ilike(f"%{request.args['publisher'].strip()}%"))
    if request.args.get("publisher_country"):
        country_query = request.args["publisher_country"].strip()
        query = query.filter(Article.source_metadata["sourceCountry"].as_string().ilike(f"%{country_query}%"))
    saved_only = request.args.get("saved", "").lower()
    if saved_only not in ("", "true", "false"):
        return jsonify(error={"code": "invalid_saved_filter", "message": "saved must be true or false."}), 400
    if saved_only:
        query = query.outerjoin(SavedArticle, SavedArticle.article_id == Article.id)
        query = query.filter(SavedArticle.id.isnot(None) if saved_only == "true" else SavedArticle.id.is_(None))
    query, error = apply_datetime_filters(query, Article.published_at)
    if error:
        return error
    page, error = paginate(query)
    if error:
        return error
    return jsonify(data=[article_json(item) for item in page.items], pagination={"page": page.page, "per_page": page.per_page, "total": page.total, "pages": page.pages})


@intelligence_bp.put("/articles/<int:record_id>/saved")
def set_article_saved(record_id):
    item = db.session.get(Article, record_id)
    if item is None:
        return jsonify(error={"code": "not_found", "message": "Article not found."}), 404
    body = request.get_json(silent=True)
    if not isinstance(body, dict) or not isinstance(body.get("saved"), bool):
        return jsonify(error={"code": "invalid_saved_state", "message": "saved must be a boolean."}), 400
    saved = db.session.query(SavedArticle).filter_by(article_id=item.id).one_or_none()
    if body["saved"] and saved is None:
        saved = SavedArticle(article=item)
        db.session.add(saved)
    elif not body["saved"] and saved is not None:
        db.session.delete(saved)
    db.session.commit()
    return jsonify(data={"article_id": item.id, "is_saved": body["saved"], "saved_at": iso(saved.saved_at) if body["saved"] and saved else None})


def apply_datetime_filters(query, column):
    for key, operator in (("date_from", "ge"), ("date_to", "le")):
        value = request.args.get(key)
        if not value:
            continue
        try:
            parsed = date.fromisoformat(value)
        except ValueError:
            return query, (jsonify(error={"code": "invalid_date", "message": f"{key} must use YYYY-MM-DD."}), 400)
        query = query.filter(column >= parsed if operator == "ge" else column <= parsed)
    return query, None


@intelligence_bp.get("/articles/<int:record_id>")
def article(record_id):
    item = db.session.get(Article, record_id)
    if item is None:
        return jsonify(error={"code": "not_found", "message": "Article not found."}), 404
    return jsonify(data=article_json(item))


@intelligence_bp.get("/investigations")
def investigations():
    query = db.session.query(Investigation)
    search = request.args.get("search", "").strip()
    if search:
        query = query.filter(or_(Investigation.title.ilike(f"%{search}%"), Investigation.summary.ilike(f"%{search}%")))
    if request.args.get("status"):
        query = query.filter_by(status=request.args["status"])
    if request.args.get("verification_status"):
        query = query.filter_by(verification_status=request.args["verification_status"])
    page, error = paginate(query)
    if error:
        return error
    return jsonify(data=[investigation_summary(item) for item in page.items], pagination={"page": page.page, "per_page": page.per_page, "total": page.total, "pages": page.pages})


@intelligence_bp.post("/investigations")
def create_investigation():
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        return jsonify(error={"code": "invalid_investigation", "message": "A JSON investigation object is required."}), 400
    title = body.get("title")
    summary = body.get("summary", "")
    if not isinstance(title, str) or not 3 <= len(title.strip()) <= 240:
        return jsonify(error={"code": "invalid_title", "message": "title must contain 3 to 240 characters."}), 400
    if summary is not None and (not isinstance(summary, str) or len(summary) > 10000):
        return jsonify(error={"code": "invalid_summary", "message": "summary must be text no longer than 10000 characters."}), 400
    status = body.get("status", "open")
    verification = body.get("verification_status", "unreviewed")
    confidence = body.get("confidence_level", "unassessed")
    if not isinstance(status, str) or status not in INVESTIGATION_STATES or not isinstance(verification, str) or verification not in VERIFICATION_STATUSES or not isinstance(confidence, str) or confidence not in CONFIDENCE_LEVELS:
        return jsonify(error={"code": "invalid_assessment", "message": "status, verification_status, or confidence_level is invalid."}), 400
    item = Investigation(title=title.strip(), summary=(summary or "").strip() or None, status=status, verification_status=verification, confidence_level=confidence)
    db.session.add(item)
    db.session.flush()
    db.session.add(InvestigationNote(investigation=item, note_type="workflow_change", content="Investigation created in the research workspace."))
    db.session.commit()
    return jsonify(data=investigation_json(item)), 201


@intelligence_bp.get("/investigations/<int:investigation_id>")
def get_investigation(investigation_id):
    item = db.session.get(Investigation, investigation_id)
    if item is None:
        return jsonify(error={"code": "not_found", "message": "Investigation not found."}), 404
    return jsonify(data=investigation_json(item))


@intelligence_bp.put("/investigations/<int:investigation_id>")
def update_investigation(investigation_id):
    item = db.session.get(Investigation, investigation_id)
    if item is None:
        return jsonify(error={"code": "not_found", "message": "Investigation not found."}), 404
    body = request.get_json(silent=True)
    if not isinstance(body, dict) or not body:
        return jsonify(error={"code": "invalid_investigation", "message": "A non-empty JSON object is required."}), 400
    if "title" in body:
        value = body["title"]
        if not isinstance(value, str) or not 3 <= len(value.strip()) <= 240:
            return jsonify(error={"code": "invalid_title", "message": "title must contain 3 to 240 characters."}), 400
        item.title = value.strip()
    if "summary" in body:
        value = body["summary"]
        if value is not None and (not isinstance(value, str) or len(value) > 10000):
            return jsonify(error={"code": "invalid_summary", "message": "summary must be text no longer than 10000 characters."}), 400
        item.summary = (value or "").strip() or None
    changed = []
    for key, allowed, note_type, label in (
        ("status", INVESTIGATION_STATES, "workflow_change", "status"),
        ("verification_status", VERIFICATION_STATUSES, "verification_change", "verification status"),
        ("confidence_level", CONFIDENCE_LEVELS, "confidence_change", "confidence level"),
    ):
        if key not in body:
            continue
        value = body[key]
        if not isinstance(value, str) or value not in allowed:
            return jsonify(error={"code": "invalid_assessment", "message": f"{key} is not an allowed researcher assessment."}), 400
        previous = getattr(item, key)
        if previous != value:
            setattr(item, key, value)
            changed.append(InvestigationNote(investigation=item, note_type=note_type, content=f"Researcher changed {label} from {previous} to {value}."))
    db.session.add_all(changed)
    db.session.commit()
    return jsonify(data=investigation_json(item))


@intelligence_bp.post("/investigations/<int:investigation_id>/notes")
def add_investigation_note(investigation_id):
    item = db.session.get(Investigation, investigation_id)
    if item is None:
        return jsonify(error={"code": "not_found", "message": "Investigation not found."}), 404
    body = request.get_json(silent=True)
    if not isinstance(body, dict) or not isinstance(body.get("type"), str) or body["type"] not in NOTE_TYPES:
        return jsonify(error={"code": "invalid_note_type", "message": "type must be an allowed researcher note category."}), 400
    content = body.get("content")
    if not isinstance(content, str) or not 1 <= len(content.strip()) <= 10000:
        return jsonify(error={"code": "invalid_note", "message": "content must contain 1 to 10000 characters."}), 400
    note = InvestigationNote(investigation=item, note_type=body["type"], content=content.strip())
    db.session.add(note)
    item.updated_at = utc_now()
    db.session.commit()
    return jsonify(data={"id": note.id, "type": note.note_type, "content": note.content, "created_at": iso(note.created_at)}), 201


@intelligence_bp.post("/investigations/<int:investigation_id>/sources")
def add_investigation_source(investigation_id):
    item = db.session.get(Investigation, investigation_id)
    if item is None:
        return jsonify(error={"code": "not_found", "message": "Investigation not found."}), 404
    body = request.get_json(silent=True)
    if not isinstance(body, dict) or not isinstance(body.get("type"), str) or body["type"] not in {"article", "advisory", "vulnerability"}:
        return jsonify(error={"code": "invalid_source_type", "message": "type must be article, advisory, or vulnerability."}), 400
    role = body.get("link_role", "related")
    if not isinstance(role, str) or role not in EVIDENCE_ROLES:
        return jsonify(error={"code": "invalid_evidence_role", "message": "link_role must be supporting, contradictory, context, or related."}), 400
    record_type = body["type"]
    record_id = body.get("id")
    if record_type == "article":
        record = db.session.get(Article, record_id) if isinstance(record_id, int) and not isinstance(record_id, bool) else None
        fk = {"article_id": record.id} if record else None
    elif record_type == "advisory":
        record = db.session.get(Advisory, record_id) if isinstance(record_id, int) and not isinstance(record_id, bool) else None
        fk = {"advisory_id": record.id} if record else None
    else:
        record = db.session.query(Vulnerability).filter_by(cve_id=str(record_id).upper()).one_or_none() if isinstance(record_id, str) else None
        fk = {"vulnerability_id": record.id} if record else None
    if not record:
        return jsonify(error={"code": "source_not_found", "message": "The selected source record was not found."}), 404
    existing_query = db.session.query(InvestigationEvidence).filter_by(investigation_id=item.id, **fk)
    existing = existing_query.one_or_none()
    if existing:
        existing.link_role = role
        item.updated_at = utc_now()
        db.session.commit()
        return jsonify(data=evidence_json(existing)), 200
    evidence = InvestigationEvidence(investigation=item, link_role=role, **fk)
    db.session.add(evidence)
    item.updated_at = utc_now()
    db.session.commit()
    return jsonify(data=evidence_json(evidence)), 201


@intelligence_bp.delete("/investigations/<int:investigation_id>/sources/<int:evidence_id>")
def remove_investigation_source(investigation_id, evidence_id):
    evidence = db.session.query(InvestigationEvidence).filter_by(id=evidence_id, investigation_id=investigation_id).one_or_none()
    if evidence is None:
        return jsonify(error={"code": "not_found", "message": "Linked source was not found."}), 404
    investigation = evidence.investigation
    db.session.delete(evidence)
    investigation.updated_at = utc_now()
    db.session.commit()
    return jsonify(data={"id": evidence_id, "removed": True})


@intelligence_bp.get("/geography/events")
def geography_events():
    query = db.session.query(GeographicLocation).join(Article).options(
        joinedload(GeographicLocation.article).joinedload(Article.source),
        joinedload(GeographicLocation.article).selectinload(Article.topic_tags),
    )
    if request.args.get("topic"):
        query = query.filter(Article.topic_tags.any(topic_key=request.args["topic"].strip()))
    if request.args.get("location"):
        query = query.filter(GeographicLocation.location_label.ilike(f"%{request.args['location'].strip()}%"))
    if request.args.get("search"):
        term = f"%{request.args['search'].strip()}%"
        query = query.filter(or_(Article.title.ilike(term), Article.publisher.ilike(term), GeographicLocation.location_label.ilike(term)))
    query, error = apply_datetime_filters(query, Article.published_at)
    if error:
        return error
    try:
        limit = min(5000, max(1, int(request.args.get("limit", 1000))))
    except ValueError:
        return jsonify(error={"code": "invalid_limit", "message": "limit must be an integer."}), 400
    locations = query.order_by(Article.published_at.desc().nullslast()).limit(limit).all()
    return jsonify(data=[geographic_json(item) for item in locations], meta={"count": len(locations), "limit": limit, "date_basis": "article publication date", "location_basis": "explicitly researcher-entered coordinates with cited source evidence"})


@intelligence_bp.post("/geography/events/<int:article_id>/location")
def set_geographic_location(article_id):
    article = db.session.get(Article, article_id)
    if article is None:
        return jsonify(error={"code": "not_found", "message": "Article not found."}), 404
    if article.source.source_key != "gdelt":
        return jsonify(error={"code": "unsupported_record", "message": "Locations can currently be documented for GDELT article records."}), 400
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        return jsonify(error={"code": "invalid_location", "message": "A JSON location object is required."}), 400
    label = body.get("location_label")
    evidence_type = body.get("evidence_type")
    evidence_url = body.get("evidence_url")
    evidence_note = body.get("evidence_note")
    if not isinstance(label, str) or not 2 <= len(label.strip()) <= 180:
        return jsonify(error={"code": "invalid_location", "message": "location_label must contain 2 to 180 characters."}), 400
    if not isinstance(evidence_type, str) or evidence_type not in {"source_reported", "official_statement"}:
        return jsonify(error={"code": "invalid_evidence_type", "message": "evidence_type must be source_reported or official_statement."}), 400
    parsed_url = urlsplit(evidence_url.strip()) if isinstance(evidence_url, str) else None
    if not parsed_url or parsed_url.scheme not in {"http", "https"} or not parsed_url.hostname or parsed_url.username or parsed_url.password:
        return jsonify(error={"code": "invalid_evidence_url", "message": "evidence_url must be an absolute public HTTP or HTTPS URL."}), 400
    if not isinstance(evidence_note, str) or not 20 <= len(evidence_note.strip()) <= 2000:
        return jsonify(error={"code": "invalid_evidence_note", "message": "evidence_note must contain 20 to 2000 characters describing the source support."}), 400
    try:
        latitude = float(body.get("latitude"))
        longitude = float(body.get("longitude"))
    except (TypeError, ValueError):
        return jsonify(error={"code": "invalid_coordinates", "message": "latitude and longitude must be numbers."}), 400
    if not math.isfinite(latitude) or not -90 <= latitude <= 90 or not math.isfinite(longitude) or not -180 <= longitude <= 180:
        return jsonify(error={"code": "invalid_coordinates", "message": "Coordinates must be finite and within latitude/longitude bounds."}), 400
    if body.get("coordinates_source_supported") is not True:
        return jsonify(error={"code": "unsupported_coordinates", "message": "Confirm that the cited source explicitly supports this coordinate pair."}), 400
    location = article.geographic_location
    if location is None:
        location = GeographicLocation(article=article)
        db.session.add(location)
    location.location_label = label.strip()
    location.latitude = latitude
    location.longitude = longitude
    location.evidence_type = evidence_type
    location.evidence_url = evidence_url.strip()
    location.evidence_note = evidence_note.strip()
    location.coordinates_source_supported = True
    db.session.commit()
    return jsonify(data=geographic_json(location)), 201


@intelligence_bp.delete("/geography/events/<int:article_id>/location")
def delete_geographic_location(article_id):
    location = db.session.query(GeographicLocation).filter_by(article_id=article_id).one_or_none()
    if location is None:
        return jsonify(error={"code": "not_found", "message": "Location annotation not found."}), 404
    db.session.delete(location)
    db.session.commit()
    return jsonify(data={"article_id": article_id, "removed": True})


@intelligence_bp.get("/mitre/tactics")
def tactics():
    data = db.session.query(AttackTactic).order_by(AttackTactic.external_id).all()
    return jsonify(data=[{"id": t.external_id, "short_name": t.short_name, "name": t.name, "description": t.description, "url": t.source_url} for t in data])


@intelligence_bp.get("/mitre/techniques")
def techniques():
    data = db.session.query(AttackTechnique).order_by(AttackTechnique.external_id).all()
    return jsonify(data=[{"id": t.external_id, "name": t.name, "description": t.description, "is_subtechnique": t.is_subtechnique, "url": t.source_url, "tactics": [x.external_id for x in t.tactics]} for t in data])
