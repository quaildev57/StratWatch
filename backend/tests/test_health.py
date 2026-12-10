from unittest.mock import patch

from sqlalchemy.exc import OperationalError

from app import create_app


class TestConfig:
    TESTING = True
    SECRET_KEY = "test-only"
    SQLALCHEMY_DATABASE_URI = "sqlite://"
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    FRONTEND_ORIGINS = ["http://localhost:5173"]
    LOG_LEVEL = "CRITICAL"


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
