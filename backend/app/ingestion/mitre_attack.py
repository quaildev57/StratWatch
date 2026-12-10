from app.ingestion.base import SyncResult
from app.ingestion.catalog import ensure_source
from app.ingestion.http import ExternalSourceError, fetch_json
from app.models import AttackTactic, AttackTechnique

SOURCE_KEY = "mitre_attack"
ATTACK_DOMAIN = "enterprise-attack"


def sync(session):
    source = ensure_source(session, SOURCE_KEY)
    payload = fetch_json(source.source_url)
    objects = payload.get("objects") if isinstance(payload, dict) else None
    if not isinstance(objects, list):
        raise ExternalSourceError("MITRE ATT&CK STIX response did not contain an objects list.")

    tactics = {}
    techniques = []
    for obj in objects:
        if not isinstance(obj, dict) or obj.get("revoked") or obj.get("x_mitre_deprecated"):
            continue
        external_refs = obj.get("external_references") or []
        attack_ref = next((ref for ref in external_refs if ref.get("source_name") == ATTACK_DOMAIN and ref.get("external_id")), None)
        if not attack_ref:
            continue
        external_id = attack_ref["external_id"]
        source_url = attack_ref.get("url") or f"https://attack.mitre.org/{'tactics' if obj.get('type') == 'x-mitre-tactic' else 'techniques'}/{external_id}/"
        if obj.get("type") == "x-mitre-tactic":
            tactic = session.query(AttackTactic).filter_by(external_id=external_id).one_or_none()
            if tactic is None:
                tactic = AttackTactic(external_id=external_id, short_name=obj.get("x_mitre_shortname") or external_id, name=obj.get("name") or external_id, source_url=source_url)
                session.add(tactic)
            tactic.short_name = obj.get("x_mitre_shortname") or external_id
            tactic.name = obj.get("name") or external_id
            tactic.description = obj.get("description")
            tactic.source_url = source_url
            tactics[tactic.short_name] = tactic
        elif obj.get("type") == "attack-pattern" and external_id.startswith("T"):
            techniques.append((obj, external_id, source_url))

    result = SyncResult(records_seen=len(objects))
    for obj, external_id, source_url in techniques:
        technique = session.query(AttackTechnique).filter_by(external_id=external_id).one_or_none()
        created = technique is None
        if created:
            technique = AttackTechnique(external_id=external_id, name=obj.get("name") or external_id, source_url=source_url)
            session.add(technique)
        technique.name = obj.get("name") or external_id
        technique.description = obj.get("description")
        technique.is_subtechnique = bool(obj.get("x_mitre_is_subtechnique"))
        technique.source_url = source_url
        technique.tactics = [tactics[phase["phase_name"]] for phase in obj.get("kill_chain_phases", []) if phase.get("kill_chain_name") == ATTACK_DOMAIN and phase.get("phase_name") in tactics]
        result.records_created += int(created)
        result.records_updated += int(not created)
    result.records_created += sum(1 for tactic in tactics.values() if tactic.id is None)
    result.records_seen = len(tactics) + len(techniques)
    return result
