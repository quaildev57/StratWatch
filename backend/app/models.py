from datetime import datetime, timezone

from sqlalchemy import CheckConstraint, Index, UniqueConstraint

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
    saved_record = db.relationship("SavedVulnerability", back_populates="vulnerability", cascade="all, delete-orphan", uselist=False)


class SavedVulnerability(db.Model):
    __tablename__ = "saved_vulnerabilities"

    id = db.Column(db.Integer, primary_key=True)
    vulnerability_id = db.Column(db.Integer, db.ForeignKey("vulnerabilities.id", ondelete="CASCADE"), nullable=False, unique=True)
    saved_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utc_now)

    vulnerability = db.relationship("Vulnerability", back_populates="saved_record")


class Investigation(db.Model):
    __tablename__ = "investigations"
    __table_args__ = (Index("ix_investigations_updated_at", "updated_at"),)

    id = db.Column(db.Integer, primary_key=True)
    title = db.Column(db.String(240), nullable=False)
    summary = db.Column(db.Text)
    status = db.Column(db.String(24), nullable=False, default="open")
    verification_status = db.Column(db.String(32), nullable=False, default="unreviewed")
    confidence_level = db.Column(db.String(16), nullable=False, default="unassessed")
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)

    evidence_items = db.relationship("InvestigationEvidence", back_populates="investigation", cascade="all, delete-orphan", order_by="InvestigationEvidence.added_at.desc()")
    notes = db.relationship("InvestigationNote", back_populates="investigation", cascade="all, delete-orphan", order_by="InvestigationNote.created_at.desc()")


class InvestigationEvidence(db.Model):
    __tablename__ = "investigation_evidence"
    __table_args__ = (
        CheckConstraint("(CASE WHEN article_id IS NULL THEN 0 ELSE 1 END + CASE WHEN advisory_id IS NULL THEN 0 ELSE 1 END + CASE WHEN vulnerability_id IS NULL THEN 0 ELSE 1 END) = 1", name="ck_investigation_evidence_one_record"),
        UniqueConstraint("investigation_id", "article_id", name="uq_investigation_article"),
        UniqueConstraint("investigation_id", "advisory_id", name="uq_investigation_advisory"),
        UniqueConstraint("investigation_id", "vulnerability_id", name="uq_investigation_vulnerability"),
        Index("ix_investigation_evidence_added_at", "added_at"),
    )

    id = db.Column(db.Integer, primary_key=True)
    investigation_id = db.Column(db.Integer, db.ForeignKey("investigations.id", ondelete="CASCADE"), nullable=False)
    article_id = db.Column(db.Integer, db.ForeignKey("articles.id", ondelete="RESTRICT"))
    advisory_id = db.Column(db.Integer, db.ForeignKey("advisories.id", ondelete="RESTRICT"))
    vulnerability_id = db.Column(db.Integer, db.ForeignKey("vulnerabilities.id", ondelete="RESTRICT"))
    link_role = db.Column(db.String(24), nullable=False, default="related")
    added_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utc_now)

    investigation = db.relationship("Investigation", back_populates="evidence_items")
    article = db.relationship("Article")
    advisory = db.relationship("Advisory")
    vulnerability = db.relationship("Vulnerability")


class InvestigationNote(db.Model):
    __tablename__ = "investigation_notes"
    __table_args__ = (Index("ix_investigation_notes_created_at", "created_at"),)

    id = db.Column(db.Integer, primary_key=True)
    investigation_id = db.Column(db.Integer, db.ForeignKey("investigations.id", ondelete="CASCADE"), nullable=False)
    note_type = db.Column(db.String(32), nullable=False)
    content = db.Column(db.Text, nullable=False)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utc_now)

    investigation = db.relationship("Investigation", back_populates="notes")


class ResearchReport(db.Model):
    __tablename__ = "research_reports"
    __table_args__ = (Index("ix_research_reports_updated_at", "updated_at"),)

    id = db.Column(db.Integer, primary_key=True)
    investigation_id = db.Column(db.Integer, db.ForeignKey("investigations.id", ondelete="RESTRICT"), nullable=False)
    title = db.Column(db.String(240), nullable=False)
    executive_summary = db.Column(db.Text, nullable=False, default="")
    background = db.Column(db.Text, nullable=False, default="")
    key_developments = db.Column(db.Text, nullable=False, default="")
    evidence_sources = db.Column(db.Text, nullable=False, default="")
    analytical_assessment = db.Column(db.Text, nullable=False, default="")
    confidence_limitations = db.Column(db.Text, nullable=False, default="")
    conclusion = db.Column(db.Text, nullable=False, default="")
    bibliography = db.Column(db.JSON, nullable=False, default=list)
    generated_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)

    investigation = db.relationship("Investigation")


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
