import html
import re
import unicodedata
from io import BytesIO

from flask import Blueprint, jsonify, request, send_file
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import Paragraph, SimpleDocTemplate

from app.extensions import db
from app.intelligence import iso, paginate
from app.models import Investigation, ResearchReport

reports_bp = Blueprint("reports", __name__)
SECTION_FIELDS = {
    "executive_summary": "Executive Summary",
    "background": "Background",
    "key_developments": "Key Developments",
    "evidence_sources": "Evidence and Sources",
    "analytical_assessment": "Analytical Assessment",
    "confidence_limitations": "Confidence and Limitations",
    "conclusion": "Conclusion",
}
NOTE_LABELS = {
    "observed_information": "Observed information",
    "source_reported_claim": "Source-reported claim",
    "researcher_interpretation": "Researcher interpretation",
    "outstanding_question": "Outstanding question",
    "contradictory_report": "Contradictory report",
    "confidence_assessment": "Confidence assessment",
    "researcher_note": "Researcher note",
    "workflow_change": "Workflow change",
    "verification_change": "Verification change",
    "confidence_change": "Confidence change",
}
VERIFICATION_LABELS = {
    "unreviewed": "Unreviewed",
    "partially_corroborated": "Partially Corroborated",
    "corroborated": "Corroborated",
    "disputed": "Disputed",
}
CONFIDENCE_LABELS = {"unassessed": "Unassessed", "low": "Low", "moderate": "Moderate", "high": "High"}


def report_json(report):
    return {
        "id": report.id,
        "title": report.title,
        "investigation_id": report.investigation_id,
        "investigation_title": report.investigation.title,
        "sections": {field: getattr(report, field) for field in SECTION_FIELDS},
        "bibliography": report.bibliography,
        "generated_at": iso(report.generated_at),
        "updated_at": iso(report.updated_at),
    }


def source_date(evidence):
    if evidence.article:
        return iso(evidence.article.published_at), "Publication date"
    if evidence.advisory:
        return iso(evidence.advisory.published_at), "Publication date"
    return evidence.vulnerability.date_added.isoformat(), "CISA date added"


def bibliography_item(evidence, number):
    if evidence.article:
        source = evidence.article
        record_type = "article"
        title = source.title
        url = source.url
        publisher = source.publisher or source.source.publisher
        classification = source.classification.replace("_", " ")
    elif evidence.advisory:
        source = evidence.advisory
        record_type = "advisory"
        title = source.title
        url = source.source_url
        publisher = source.publisher
        classification = source.classification.replace("_", " ")
    else:
        source = evidence.vulnerability
        record_type = "vulnerability"
        title = source.vulnerability_name or source.cve_id
        url = source.source_url
        publisher = source.source.publisher
        classification = "known exploited vulnerability catalogue entry"
    date_value, date_label = source_date(evidence)
    identifier = source.cve_id if record_type == "vulnerability" else source.id
    return {
        "number": number,
        "type": record_type,
        "record_id": identifier,
        "title": title,
        "url": url,
        "publisher": publisher,
        "date": date_value,
        "date_label": date_label,
        "classification": classification,
        "link_role": evidence.link_role,
    }


def generate_report_content(investigation):
    evidence = list(reversed(investigation.evidence_items))
    bibliography = [bibliography_item(item, index) for index, item in enumerate(evidence, start=1)]
    evidence_lines = []
    for item in bibliography:
        date_text = f"{item['date_label']}: {item['date'][:10]}" if item["date"] else "Date not supplied"
        evidence_lines.append(f"[{item['number']}] {item['title']} — {item['publisher']}; {date_text}. Relationship: {item['link_role']}. Classification: {item['classification']}.\n{item['url']}")

    notes = list(reversed(investigation.notes))
    development_types = {"observed_information", "source_reported_claim", "contradictory_report"}
    analysis_types = {"researcher_interpretation", "confidence_assessment"}

    def render_notes(types):
        return "\n\n".join(
            f"{NOTE_LABELS.get(note.note_type, note.note_type.replace('_', ' '))} · {note.created_at.strftime('%Y-%m-%d %H:%M UTC')}\n{note.content}"
            for note in notes if note.note_type in types
        )

    limitations = [
        f"Researcher-assessed verification status: {VERIFICATION_LABELS.get(investigation.verification_status, investigation.verification_status)}.",
        f"Researcher-assessed confidence: {CONFIDENCE_LABELS.get(investigation.confidence_level, investigation.confidence_level)}.",
    ]
    outstanding = render_notes({"outstanding_question"})
    if outstanding:
        limitations.extend(["", "Outstanding questions recorded by the researcher:", outstanding])
    summary = investigation.summary or ""
    return {
        "title": investigation.title,
        "executive_summary": "",
        "background": summary,
        "key_developments": render_notes(development_types),
        "evidence_sources": "\n\n".join(evidence_lines),
        "analytical_assessment": render_notes(analysis_types),
        "confidence_limitations": "\n".join(limitations),
        "conclusion": "",
    }, bibliography


@reports_bp.get("/reports")
def reports():
    query = db.session.query(ResearchReport)
    search = request.args.get("search", "").strip()
    if search:
        query = query.filter(ResearchReport.title.ilike(f"%{search}%"))
    page, error = paginate(query)
    if error:
        return error
    return jsonify(data=[report_json(item) for item in page.items], pagination={"page": page.page, "per_page": page.per_page, "total": page.total, "pages": page.pages})


@reports_bp.post("/reports")
def create_report():
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        return jsonify(error={"code": "invalid_report", "message": "A JSON report request is required."}), 400
    investigation_id = body.get("investigation_id")
    if not isinstance(investigation_id, int) or isinstance(investigation_id, bool):
        return jsonify(error={"code": "invalid_investigation", "message": "investigation_id must be an integer."}), 400
    investigation = db.session.get(Investigation, investigation_id)
    if investigation is None:
        return jsonify(error={"code": "not_found", "message": "Investigation not found."}), 404
    if not investigation.evidence_items:
        return jsonify(error={"code": "missing_evidence", "message": "Link at least one stored source record to the investigation before generating a report."}), 400
    content, bibliography = generate_report_content(investigation)
    requested_title = body.get("title", content["title"])
    if not isinstance(requested_title, str) or not 3 <= len(requested_title.strip()) <= 240:
        return jsonify(error={"code": "invalid_title", "message": "title must contain 3 to 240 characters."}), 400
    report = ResearchReport(investigation=investigation, title=requested_title.strip(), bibliography=bibliography)
    for field in SECTION_FIELDS:
        setattr(report, field, content[field])
    db.session.add(report)
    db.session.commit()
    return jsonify(data=report_json(report)), 201


@reports_bp.get("/reports/<int:report_id>")
def get_report(report_id):
    report = db.session.get(ResearchReport, report_id)
    if report is None:
        return jsonify(error={"code": "not_found", "message": "Report not found."}), 404
    return jsonify(data=report_json(report))


@reports_bp.put("/reports/<int:report_id>")
def update_report(report_id):
    report = db.session.get(ResearchReport, report_id)
    if report is None:
        return jsonify(error={"code": "not_found", "message": "Report not found."}), 404
    body = request.get_json(silent=True)
    if not isinstance(body, dict) or not body:
        return jsonify(error={"code": "invalid_report", "message": "A non-empty JSON report update is required."}), 400
    if "title" in body:
        title = body["title"]
        if not isinstance(title, str) or not 3 <= len(title.strip()) <= 240:
            return jsonify(error={"code": "invalid_title", "message": "title must contain 3 to 240 characters."}), 400
        report.title = title.strip()
    sections = body.get("sections", {})
    if not isinstance(sections, dict):
        return jsonify(error={"code": "invalid_sections", "message": "sections must be an object."}), 400
    unknown = set(sections) - set(SECTION_FIELDS)
    if unknown:
        return jsonify(error={"code": "invalid_sections", "message": f"Unknown report sections: {', '.join(sorted(unknown))}."}), 400
    for field, value in sections.items():
        if not isinstance(value, str) or len(value) > 30000:
            return jsonify(error={"code": "invalid_section_content", "message": "Report section content must be text no longer than 30000 characters."}), 400
        setattr(report, field, value)
    if "title" not in body and not sections:
        return jsonify(error={"code": "invalid_report", "message": "Provide a title or at least one editable section."}), 400
    db.session.commit()
    return jsonify(data=report_json(report))


def pdf_safe(value):
    text = str(value or "")
    text = "".join(char for char in text if char in "\n\t" or ord(char) >= 32)
    return html.escape(text, quote=False).replace("\n", "<br/>").replace("\t", "&nbsp;&nbsp;&nbsp;&nbsp;")


def export_pdf(report):
    buffer = BytesIO()
    document = SimpleDocTemplate(
        buffer,
        pagesize=letter,
        rightMargin=0.72 * inch,
        leftMargin=0.72 * inch,
        topMargin=0.68 * inch,
        bottomMargin=0.7 * inch,
        title=report.title,
        author="StratWatch Research Workspace",
    )
    styles = getSampleStyleSheet()
    styles.add(ParagraphStyle(name="StratTitle", parent=styles["Title"], fontName="Helvetica-Bold", fontSize=19, leading=24, alignment=TA_CENTER, textColor=colors.HexColor("#26291f"), spaceAfter=12))
    styles.add(ParagraphStyle(name="StratSection", parent=styles["Heading2"], fontName="Helvetica-Bold", fontSize=11, leading=15, textColor=colors.HexColor("#55583c"), spaceBefore=16, spaceAfter=7, keepWithNext=True))
    styles.add(ParagraphStyle(name="StratBody", parent=styles["BodyText"], fontName="Helvetica", fontSize=9.5, leading=14, textColor=colors.HexColor("#292b27"), spaceAfter=7, splitLongWords=True))
    styles.add(ParagraphStyle(name="StratMeta", parent=styles["BodyText"], fontName="Helvetica", fontSize=8, leading=11, textColor=colors.HexColor("#686b62"), alignment=TA_CENTER, spaceAfter=15))
    styles.add(ParagraphStyle(name="StratReference", parent=styles["BodyText"], fontName="Helvetica", fontSize=8.5, leading=12, leftIndent=14, firstLineIndent=-14, textColor=colors.HexColor("#30322d"), spaceAfter=8, splitLongWords=True))

    story = [Paragraph(pdf_safe(report.title), styles["StratTitle"]), Paragraph(f"Generated {pdf_safe(report.generated_at.strftime('%Y-%m-%d %H:%M UTC'))} · StratWatch", styles["StratMeta"])]
    display_fields = [
        ("executive_summary", "1. Executive Summary"),
        ("background", "2. Background"),
        ("key_developments", "3. Key Developments"),
        ("evidence_sources", "4. Evidence and Sources"),
        ("analytical_assessment", "5. Analytical Assessment"),
        ("confidence_limitations", "6. Confidence and Limitations"),
        ("conclusion", "7. Conclusion"),
    ]
    for field, heading in display_fields:
        story.append(Paragraph(heading, styles["StratSection"]))
        content = getattr(report, field)
        story.append(Paragraph(pdf_safe(content) if content.strip() else "<font color='#77796f'>No content entered.</font>", styles["StratBody"]))
    story.append(Paragraph("8. References", styles["StratSection"]))
    if report.bibliography:
        for item in report.bibliography:
            url = item.get("url", "")
            link = f'<link href="{html.escape(url, quote=True)}" color="#59613b">{pdf_safe(url)}</link>' if url.startswith(("https://", "http://")) else pdf_safe(url)
            citation = f"[{item.get('number', '')}] {pdf_safe(item.get('title', 'Untitled source'))}. {pdf_safe(item.get('publisher', 'Publisher not supplied'))}. {pdf_safe(item.get('date_label', 'Date'))}: {pdf_safe(item.get('date', 'Not supplied'))}. Classification: {pdf_safe(item.get('classification', 'Not supplied'))}. Relationship: {pdf_safe(item.get('link_role', 'related'))}.<br/>{link}"
            story.append(Paragraph(citation, styles["StratReference"]))
    else:
        story.append(Paragraph("No source bibliography is available.", styles["StratBody"]))

    def page_footer(canvas, _document):
        canvas.saveState()
        canvas.setStrokeColor(colors.HexColor("#d7d8ce"))
        canvas.line(0.72 * inch, 0.52 * inch, 7.78 * inch, 0.52 * inch)
        canvas.setFont("Helvetica", 7.5)
        canvas.setFillColor(colors.HexColor("#77796f"))
        canvas.drawString(0.72 * inch, 0.35 * inch, "STRATWATCH · SOURCE-ATTRIBUTED RESEARCH")
        canvas.drawRightString(7.78 * inch, 0.35 * inch, f"Page {document.page}")
        canvas.restoreState()

    document.build(story, onFirstPage=page_footer, onLaterPages=page_footer)
    buffer.seek(0)
    return buffer


@reports_bp.get("/reports/<int:report_id>/export")
def export_report(report_id):
    report = db.session.get(ResearchReport, report_id)
    if report is None:
        return jsonify(error={"code": "not_found", "message": "Report not found."}), 404
    buffer = export_pdf(report)
    slug = re.sub(r"[^a-z0-9]+", "-", unicodedata.normalize("NFKD", report.title).encode("ascii", "ignore").decode("ascii").lower()).strip("-") or f"stratwatch-report-{report.id}"
    return send_file(buffer, mimetype="application/pdf", as_attachment=True, download_name=f"{slug}.pdf", max_age=0)
