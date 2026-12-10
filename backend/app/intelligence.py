from flask import Blueprint, current_app, jsonify, request
from sqlalchemy import or_
from datetime import date

from app.extensions import db
from app.ingestion.catalog import SOURCE_DEFINITIONS, ensure_source
from app.ingestion.manager import refresh_status, start_refresh
from app.models import Advisory, Article, AttackTactic, AttackTechnique, SavedArticle, Source, Vulnerability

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
    result = query.order_by(Article.published_at.desc().nullslast() if query.column_descriptions[0]["entity"] is Article else query.column_descriptions[0]["entity"].id.desc()).paginate(page=page, per_page=per_page, error_out=False)
    return result, None


def source_json(source):
    return {"key": source.source_key, "name": source.name, "publisher": source.publisher, "type": source.source_type, "url": source.source_url, "enabled": source.enabled, "last_attempt_at": iso(source.last_attempt_at), "last_success_at": iso(source.last_success_at), "last_status": source.last_status, "last_error": source.last_error, "source_updated_at": iso(source.source_updated_at)}


def iso(value):
    return value.isoformat() if value else None


def article_json(record):
    return {"id": record.id, "title": record.title, "url": record.url, "publisher": record.publisher, "description": record.description, "published_at": iso(record.published_at), "classification": record.classification, "topics": sorted(tag.topic_key for tag in record.topic_tags), "source_metadata": record.source_metadata, "researcher_notes": record.researcher_notes, "is_saved": record.saved_record is not None, "saved_at": iso(record.saved_record.saved_at) if record.saved_record else None, "source": source_json(record.source)}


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
    body = request.get_json(silent=True) or {}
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
    return jsonify(data=[{"cve_id": v.cve_id, "vendor": v.vendor_project, "product": v.product, "name": v.vulnerability_name, "description": v.description, "date_added": v.date_added.isoformat(), "due_date": v.due_date.isoformat() if v.due_date else None, "known_ransomware_use": v.known_ransomware_use, "source_url": v.source_url, "researcher_notes": v.researcher_notes} for v in page.items], pagination={"page": page.page, "per_page": page.per_page, "total": page.total, "pages": page.pages})


@intelligence_bp.get("/vulnerabilities/<cve_id>")
def vulnerability(cve_id):
    item = db.session.query(Vulnerability).filter_by(cve_id=cve_id.upper()).one_or_none()
    if item is None:
        return jsonify(error={"code": "not_found", "message": "Vulnerability not found."}), 404
    return jsonify(data={"cve_id": item.cve_id, "vendor": item.vendor_project, "product": item.product, "name": item.vulnerability_name, "description": item.description, "date_added": item.date_added.isoformat(), "due_date": item.due_date.isoformat() if item.due_date else None, "known_ransomware_use": item.known_ransomware_use, "source_url": item.source_url, "researcher_notes": item.researcher_notes, "source": source_json(item.source)})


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


@intelligence_bp.get("/mitre/tactics")
def tactics():
    data = db.session.query(AttackTactic).order_by(AttackTactic.external_id).all()
    return jsonify(data=[{"id": t.external_id, "short_name": t.short_name, "name": t.name, "description": t.description, "url": t.source_url} for t in data])


@intelligence_bp.get("/mitre/techniques")
def techniques():
    data = db.session.query(AttackTechnique).order_by(AttackTechnique.external_id).all()
    return jsonify(data=[{"id": t.external_id, "name": t.name, "description": t.description, "is_subtechnique": t.is_subtechnique, "url": t.source_url, "tactics": [x.external_id for x in t.tactics]} for t in data])
