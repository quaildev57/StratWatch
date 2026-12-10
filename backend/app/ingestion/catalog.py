from app.models import Source


SOURCE_DEFINITIONS = {
    "cisa_kev": {
        "name": "CISA Known Exploited Vulnerabilities Catalog",
        "publisher": "CISA",
        "source_type": "vulnerability_catalog",
        "source_url": "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json",
    },
    "cisa_advisories": {
        "name": "CISA Cybersecurity Advisories",
        "publisher": "CISA",
        "source_type": "official_advisory_feed",
        "source_url": "https://www.cisa.gov/cybersecurity-advisories/all.xml",
    },
    "gdelt": {
        "name": "GDELT DOC 2.0",
        "publisher": "GDELT Project",
        "source_type": "news_discovery",
        "source_url": "https://api.gdeltproject.org/api/v2/doc/doc",
    },
    "mitre_attack": {
        "name": "MITRE ATT&CK Enterprise STIX",
        "publisher": "MITRE ATT&CK",
        "source_type": "reference_knowledge_base",
        "source_url": "https://raw.githubusercontent.com/mitre-attack/attack-stix-data/master/enterprise-attack/enterprise-attack.json",
    },
}


def ensure_source(session, source_key):
    definition = SOURCE_DEFINITIONS[source_key]
    source = session.query(Source).filter_by(source_key=source_key).one_or_none()
    if source is None:
        source = Source(source_key=source_key, **definition)
        session.add(source)
        session.flush()
    else:
        for key, value in definition.items():
            setattr(source, key, value)
    return source


def seed_sources(session):
    for source_key in SOURCE_DEFINITIONS:
        ensure_source(session, source_key)
    session.commit()
