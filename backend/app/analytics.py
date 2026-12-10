from datetime import datetime, time, timedelta, timezone

from flask import Blueprint, jsonify, request
from sqlalchemy import func

from app.extensions import db
from app.ingestion.catalog import SOURCE_DEFINITIONS
from app.models import Advisory, Article, ArticleTopic, AttackTechnique, IngestionLog, Source, Vulnerability

analytics_bp = Blueprint("analytics", __name__)
PERIODS = {"30": 30, "90": 90, "365": 365}


def grouped_rows(query):
    return [{"label": label or "Not supplied", "count": count} for label, count in query.all()]


@analytics_bp.get("/analytics/summary")
def analytics_summary():
    period = request.args.get("period", "90")
    if period not in PERIODS:
        return jsonify(error={"code": "invalid_period", "message": "period must be 30, 90, or 365 days."}), 400
    today = datetime.now(timezone.utc).date()
    start = today - timedelta(days=PERIODS[period] - 1)
    period_end = datetime.combine(today + timedelta(days=1), time.min, tzinfo=timezone.utc)
    article_count = Article.query.filter(Article.published_at.is_not(None), Article.published_at >= start, Article.published_at < period_end).count()
    advisory_count = Advisory.query.filter(Advisory.published_at.is_not(None), Advisory.published_at >= start, Advisory.published_at < period_end).count()
    vulnerability_count = Vulnerability.query.filter(Vulnerability.date_added >= start, Vulnerability.date_added <= today).count()

    vulnerability_trend = db.session.query(func.strftime("%Y-%m", Vulnerability.date_added), func.count(Vulnerability.id)).filter(Vulnerability.date_added >= start, Vulnerability.date_added <= today).group_by(func.strftime("%Y-%m", Vulnerability.date_added)).order_by(func.strftime("%Y-%m", Vulnerability.date_added)).all()
    advisory_trend = db.session.query(func.strftime("%Y-%m", Advisory.published_at), func.count(Advisory.id)).filter(Advisory.published_at.is_not(None), Advisory.published_at >= start, Advisory.published_at < period_end).group_by(func.strftime("%Y-%m", Advisory.published_at)).order_by(func.strftime("%Y-%m", Advisory.published_at)).all()
    topic_distribution = grouped_rows(db.session.query(ArticleTopic.topic_key, func.count(func.distinct(ArticleTopic.article_id))).join(Article).filter(Article.published_at.is_not(None), Article.published_at >= start, Article.published_at < period_end).group_by(ArticleTopic.topic_key).order_by(func.count(func.distinct(ArticleTopic.article_id)).desc()))
    country_expression = func.json_extract(Article.source_metadata, "$.sourceCountry")
    publisher_countries = grouped_rows(db.session.query(country_expression, func.count(Article.id)).filter(Article.published_at.is_not(None), Article.published_at >= start, Article.published_at < period_end, country_expression.is_not(None), country_expression != "").group_by(country_expression).order_by(func.count(Article.id).desc()).limit(12))
    classification_distribution = grouped_rows(db.session.query(Article.classification, func.count(Article.id)).filter(Article.published_at.is_not(None), Article.published_at >= start, Article.published_at < period_end).group_by(Article.classification).order_by(func.count(Article.id).desc()))

    source_rows = []
    registered_sources = {source.source_key: source for source in Source.query.all()}
    for source_key, definition in SOURCE_DEFINITIONS.items():
        source = registered_sources.get(source_key)
        source_id = source.id if source else None
        source_rows.append({"key": source_key, "name": definition["name"], "publisher": definition["publisher"], "last_status": source.last_status if source else "never", "last_attempt_at": source.last_attempt_at.isoformat() if source and source.last_attempt_at else None, "last_success_at": source.last_success_at.isoformat() if source and source.last_success_at else None, "counts": {"articles": Article.query.filter_by(source_id=source_id).count() if source_id else 0, "advisories": Advisory.query.filter_by(source_id=source_id).count() if source_id else 0, "vulnerabilities": Vulnerability.query.filter_by(source_id=source_id).count() if source_id else 0, "attack_techniques": AttackTechnique.query.count() if source_key == "mitre_attack" else 0}})
    log_rows = IngestionLog.query.order_by(IngestionLog.started_at.desc()).limit(100).all()
    health = {"success": sum(log.status == "success" for log in log_rows), "partial": sum(log.status == "partial" for log in log_rows), "failed": sum(log.status == "failed" for log in log_rows), "running": sum(log.status == "running" for log in log_rows)}
    recent_logs = [{"source": log.source.name, "status": log.status, "started_at": log.started_at.isoformat(), "finished_at": log.finished_at.isoformat() if log.finished_at else None, "records_seen": log.records_seen, "records_created": log.records_created, "records_updated": log.records_updated, "error_summary": log.error_summary} for log in log_rows[:12]]

    return jsonify(data={
        "period": {"days": PERIODS[period], "from": start.isoformat(), "to": today.isoformat()},
        "record_counts": {"articles": article_count, "advisories": advisory_count, "vulnerabilities": vulnerability_count, "total": article_count + advisory_count + vulnerability_count},
        "vulnerability_additions": [{"month": month, "count": count} for month, count in vulnerability_trend],
        "advisory_publications": [{"month": month, "count": count} for month, count in advisory_trend],
        "article_topics": topic_distribution,
        "publisher_country_distribution": publisher_countries,
        "article_classifications": classification_distribution,
        "source_coverage": source_rows,
        "ingestion_health": {"window": "most recent 100 ingestion runs", "counts": health, "recent": recent_logs},
        "methodology": {"country": "Source-reported publisher country metadata; not event location.", "topics": "GDELT article topic tags; reported-news categories, not verified incident categories.", "trends": "Publication date for advisories and articles; CISA date added for vulnerabilities."},
    })
