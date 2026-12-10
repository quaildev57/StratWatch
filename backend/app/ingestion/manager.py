import logging
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

from app.extensions import db
from app.ingestion.catalog import SOURCE_DEFINITIONS, ensure_source
from app.ingestion.http import ExternalSourceError
from app.models import IngestionLog

logger = logging.getLogger(__name__)
_executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="stratwatch-ingestion")
_lock = threading.Lock()
_active_run = None
SYNCERS = {}


def register_syncers():
    from app.ingestion import cisa_advisories, cisa_kev, gdelt, mitre_attack
    SYNCERS.update({"cisa_kev": cisa_kev.sync, "cisa_advisories": cisa_advisories.sync, "gdelt": gdelt.sync, "mitre_attack": mitre_attack.sync})


def start_refresh(app, source_keys=None):
    global _active_run
    keys = source_keys or list(SOURCE_DEFINITIONS)
    unknown = set(keys) - set(SOURCE_DEFINITIONS)
    if unknown:
        raise ValueError(f"Unknown sources: {', '.join(sorted(unknown))}")
    with _lock:
        if _active_run:
            return None
        run_id = str(uuid.uuid4())
        _active_run = run_id
        _executor.submit(_run, app, run_id, keys)
        return run_id


def _run(app, run_id, keys):
    global _active_run
    try:
        register_syncers()
        with app.app_context():
            for key in keys:
                source = ensure_source(db.session, key)
                source.last_attempt_at = datetime.now(timezone.utc)
                source.last_status = "running"
                log = IngestionLog(run_id=run_id, source=source, status="running")
                db.session.add(log)
                db.session.commit()
                try:
                    result = SYNCERS[key](db.session)
                    source.source_updated_at = result.source_updated_at
                    log.records_seen = result.records_seen
                    log.records_created = result.records_created
                    log.records_updated = result.records_updated
                    log.finished_at = datetime.now(timezone.utc)
                    log.status = "partial" if result.warnings else "success"
                    log.error_summary = "; ".join(result.warnings[:10]) or None
                    source.last_status = log.status
                    source.last_success_at = log.finished_at
                    source.last_error = log.error_summary
                    db.session.commit()
                except Exception as error:
                    db.session.rollback()
                    source = ensure_source(db.session, key)
                    log = db.session.query(IngestionLog).filter_by(run_id=run_id, source_id=source.id).one()
                    log.status = "failed"
                    log.finished_at = datetime.now(timezone.utc)
                    safe_error = str(error)[:1000] if isinstance(error, ExternalSourceError) else "Unexpected ingestion failure; details are in server logs."
                    log.error_summary = safe_error
                    source.last_status = "failed"
                    source.last_error = safe_error
                    db.session.commit()
                    logger.exception("Ingestion failed for source %s", key)
    finally:
        with _lock:
            _active_run = None


def refresh_status(session):
    return session.query(IngestionLog).order_by(IngestionLog.started_at.desc()).limit(100).all()
