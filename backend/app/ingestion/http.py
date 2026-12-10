import json
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


USER_AGENT = "StratWatch/0.1 (public-source research; contact: repository issue tracker)"
MAX_RESPONSE_MIB = 64
MAX_RESPONSE_BYTES = MAX_RESPONSE_MIB * 1024 * 1024


class ExternalSourceError(RuntimeError):
    pass


def fetch_bytes(url, timeout=30):
    request = Request(
        url,
        headers={"User-Agent": USER_AGENT, "Accept": "application/json, application/rss+xml, application/xml, text/xml"},
    )
    try:
        with urlopen(request, timeout=timeout) as response:
            payload = response.read(MAX_RESPONSE_BYTES + 1)
            if len(payload) > MAX_RESPONSE_BYTES:
                raise ExternalSourceError(f"Source response exceeded the {MAX_RESPONSE_MIB} MiB limit.")
            return payload
    except HTTPError as error:
        raise ExternalSourceError(f"Source returned HTTP {error.code}.") from error
    except URLError as error:
        raise ExternalSourceError(f"Could not reach source: {error.reason}.") from error
    except TimeoutError as error:
        raise ExternalSourceError("Source request timed out.") from error


def fetch_json(url, timeout=30):
    payload = fetch_bytes(url, timeout=timeout)
    try:
        return json.loads(payload.decode("utf-8-sig"))
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise ExternalSourceError("Source returned invalid JSON.") from error
