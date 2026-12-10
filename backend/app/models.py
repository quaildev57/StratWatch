from datetime import datetime, timezone

from sqlalchemy import Index

from app.extensions import db


technique_tactics = db.Table(
    "technique_tactics",
    db.Column("technique_id", db.Integer, db.ForeignKey("attack_techniques.id", ondelete="CASCADE"), primary_key=True),
    db.Column("tactic_id", db.Integer, db.ForeignKey("attack_tactics.id", ondelete="CASCADE"), primary_key=True),
)

def utc_now():
    return datetime.now(timezone.utc)


class Source(db.Model):
    __tablename__ = "sources"

    id = db.Column(db.Integer, primary_key=True)
    source_key = db.Column(db.String(80), nullable=False, unique=True)
    name = db.Column(db.String(180), nullable=False)
    publisher = db.Column(db.String(180), nullable=False)
    source_type = db.Column(db.String(48), nullable=False)
    source_url = db.Column(db.Text, nullable=False)
    enabled = db.Column(db.Boolean, nullable=False, default=True)
    last_attempt_at = db.Column(db.DateTime(timezone=True))
    last_success_at = db.Column(db.DateTime(timezone=True))
    last_status = db.Column(db.String(16), nullable=False, default="never")
    last_error = db.Column(db.Text)
    source_updated_at = db.Column(db.DateTime(timezone=True))
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)

    ingestion_logs = db.relationship("IngestionLog", back_populates="source", cascade="all, delete-orphan")


class Article(db.Model):
    __tablename__ = "articles"
    __table_args__ = (Index("ix_articles_published_at", "published_at"),)

    id = db.Column(db.Integer, primary_key=True)
    external_id = db.Column(db.String(64), nullable=False, unique=True)
    source_id = db.Column(db.Integer, db.ForeignKey("sources.id", ondelete="RESTRICT"), nullable=False)
    title = db.Column(db.Text, nullable=False)
    url = db.Column(db.Text, nullable=False)
    publisher = db.Column(db.String(255))
    description = db.Column(db.Text)
    published_at = db.Column(db.DateTime(timezone=True))
    classification = db.Column(db.String(40), nullable=False, default="reported_news")
    source_metadata = db.Column(db.JSON, nullable=False, default=dict)
    researcher_notes = db.Column(db.Text)
    first_collected_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utc_now)
    last_updated_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)

    source = db.relationship("Source")
    topic_tags = db.relationship("ArticleTopic", cascade="all, delete-orphan", back_populates="article")
    saved_record = db.relationship("SavedArticle", back_populates="article", cascade="all, delete-orphan", uselist=False)
    geographic_location = db.relationship("GeographicLocation", back_populates="article", cascade="all, delete-orphan", uselist=False)


class GeographicLocation(db.Model):
    __tablename__ = "geographic_locations"

    id = db.Column(db.Integer, primary_key=True)
    article_id = db.Column(db.Integer, db.ForeignKey("articles.id", ondelete="CASCADE"), nullable=False, unique=True)
    location_label = db.Column(db.String(180), nullable=False)
    latitude = db.Column(db.Float, nullable=False)
    longitude = db.Column(db.Float, nullable=False)
    evidence_type = db.Column(db.String(32), nullable=False)
    evidence_url = db.Column(db.Text, nullable=False)
    evidence_note = db.Column(db.Text, nullable=False)
    coordinates_source_supported = db.Column(db.Boolean, nullable=False, default=False)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)

    article = db.relationship("Article", back_populates="geographic_location")


class SavedArticle(db.Model):
    __tablename__ = "saved_articles"

    id = db.Column(db.Integer, primary_key=True)
    article_id = db.Column(db.Integer, db.ForeignKey("articles.id", ondelete="CASCADE"), nullable=False, unique=True)
    saved_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utc_now)

    article = db.relationship("Article", back_populates="saved_record")


class ArticleTopic(db.Model):
    __tablename__ = "article_topic_labels"

    article_id = db.Column(db.Integer, db.ForeignKey("articles.id", ondelete="CASCADE"), primary_key=True)
    topic_key = db.Column(db.String(80), primary_key=True)

    article = db.relationship("Article", back_populates="topic_tags")


class Vulnerability(db.Model):
    __tablename__ = "vulnerabilities"
    __table_args__ = (Index("ix_vulnerabilities_date_added", "date_added"),)

    id = db.Column(db.Integer, primary_key=True)
    cve_id = db.Column(db.String(24), nullable=False, unique=True)
    source_id = db.Column(db.Integer, db.ForeignKey("sources.id", ondelete="RESTRICT"), nullable=False)
    vendor_project = db.Column(db.String(255))
    product = db.Column(db.String(255))
    vulnerability_name = db.Column(db.Text)
    description = db.Column(db.Text)
    date_added = db.Column(db.Date, nullable=False)
    due_date = db.Column(db.Date)
    known_ransomware_use = db.Column(db.String(80))
    source_url = db.Column(db.Text, nullable=False)
    researcher_notes = db.Column(db.Text)
    first_collected_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utc_now)
    last_updated_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)

    source = db.relationship("Source")


class Advisory(db.Model):
    __tablename__ = "advisories"
    __table_args__ = (Index("ix_advisories_published_at", "published_at"),)

    id = db.Column(db.Integer, primary_key=True)
    external_id = db.Column(db.String(512), nullable=False, unique=True)
    source_id = db.Column(db.Integer, db.ForeignKey("sources.id", ondelete="RESTRICT"), nullable=False)
    title = db.Column(db.Text, nullable=False)
    description = db.Column(db.Text)
    source_url = db.Column(db.Text, nullable=False)
    publisher = db.Column(db.String(180), nullable=False, default="CISA")
    published_at = db.Column(db.DateTime(timezone=True))
    identifiers = db.Column(db.JSON, nullable=False, default=list)
    classification = db.Column(db.String(40), nullable=False, default="official_advisory")
    researcher_notes = db.Column(db.Text)
    first_collected_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utc_now)
    last_updated_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)

    source = db.relationship("Source")


class AttackTactic(db.Model):
    __tablename__ = "attack_tactics"

    id = db.Column(db.Integer, primary_key=True)
    external_id = db.Column(db.String(24), nullable=False, unique=True)
    short_name = db.Column(db.String(120), nullable=False)
    name = db.Column(db.String(255), nullable=False)
    description = db.Column(db.Text)
    source_url = db.Column(db.Text, nullable=False)
    first_collected_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utc_now)
    last_updated_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)

    techniques = db.relationship("AttackTechnique", secondary=technique_tactics, back_populates="tactics")


class AttackTechnique(db.Model):
    __tablename__ = "attack_techniques"

    id = db.Column(db.Integer, primary_key=True)
    external_id = db.Column(db.String(32), nullable=False, unique=True)
    name = db.Column(db.String(255), nullable=False)
    description = db.Column(db.Text)
    is_subtechnique = db.Column(db.Boolean, nullable=False, default=False)
    source_url = db.Column(db.Text, nullable=False)
    first_collected_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utc_now)
    last_updated_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)

    tactics = db.relationship("AttackTactic", secondary=technique_tactics, back_populates="techniques")


class IngestionLog(db.Model):
    __tablename__ = "ingestion_logs"
    __table_args__ = (
        Index("ix_ingestion_logs_started_at", "started_at"),
        Index("ix_ingestion_logs_run_id", "run_id"),
    )

    id = db.Column(db.Integer, primary_key=True)
    run_id = db.Column(db.String(36), nullable=False)
    source_id = db.Column(db.Integer, db.ForeignKey("sources.id", ondelete="RESTRICT"), nullable=False)
    started_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utc_now)
    finished_at = db.Column(db.DateTime(timezone=True))
    status = db.Column(db.String(16), nullable=False, default="running")
    records_seen = db.Column(db.Integer, nullable=False, default=0)
    records_created = db.Column(db.Integer, nullable=False, default=0)
    records_updated = db.Column(db.Integer, nullable=False, default=0)
    error_summary = db.Column(db.Text)

    source = db.relationship("Source", back_populates="ingestion_logs")
