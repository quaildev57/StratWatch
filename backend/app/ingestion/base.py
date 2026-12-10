from dataclasses import dataclass, field
from datetime import date, datetime, timezone


@dataclass
class SyncResult:
    records_seen: int = 0
    records_created: int = 0
    records_updated: int = 0
    warnings: list[str] = field(default_factory=list)
    source_updated_at: datetime | None = None


def parse_date(value):
    if not value:
        return None
    if isinstance(value, date):
        return value
    try:
        return date.fromisoformat(str(value)[:10])
    except ValueError:
        return None


def parse_datetime(value):
    if not value:
        return None
    if isinstance(value, datetime):
        parsed = value
    else:
        text = str(value).strip()
        try:
            parsed = datetime.fromisoformat(text.replace("Z", "+00:00"))
        except ValueError:
            return None
    if parsed.tzinfo is None:
        return parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)
