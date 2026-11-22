"""Editorial overrides and service-level provenance for the first-days sheet."""
import csv
import re
from tools.common import normalized, valid_coords


def address_key(address):
    text = normalized(address).replace('’', "'")
    text = re.sub(r"\b(?:c/|c\.|carrer\b)\s*", " ", text)
    text = re.sub(r"\bd'en\b|\bde\b|\bdel\b|\ben\b", " ", text)
    text = re.sub(r"\bs\s*/\s*n\b|\bbaixos\b|\b(?:tercera|1ra) planta\b", " ", text)
    text = re.sub(r"\bjoaquin\b", "joaquim", text)
    text = re.sub(r"\bedificio\b", "edifici", text)
    return " ".join(re.findall(r"[a-z0-9]+", text))


def read_coordinates(path):
    coordinates = {}
    with path.open(encoding="utf-8", newline="") as handle:
        for row in csv.DictReader(handle):
            lon, lat = float(row["lon"]), float(row["lat"])
            if not valid_coords(lon, lat) or row["geo_quality"] not in {"address", "approx_street"}:
                raise ValueError(f"Invalid manual coordinate: {row['address']}")
            key = address_key(row["address"])
            value = ([lon, lat], row["geo_quality"])
            if key in coordinates and coordinates[key] != value:
                raise ValueError(f"Conflicting manual coordinates: {row['address']}")
            coordinates[key] = value
    return coordinates


def read_hours(path):
    with path.open(encoding="utf-8", newline="") as handle:
        rows = list(csv.DictReader(handle))
    overrides = {r["id"]: r for r in rows}
    if len(rows) != len(overrides):
        raise ValueError("Duplicate id in manual hours")
    return overrides


def appointment(text):
    return bool(re.search(r"\b(?:cita|concertar)\b", normalized(text)))


def match_needs(p, rules):
    needs = []
    subcategory = normalized(p["subcategory"])
    name = normalized(p["name"])
    for need, rule in rules.items():
        if "source" in rule and rule["source"] != p["source"]:
            continue
        if "name_contains" in rule and normalized(rule["name_contains"]) not in name:
            continue
        if rule.get("category") == p["category"] or any(
            normalized(term) in subcategory for term in rule.get("substrings", [])
        ):
            needs.append(need)
    return needs


def scoped_needs(p, needs, rules):
    """An umbrella section (e.g. addiction care) may actually list a meal or shower."""
    for need in needs:
        rule = rules[need]
        sub = normalized(p["subcategory"])
        if any(normalized(term) in sub for term in rule.get("hours_exclude_substrings", [])):
            continue
        if any('/' + section + '/' in p["source_url"] for section in rule.get("hours_require_substring_in", [])):
            if not any(normalized(term) in sub for term in rule.get("substrings", [])):
                continue
        yield need


def classify_access(p, rules):
    """Classify one guide card; a women's corner or Friday session is ancillary."""
    text = normalized(p["notes"] + ". " + p["hours_text"])
    drug = rules["drug_use"]
    women = rules["women"]
    sentences = [s.strip() for s in re.split(r"[.;:!?]", text)]
    drug_use = any(re.search(pattern, text) for pattern in drug["patterns"])
    women_only = any(
        re.search(pattern, sentence)
        for sentence in sentences if not re.search(women["session_only"], sentence)
        for pattern in women["sentence_patterns"]
    )
    audiences = [key for key, applies in [("drug_use", drug_use), ("women", women_only)] if applies]
    limit = any(re.search(pattern, text) for pattern in rules["3_days_year"]["patterns"])
    return {"audiences": audiences, "referral_limit": "3_days_year" if limit else ""}


def combine_access(services, need=None):
    # Unqualified copies of the same service do not cancel a documented condition.
    restrictions = [s.get("referenced_access", {}).get(need, s["access"]) for s in services]
    return {
        "audiences": [a for a in ("drug_use", "women") if any(a in r["audiences"] for r in restrictions)],
        "referral_limit": next((r["referral_limit"] for r in restrictions if r["referral_limit"]), ""),
    }


def venue_key(p):
    name = " ".join(re.findall(r"[a-z0-9]+", normalized(p["name"])))
    address = re.sub(r"\bst\b", "sant", address_key(p["address"]))
    return name, address


def protect_references(services):
    """Carry shared restrictions from dedicated cards to the same service cited elsewhere.

    Only a matching venue (name *and* address) and need qualify. If its dedicated
    services differ, inherit only what applies to them all. Never infer admission
    rules from an organisation name or from the page in which the link appeared.
    """
    dedicated = {}
    for service in services.values():
        if service["category"] in service["scoped"]:
            dedicated.setdefault((service["venue"], service["category"]), []).append(service["access"])
    for service in services.values():
        for need in service["needs"]:
            refs = dedicated.get((service["venue"], need), [])
            if service["category"] == need or not refs:
                continue
            own = service["access"]
            audiences = [a for a in ("drug_use", "women")
                         if a in own["audiences"] or all(a in r["audiences"] for r in refs)]
            limit = own["referral_limit"] or ("3_days_year" if all(r["referral_limit"] for r in refs) else "")
            enriched = {"audiences": audiences, "referral_limit": limit}
            if enriched != own:
                service.setdefault("referenced_access", {})[need] = enriched


def prepare_services(points, manual_dir, rules, access_rules):
    """Capture each guide service *before* deduplication mixes the section texts."""
    coords = read_coordinates(manual_dir / "coordinates.csv")
    manual = read_hours(manual_dir / "arrels_hours.csv")
    services = {}
    for feature in points:
        p = feature["properties"]
        if p["source"] != "arrels-guia":
            continue
        coordinate = coords.get(address_key(p["address"]))
        if coordinate:
            position, p["geo_quality"] = coordinate
            feature["geometry"] = {"type": "Point", "coordinates": position}

        # A review may copy the whole old merged record. Only its first service
        # was reviewed, so compare that exact text and never apply it to aliases.
        row = manual.get(p["id"])
        if row:
            text, snapshot = p["hours_text"], row["hours_text"]
            if snapshot != text and not (text and snapshot.startswith(text + "; ")):
                raise ValueError(f"Hours changed since manual review: {p['id']}")
            if row["needs_appointment"] not in {"true", "false"}:
                raise ValueError(f"Invalid appointment field: {p['id']}")
            p["opening_hours"] = row["opening_hours"]

        needs = match_needs(p, rules)
        services[p["id"]] = {
            "needs": needs,
            "scoped": list(scoped_needs(p, needs, rules)),
            "hours": p["opening_hours"],
            "status": ("manual" if row else "parsed") if p["opening_hours"] else "unknown",
            "appointment": row["needs_appointment"] == "true" if row else p["needs_appointment"],
            "category": p["category"],
            "access": classify_access(p, access_rules),
            "venue": venue_key(p),
        }
    missing_ids = manual.keys() - services.keys()
    if missing_ids:
        raise ValueError(f"Unknown id(s) in manual hours: {', '.join(sorted(missing_ids))}")
    protect_references(services)
    return services


def enrich_place(p, services, rules):
    p["hours_status"] = "parsed" if p["opening_hours"] else "unknown"
    p["audience"] = p["referral_limit"] = ""
    if p["source"] != "arrels-guia":
        p["needs_appointment"] = appointment(p["hours_text"] + " " + p["notes"])
        p["needs"] = match_needs(p, rules)
        return

    ids = [p["id"], *p.get("aliases", [])]
    group = [services[i] for i in ids if i in services]
    p["needs"] = [key for key in rules if any(key in s["needs"] for s in group)]
    # The map represents the centre. The sheet always looks up the specific need.
    # If a service has a dedicated guide section, prefer it to a cross-reference.
    first = next((s for s in group if s["hours"] and (s["scoped"] or not p["needs"])), None)
    p["hours_status"] = first["status"] if first else "unknown"
    p["opening_hours"] = first["hours"] if first else ""
    primary = first or group[0]
    p["needs_appointment"] = primary["appointment"]
    audience = primary["access"]["audiences"]
    p["audience"] = next(iter(audience), "")
    p["referral_limit"] = primary["access"]["referral_limit"]
    default_access = {"audiences": [p["audience"]] if p["audience"] else [], "referral_limit": p["referral_limit"]}
    service_access = {}
    by_need = {}
    required = {}
    mixed = False
    for need in p["needs"]:
        scoped = [s for s in group if need in s["scoped"]]
        known = [s for s in scoped if s["hours"]]
        dedicated_cards = [s for s in scoped if s["category"] == need]
        per_schedule = {}
        if known:
            dedicated = [s for s in known if s["category"] == need]
            schedules = list(dict.fromkeys(s["hours"] for s in dedicated or known))
            # The schedule must be offered for this need. If another reference
            # for precisely these hours asks for booking, retain that advice.
            options = {hours: any(s["appointment"] for s in known if s["hours"] == hours)
                       for hours in schedules}
            for hours in schedules:
                primary_cards = [s for s in dedicated_cards if s["hours"] == hours]
                references = [s for s in known if s["hours"] == hours]
                # A cross-reference can establish times but cannot lift the
                # access conditions from the dedicated guide section.
                access = combine_access(primary_cards or references, need)
                if access != default_access:
                    per_schedule[hours] = access
            by_need[need] = schedules[0] if len(schedules) == 1 else schedules
            bookings = [hours for hours, needs_booking in options.items() if needs_booking]
            if bookings:
                required[need] = bookings
            mixed |= any(flag != p["needs_appointment"] for flag in options.values())
        unknown = [s for s in (dedicated_cards or scoped) if not s["hours"]]
        if unknown or not known:
            # A dated cross-reference may describe only an umbrella section;
            # for an undated need, retain that section's verified conditions.
            candidates = unknown or [s for s in group if need in s["needs"]]
            access = combine_access(candidates, need)
            if access != default_access or (known and per_schedule):
                per_schedule[""] = access
        if per_schedule:
            service_access[need] = per_schedule
    if service_access:
        p["service_access"] = service_access
    if any(by_need.get(need, "") != p["opening_hours"] for need in p["needs"]):
        p["need_hours"] = by_need
    if mixed:
        p["appointment_hours"] = required


def gap_rows(points, services):
    for feature in points:
        p = feature["properties"]
        if p["source"] != "arrels-guia":
            continue
        problems = []
        has_unknown_service = "need_hours" in p and any(n not in p["need_hours"] for n in p["needs"])
        if p["hours_status"] == "unknown" or has_unknown_service:
            problems.append("no_hours")
        if p["hours_status"] == "manual":
            problems.append("manual_hours")
        if not feature["geometry"]:
            problems.append("no_location")
        if p["geo_quality"] == "approx_street":
            problems.append("approx_location")
        # Staff audit covers every source service, including undated appointment-only ones.
        ids = [p["id"], *p.get("aliases", [])]
        if any(services[i]["appointment"] for i in ids if i in services):
            problems.append("needs_appointment")
        if problems:
            access = combine_access([services[i] for i in ids if i in services])
            yield {k: p[k] for k in ("id", "name", "address", "source_url")} | {"problems": problems, **access}
