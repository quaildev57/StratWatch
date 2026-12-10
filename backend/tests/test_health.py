from unittest.mock import patch

import pytest
from sqlalchemy.exc import OperationalError

from app import create_app


class TestConfig:
    TESTING = True
    SECRET_KEY = "test-only"
    SQLALCHEMY_DATABASE_URI = "sqlite://"
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    FRONTEND_ORIGINS = ["http://localhost:5173"]
    LOG_LEVEL = "CRITICAL"


def test_app_refuses_missing_or_example_secret_key():
    class MissingSecretConfig(TestConfig):
        SECRET_KEY = "replace-with-a-unique-random-secret"

    with pytest.raises(RuntimeError, match="unique SECRET_KEY"):
        create_app(MissingSecretConfig)

    class ShortSecretConfig(TestConfig):
        TESTING = False
        SECRET_KEY = "too-short"

    with pytest.raises(RuntimeError, match="at least 32 characters"):
        create_app(ShortSecretConfig)


def test_health_reports_api_and_database_available():
    app = create_app(TestConfig)
    with app.app_context():
        with patch("app.health.db.session.execute") as execute:
            response = app.test_client().get("/api/health")

    assert response.status_code == 200
    assert response.get_json() == {
        "status": "ok",
        "services": {"api": "ok", "database": "ok"},
    }
    execute.assert_called_once()


def test_cors_only_allows_configured_frontend_origin():
    app = create_app(TestConfig)
    client = app.test_client()
    allowed = client.get("/api/health", headers={"Origin": "http://localhost:5173"})
    denied = client.get("/api/health", headers={"Origin": "https://untrusted.example"})
    assert allowed.headers.get("Access-Control-Allow-Origin") == "http://localhost:5173"
    assert denied.headers.get("Access-Control-Allow-Origin") is None


def test_health_executes_against_a_real_test_database():
    app = create_app(TestConfig)
    response = app.test_client().get("/api/health")

    assert response.status_code == 200
    assert response.get_json()["services"]["database"] == "ok"


def test_health_creates_and_connects_to_persistent_sqlite_file(tmp_path):
    database_file = tmp_path / "stratwatch.db"

    class PersistentSQLiteConfig(TestConfig):
        SQLALCHEMY_DATABASE_URI = f"sqlite:///{database_file.as_posix()}"

    app = create_app(PersistentSQLiteConfig)
    response = app.test_client().get("/api/health")

    assert response.status_code == 200
    assert response.get_json()["services"]["database"] == "ok"
    assert database_file.is_file()


def test_health_reports_database_unavailable_without_internal_details():
    app = create_app(TestConfig)
    error = OperationalError("SELECT 1", {}, Exception("connection refused"))
    with app.app_context():
        with patch("app.health.db.session.execute", side_effect=error):
            response = app.test_client().get("/api/health")

    assert response.status_code == 503
    assert response.get_json() == {
        "status": "degraded",
        "services": {"api": "ok", "database": "unavailable"},
    }
    assert "connection refused" not in response.get_data(as_text=True)


def test_unexpected_errors_and_unknown_routes_use_safe_responses():
    app = create_app(TestConfig)

    @app.get("/api/testing-error")
    def trigger_error():
        raise RuntimeError("sensitive database path")

    client = app.test_client()
    failure = client.get("/api/testing-error")
    assert failure.status_code == 500
    assert failure.get_json() == {"error": {"code": "internal_error", "message": "An unexpected server error occurred."}}
    assert "sensitive database path" not in failure.get_data(as_text=True)
    missing = client.get("/api/no-such-route")
    assert missing.status_code == 404
    assert missing.get_json()["error"]["code"] == "not_found"
