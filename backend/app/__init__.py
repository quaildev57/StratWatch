import logging
from pathlib import Path

from flask import Flask, jsonify
from flask_cors import CORS
from werkzeug.exceptions import HTTPException
from sqlalchemy.exc import SQLAlchemyError

from app.config import Config
from app.extensions import db, migrate
from app.health import health_bp
from app.analytics import analytics_bp
from app.intelligence import intelligence_bp
from app.reports import reports_bp
from app.logging_config import configure_logging


def create_app(config_object=Config):
    app = Flask(__name__)
    app.config.from_object(config_object)
    secret_key = app.config.get("SECRET_KEY")
    if not isinstance(secret_key, str) or not secret_key or secret_key.startswith("replace-with-") or (not app.config.get("TESTING") and len(secret_key) < 32):
        raise RuntimeError("Set a unique SECRET_KEY of at least 32 characters before starting StratWatch.")
    configure_logging(app.config.get("LOG_LEVEL", "INFO"))

    Path(app.instance_path).mkdir(parents=True, exist_ok=True)
    db.init_app(app)
    migrate.init_app(app, db)

    allowed_origins = app.config["FRONTEND_ORIGINS"]
    CORS(app, resources={r"/api/*": {"origins": allowed_origins}})
    app.register_blueprint(health_bp, url_prefix="/api")
    app.register_blueprint(analytics_bp, url_prefix="/api")
    app.register_blueprint(intelligence_bp, url_prefix="/api")
    app.register_blueprint(reports_bp, url_prefix="/api")

    @app.errorhandler(404)
    def not_found(_error):
        return jsonify(error={"code": "not_found", "message": "The requested resource was not found."}), 404

    @app.errorhandler(SQLAlchemyError)
    def database_error(error):
        app.logger.exception("Database operation failed", exc_info=error)
        return jsonify(error={"code": "database_error", "message": "A database operation failed."}), 503

    @app.errorhandler(HTTPException)
    def http_error(error):
        return jsonify(error={"code": error.name.lower().replace(" ", "_"), "message": error.description}), error.code

    @app.errorhandler(Exception)
    def unexpected_error(error):
        app.logger.exception("Unhandled application error", exc_info=error)
        return jsonify(error={"code": "internal_error", "message": "An unexpected server error occurred."}), 500

    return app
