from io import BytesIO
from unittest.mock import patch

import pytest

from app.ingestion.http import ExternalSourceError, fetch_bytes


def test_fetch_bytes_accepts_responses_within_configured_limit():
    with patch("app.ingestion.http.MAX_RESPONSE_BYTES", 4), patch("app.ingestion.http.urlopen", return_value=BytesIO(b"data")):
        assert fetch_bytes("https://source.example/feed") == b"data"


def test_fetch_bytes_rejects_responses_over_configured_limit():
    with patch("app.ingestion.http.MAX_RESPONSE_BYTES", 4), patch("app.ingestion.http.urlopen", return_value=BytesIO(b"large")):
        with pytest.raises(ExternalSourceError, match="64 MiB limit"):
            fetch_bytes("https://source.example/feed")
