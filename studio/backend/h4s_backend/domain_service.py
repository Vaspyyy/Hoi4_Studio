"""Multi-domain HOI4 entity projection & zero-code visual mutations via hoi4-agent-sdk."""

from __future__ import annotations

from typing import Any

from hoi4 import Character, EventOption, Mod
from hoi4.characters import (
    AdvisorRole,
    ArmyCommanderRole,
    CountryLeaderRole,
    NavyLeaderRole,
)

from .effects_codec import parse_effect_pills, serialize_effect_pills
from .focus_service import IconResolver

# Curated HOI4 modifier catalog for visual National Spirit editing (zero raw script tokens).
MODIFIER_CATALOG: list[dict[str, Any]] = [
    {"key": "political_power_gain", "label": "Daily Political Power Gain", "category": "Politics", "kind": "flat", "step": 0.05, "default": 0.15, "good_positive": True},
    {"key": "political_power_factor", "label": "Political Power Gain %", "category": "Politics", "kind": "percent", "step": 0.05, "default": 0.1, "good_positive": True},
    {"key": "stability_factor", "label": "Stability", "category": "Politics", "kind": "percent", "step": 0.05, "default": 0.1, "good_positive": True},
    {"key": "stability_weekly", "label": "Weekly Stability", "category": "Politics", "kind": "percent", "step": 0.001, "default": 0.002, "good_positive": True},
    {"key": "war_support_factor", "label": "War Support", "category": "Politics", "kind": "percent", "step": 0.05, "default": 0.1, "good_positive": True},
    {"key": "war_support_weekly", "label": "Weekly War Support", "category": "Politics", "kind": "percent", "step": 0.001, "default": 0.002, "good_positive": True},
    {"key": "consumer_goods_factor", "label": "Consumer Goods Factories", "category": "Industry", "kind": "percent", "step": 0.05, "default": -0.05, "good_positive": False},
    {"key": "production_speed_buildings_factor", "label": "Construction Speed", "category": "Industry", "kind": "percent", "step": 0.05, "default": 0.1, "good_positive": True},
    {"key": "industrial_capacity_factory", "label": "Factory Output", "category": "Industry", "kind": "percent", "step": 0.05, "default": 0.1, "good_positive": True},
    {"key": "industrial_capacity_dockyard", "label": "Dockyard Output", "category": "Industry", "kind": "percent", "step": 0.05, "default": 0.1, "good_positive": True},
    {"key": "production_factory_max_efficiency_factor", "label": "Production Efficiency Cap", "category": "Industry", "kind": "percent", "step": 0.05, "default": 0.1, "good_positive": True},
    {"key": "production_factory_efficiency_gain_factor", "label": "Production Efficiency Growth", "category": "Industry", "kind": "percent", "step": 0.05, "default": 0.1, "good_positive": True},
    {"key": "local_resources_factor", "label": "Resource Gain Efficiency", "category": "Industry", "kind": "percent", "step": 0.05, "default": 0.1, "good_positive": True},
    {"key": "research_speed_factor", "label": "Research Speed", "category": "Research", "kind": "percent", "step": 0.05, "default": 0.05, "good_positive": True},
    {"key": "conscription", "label": "Recruitable Population", "category": "Military", "kind": "percent", "step": 0.005, "default": 0.02, "good_positive": True},
    {"key": "conscription_factor", "label": "Recruitable Population Factor", "category": "Military", "kind": "percent", "step": 0.05, "default": 0.1, "good_positive": True},
    {"key": "monthly_population", "label": "Monthly Population", "category": "Military", "kind": "percent", "step": 0.05, "default": 0.15, "good_positive": True},
    {"key": "army_attack_factor", "label": "Division Attack", "category": "Military", "kind": "percent", "step": 0.05, "default": 0.1, "good_positive": True},
    {"key": "army_defence_factor", "label": "Division Defense", "category": "Military", "kind": "percent", "step": 0.05, "default": 0.1, "good_positive": True},
    {"key": "army_org_factor", "label": "Division Organization", "category": "Military", "kind": "percent", "step": 0.05, "default": 0.1, "good_positive": True},
    {"key": "army_morale_factor", "label": "Division Recovery Rate", "category": "Military", "kind": "percent", "step": 0.05, "default": 0.1, "good_positive": True},
    {"key": "max_planning", "label": "Max Planning", "category": "Military", "kind": "percent", "step": 0.05, "default": 0.1, "good_positive": True},
    {"key": "planning_speed", "label": "Planning Speed", "category": "Military", "kind": "percent", "step": 0.05, "default": 0.1, "good_positive": True},
    {"key": "training_time_factor", "label": "Training Time", "category": "Military", "kind": "percent", "step": 0.05, "default": -0.1, "good_positive": False},
    {"key": "supply_consumption_factor", "label": "Supply Consumption", "category": "Military", "kind": "percent", "step": 0.05, "default": -0.1, "good_positive": False},
    {"key": "experience_gain_army", "label": "Daily Army Experience", "category": "Military", "kind": "flat", "step": 0.02, "default": 0.05, "good_positive": True},
    {"key": "justify_war_goal_time", "label": "Justify War Goal Time", "category": "Diplomacy", "kind": "percent", "step": 0.05, "default": -0.25, "good_positive": True},
    {"key": "trade_opinion_factor", "label": "Trade Deal Opinion Factor", "category": "Diplomacy", "kind": "percent", "step": 0.05, "default": 0.2, "good_positive": True},
]

_MODIFIER_BY_KEY: dict[str, dict[str, Any]] = {m["key"]: m for m in MODIFIER_CATALOG}

STATE_CATEGORIES: list[str] = [
    "wasteland",
    "enclave",
    "tiny_island",
    "small_island",
    "pastoral",
    "rural",
    "town",
    "large_town",
    "city",
    "large_city",
    "metropolis",
    "megalopolis",
]


def _loc_or(mod: Mod, key: str, fallback: str) -> str:
    if not key:
        return fallback
    val = mod.get_loc(key, default=None)
    return val if isinstance(val, str) and val.strip() else fallback


def _humanize_key(key: str) -> str:
    return key.replace("_", " ").strip().title()


def _format_modifier_entry(key: str, raw_val: Any) -> dict[str, Any]:
    meta = _MODIFIER_BY_KEY.get(key)
    label = meta["label"] if meta else _humanize_key(key)
    kind = meta["kind"] if meta else ("percent" if key.endswith("_factor") else "flat")
    good_pos = bool(meta["good_positive"]) if meta else True
    try:
        num = float(raw_val)
        is_num = True
    except (TypeError, ValueError):
        num = 0.0
        is_num = False

    if is_num:
        if kind == "percent":
            pct = num * 100.0
            display = f"{pct:+.1f}%" if abs(pct - round(pct)) > 0.05 else f"{pct:+.0f}%"
        else:
            display = f"{num:+.2f}" if abs(num - round(num)) > 0.005 else f"{num:+.0f}"
        tone = "pos" if (num > 0 and good_pos) or (num < 0 and not good_pos) else ("neg" if num != 0 else "info")
    else:
        display = str(raw_val)
        tone = "info"

    return {
        "key": key,
        "label": label,
        "value": num if is_num else raw_val,
        "kind": kind,
        "display": display,
        "tone": tone,
    }


def _to_float_or_none(val: Any) -> float | None:
    if val is None or val == "":
        return None
    try:
        return float(val)
    except (TypeError, ValueError):
        return None


def _to_int_or_none(val: Any) -> int | None:
    if val is None or val == "":
        return None
    try:
        return int(float(val))
    except (TypeError, ValueError):
        return None


# ── Mod Overview ───────────────────────────────────────────────────

OVERVIEW_DOMAINS: tuple[str, ...] = (
    "countries",
    "events",
    "ideas",
    "decisions",
    "characters",
    "states",
)


def empty_mod_overview() -> dict[str, Any]:
    """Return an empty overview shell with static catalogs for instant mod opening."""
    return {
        "countries": [],
        "events": [],
        "ideas": [],
        "decision_categories": [],
        "decisions": [],
        "characters": [],
        "states": [],
        "modifier_catalog": MODIFIER_CATALOG,
        "state_categories": STATE_CATEGORIES,
    }


def get_mod_overview(
    mod: Mod,
    icons: IconResolver,
    *,
    domains: list[str] | tuple[str, ...] | set[str] | None = None,
) -> dict[str, Any]:
    """Return lightweight semantic summaries across all (or selected) HOI4 mod domains."""
    wanted = set(OVERVIEW_DOMAINS) if domains is None else {str(d) for d in domains}
    result: dict[str, Any] = {}

    if "countries" in wanted:
        countries_out: list[dict[str, Any]] = []
        country_tags = mod.list_countries(include_vanilla=False)
        for idx, tag in enumerate(country_tags):
            try:
                c = mod.get_country(tag, include_vanilla=False)
            except Exception:  # noqa: BLE001
                continue
            display_name = (
                c.name
                or _loc_or(mod, f"{tag}_{c.ruling_party}", "")
                or _loc_or(mod, tag, tag)
            )
            countries_out.append(
                {
                    "tag": c.tag,
                    "name": display_name,
                    "color": list(c.color) if c.color else [140, 140, 140],
                    "ruling_party": c.ruling_party or "neutrality",
                    "capital": c.capital,
                    "flag_data_uri": icons.resolve_flag_data_uri(c.tag) if idx < 80 else None,
                }
            )
        result["countries"] = countries_out

    if "events" in wanted:
        events_out: list[dict[str, Any]] = []
        for eid in mod.list_events(include_vanilla=False):
            try:
                ev = mod.get_event(eid, include_vanilla=False)
            except Exception:  # noqa: BLE001
                continue
            title_text = _loc_or(mod, ev.title or f"{ev.id}.t", ev.title or ev.id)
            events_out.append(
                {
                    "id": ev.id,
                    "title": title_text,
                    "event_type": ev.event_type or "country_event",
                    "option_count": len(ev.options),
                    "is_triggered_only": bool(ev.is_triggered_only),
                }
            )
        result["events"] = events_out

    if "ideas" in wanted:
        ideas_out: list[dict[str, Any]] = []
        for idx, iid in enumerate(mod.list_ideas(include_vanilla=False)):
            try:
                idea = mod.get_idea(iid, include_vanilla=False)
            except Exception:  # noqa: BLE001
                continue
            ideas_out.append(
                {
                    "id": idea.id,
                    "name": _loc_or(mod, idea.id, _humanize_key(idea.id)),
                    "icon": idea.icon or "",
                    "icon_data_uri": (
                        icons.resolve_idea_icon_uri(idea.icon, max_size=40)
                        if idx < 80 and idea.icon
                        else None
                    ),
                    "category": idea.category or "country",
                    "modifier_count": len(idea.modifier or {}),
                }
            )
        result["ideas"] = ideas_out

    if "decisions" in wanted or "decision_categories" in wanted:
        categories_out: list[dict[str, Any]] = []
        for cid in mod.list_decision_categories(include_vanilla=False):
            try:
                cat = mod.get_decision_category(cid, include_vanilla=False)
            except Exception:  # noqa: BLE001
                continue
            categories_out.append(
                {
                    "id": cat.id,
                    "name": _loc_or(mod, cat.id, _humanize_key(cat.id)),
                    "icon": cat.icon or "",
                    "decision_count": len(cat.decisions),
                }
            )
        result["decision_categories"] = categories_out

        decisions_out: list[dict[str, Any]] = []
        for did in mod.list_decisions(include_vanilla=False):
            try:
                dec = mod.get_decision(did, include_vanilla=False)
            except Exception:  # noqa: BLE001
                continue
            decisions_out.append(
                {
                    "id": dec.id,
                    "name": _loc_or(mod, dec.id, _humanize_key(dec.id)),
                    "category": dec.category or "",
                    "cost": dec.cost,
                    "days_remove": dec.days_remove,
                }
            )
        result["decisions"] = decisions_out

    if "characters" in wanted:
        characters_out: list[dict[str, Any]] = []
        for idx, ch_id in enumerate(mod.list_characters(include_vanilla=False)):
            try:
                ch = mod.get_character(ch_id, include_vanilla=False)
            except Exception:  # noqa: BLE001
                continue
            portrait_ref = ""
            for p in ch.portraits:
                if p.large:
                    portrait_ref = p.large
                    break
            role_tags = [_role_kind_label(r) for r in ch.roles]
            characters_out.append(
                {
                    "id": ch.id,
                    "name": _loc_or(mod, ch.name or ch.id, ch.name or ch.id),
                    "country_tag": ch.country_tag or "",
                    "roles": role_tags,
                    "portrait_data_uri": (
                        icons.resolve_portrait_data_uri(portrait_ref, max_size=48)
                        if idx < 80 and portrait_ref
                        else None
                    ),
                }
            )
        result["characters"] = characters_out

    if "states" in wanted:
        states_out: list[dict[str, Any]] = []
        for idx, sid in enumerate(mod.list_states(include_vanilla=False)):
            try:
                st = mod.get_state(sid, include_vanilla=False)
            except Exception:  # noqa: BLE001
                continue
            states_out.append(
                {
                    "id": st.id,
                    "name": _loc_or(mod, st.name or f"STATE_{st.id}", st.name or f"State {st.id}"),
                    "owner": st.owner or "",
                    "owner_flag_uri": (
                        icons.resolve_flag_data_uri(st.owner) if idx < 80 and st.owner else None
                    ),
                    "manpower": _to_int_or_none(st.manpower) or 0,
                    "state_category": st.state_category or "rural",
                    "province_count": len(st.provinces or []),
                }
            )
        result["states"] = states_out

    if domains is None:
        result["modifier_catalog"] = MODIFIER_CATALOG
        result["state_categories"] = STATE_CATEGORIES
    return result


def _role_kind_label(role: Any) -> str:
    if isinstance(role, CountryLeaderRole):
        return "Leader"
    if isinstance(role, ArmyCommanderRole):
        return "Field Marshal" if str(getattr(role, "kind", "")) == "field_marshal" else "General"
    if isinstance(role, NavyLeaderRole):
        return "Admiral"
    if isinstance(role, AdvisorRole):
        return f"Advisor ({role.slot})" if role.slot else "Advisor"
    return type(role).__name__


# ── Countries ──────────────────────────────────────────────────────


def serialize_country(mod: Mod, tag: str, icons: IconResolver) -> dict[str, Any]:
    c = mod.get_country(tag.upper(), include_vanilla=True)
    ruling = c.ruling_party or "neutrality"
    display_name = (
        c.name
        or _loc_or(mod, f"{c.tag}_{ruling}", "")
        or _loc_or(mod, c.tag, c.tag)
    )
    adjective = (
        c.adjective
        or _loc_or(mod, f"{c.tag}_{ruling}_ADJ", "")
        or _loc_or(mod, f"{c.tag}_ADJ", display_name)
    )
    try:
        parties = list(mod.available_ruling_parties(include_vanilla=True))
    except Exception:  # noqa: BLE001
        parties = ["democratic", "fascism", "communism", "neutrality"]
    if not parties:
        parties = ["democratic", "fascism", "communism", "neutrality"]

    # Ensure popularities map covers major parties cleanly
    pops: dict[str, int] = {p: int(c.popularities.get(p, 0)) for p in parties}
    for k, v in (c.popularities or {}).items():
        if k not in pops:
            pops[k] = int(v)

    idea_items = [
        {
            "id": iid,
            "name": _loc_or(mod, iid, _humanize_key(iid)),
            "icon_data_uri": icons.resolve_idea_icon_uri(iid, max_size=36),
        }
        for iid in (c.ideas or [])
    ]

    return {
        "tag": c.tag,
        "name": display_name,
        "adjective": adjective,
        "color": list(c.color) if c.color else [140, 140, 140],
        "ruling_party": ruling,
        "elections_allowed": bool(c.elections_allowed),
        "popularities": pops,
        "capital": c.capital,
        "research_slots": c.research_slots if c.research_slots is not None else 3,
        "stability": _to_float_or_none(c.stability),
        "war_support": _to_float_or_none(c.war_support),
        "ideas": list(c.ideas or []),
        "idea_items": idea_items,
        "recruited_characters": list(c.recruited_characters or []),
        "leader_name": c.leader.name if c.leader else "",
        "leader_ideology": c.leader.ideology if c.leader else "",
        "flag_data_uri": icons.resolve_flag_data_uri(c.tag),
        "available_ruling_parties": parties,
        "is_in_mod": c.tag in set(mod.list_countries(include_vanilla=False)),
    }


def create_country_entity(mod: Mod, params: dict[str, Any], icons: IconResolver) -> dict[str, Any]:
    tag = str(params["tag"]).strip().upper()
    name = str(params["name"]).strip()
    if len(tag) != 3 or not tag.isalpha():
        raise ValueError("Country TAG must be 3 letters (e.g. BAV, ILY, LUX).")
    if not name:
        raise ValueError("Country name is required.")
    raw_color = params.get("color")
    color: tuple[int, int, int] | None = None
    if isinstance(raw_color, (list, tuple)) and len(raw_color) == 3:
        color = (int(raw_color[0]), int(raw_color[1]), int(raw_color[2]))
    ruling_party = str(params.get("ruling_party") or "neutrality").strip()
    capital = int(params.get("capital") or 1)
    leader_name = str(params.get("leader_name") or f"{name} Council").strip()

    mod.create_country(
        tag,
        name,
        adjective=str(params.get("adjective") or name).strip(),
        color=color,
        capital=capital,
        ruling_party=ruling_party,
        elections_allowed=bool(params.get("elections_allowed", ruling_party == "democratic")),
        leader_name=leader_name,
        research_slots=_to_int_or_none(params.get("research_slots")) or 3,
        stability=_to_float_or_none(params.get("stability")),
        war_support=_to_float_or_none(params.get("war_support")),
        overwrite_vanilla=bool(params.get("overwrite_vanilla", True)),
    )
    return serialize_country(mod, tag, icons)


def update_country_entity(mod: Mod, tag: str, params: dict[str, Any], icons: IconResolver) -> dict[str, Any]:
    fields: dict[str, Any] = {}
    if "name" in params:
        fields["name"] = str(params["name"])
    if "adjective" in params:
        fields["adjective"] = str(params["adjective"])
    if "color" in params and isinstance(params["color"], (list, tuple)) and len(params["color"]) == 3:
        fields["color"] = (int(params["color"][0]), int(params["color"][1]), int(params["color"][2]))
    if "ruling_party" in params:
        fields["ruling_party"] = str(params["ruling_party"])
    if "elections_allowed" in params:
        fields["elections_allowed"] = bool(params["elections_allowed"])
    if "popularities" in params and isinstance(params["popularities"], dict):
        fields["popularities"] = {str(k): int(v) for k, v in params["popularities"].items()}
    if "capital" in params and params["capital"] is not None:
        fields["capital"] = int(params["capital"])
    if "research_slots" in params and params["research_slots"] is not None:
        fields["research_slots"] = int(params["research_slots"])
    if "stability" in params:
        fields["stability"] = _to_float_or_none(params["stability"])
    if "war_support" in params:
        fields["war_support"] = _to_float_or_none(params["war_support"])
    if "ideas" in params and isinstance(params["ideas"], list):
        fields["ideas"] = [str(x) for x in params["ideas"] if str(x).strip()]
    if "leader_name" in params and str(params["leader_name"]).strip():
        fields["leader_name"] = str(params["leader_name"]).strip()

    if fields:
        mod.update_country(tag.upper(), **fields)
    return serialize_country(mod, tag.upper(), icons)


# ── Events ─────────────────────────────────────────────────────────


def serialize_event(mod: Mod, event_id: str, icons: IconResolver) -> dict[str, Any]:
    ev = mod.get_event(event_id, include_vanilla=True)
    title_key = ev.title or f"{ev.id}.t"
    desc_key = ev.description or f"{ev.id}.d"
    options_out: list[dict[str, Any]] = []
    for idx, opt in enumerate(ev.options):
        opt_key = opt.name or f"{ev.id}.{chr(97 + min(idx, 25))}"
        options_out.append(
            {
                "index": idx,
                "name_key": opt_key,
                "name_text": _loc_or(mod, opt_key, opt_key),
                "effect_pills": parse_effect_pills(opt.effect),
                "has_trigger": bool(opt.trigger),
            }
        )

    return {
        "id": ev.id,
        "event_type": ev.event_type or "country_event",
        "title_key": title_key,
        "title_text": _loc_or(mod, title_key, title_key),
        "desc_key": desc_key,
        "desc_text": _loc_or(mod, desc_key, ""),
        "picture": ev.picture or "GFX_report_event_generic",
        "picture_data_uri": icons.resolve_event_picture_uri(ev.picture or "", max_size=260),
        "is_triggered_only": bool(ev.is_triggered_only),
        "fire_only_once": bool(ev.fire_only_once),
        "options": options_out,
    }


def create_event_entity(mod: Mod, params: dict[str, Any], icons: IconResolver) -> dict[str, Any]:
    event_id = str(params["event_id"]).strip()
    if not event_id or "." not in event_id:
        raise ValueError("Event ID must use namespace.number format (e.g. mymod.1).")
    title_text = str(params.get("title") or "New Event").strip()
    desc_text = str(params.get("description") or "").strip()
    event_type = str(params.get("event_type") or "country_event").strip()
    picture = str(params.get("picture") or "GFX_report_event_generic_read_write").strip()
    is_triggered_only = bool(params.get("is_triggered_only", True))
    fire_only_once = bool(params.get("fire_only_once", False))

    title_key = f"{event_id}.t"
    desc_key = f"{event_id}.d"
    opt_key = f"{event_id}.a"

    mod.create_event(
        event_id,
        title=title_key,
        description=desc_key,
        event_type=event_type,
        picture=picture,
        is_triggered_only=is_triggered_only,
        fire_only_once=fire_only_once,
        options=[EventOption(name=opt_key, effect="add_political_power = 25")],
    )
    mod.set_loc(title_key, title_text)
    mod.set_loc(desc_key, desc_text or f"An important development occurs ({event_id}).")
    mod.set_loc(opt_key, "Understood.")
    return serialize_event(mod, event_id, icons)


def update_event_entity(mod: Mod, event_id: str, params: dict[str, Any], icons: IconResolver) -> dict[str, Any]:
    ev = mod.get_event(event_id, include_vanilla=True)
    fields: dict[str, Any] = {}
    if "event_type" in params:
        fields["event_type"] = str(params["event_type"])
    if "picture" in params:
        fields["picture"] = str(params["picture"])
    if "is_triggered_only" in params:
        fields["is_triggered_only"] = bool(params["is_triggered_only"])
    if "fire_only_once" in params:
        fields["fire_only_once"] = bool(params["fire_only_once"])

    title_key = ev.title or f"{ev.id}.t"
    desc_key = ev.description or f"{ev.id}.d"
    if "title_text" in params:
        if not ev.title:
            fields["title"] = title_key
        mod.set_loc(title_key, str(params["title_text"]))
    if "desc_text" in params:
        if not ev.description:
            fields["description"] = desc_key
        mod.set_loc(desc_key, str(params["desc_text"]))

    if fields:
        mod.update_event(event_id, **fields)
    return serialize_event(mod, event_id, icons)


def add_event_option_entity(mod: Mod, event_id: str, name_text: str, icons: IconResolver) -> dict[str, Any]:
    ev = mod.get_event(event_id, include_vanilla=True)
    idx = len(ev.options)
    letter = chr(97 + min(idx, 25))
    opt_key = f"{event_id}.{letter}"
    mod.add_event_option(event_id, EventOption(name=opt_key, effect=""))
    mod.set_loc(opt_key, name_text or f"Option {idx + 1}")
    return serialize_event(mod, event_id, icons)


def update_event_option_entity(
    mod: Mod,
    event_id: str,
    option_index: int,
    params: dict[str, Any],
    icons: IconResolver,
) -> dict[str, Any]:
    ev = mod.get_event(event_id, include_vanilla=True)
    if option_index < 0 or option_index >= len(ev.options):
        raise IndexError(f"Option index {option_index} out of range for {event_id}")
    opt = ev.options[option_index]
    opt_key = opt.name or f"{event_id}.{chr(97 + min(option_index, 25))}"

    fields: dict[str, Any] = {}
    if "name_text" in params:
        if not opt.name:
            fields["name"] = opt_key
        mod.set_loc(opt_key, str(params["name_text"]))
    if "effect_pills" in params:
        fields["effect"] = serialize_effect_pills(list(params["effect_pills"] or []))

    if fields:
        mod.update_event_option(event_id, option_index, **fields)
    return serialize_event(mod, event_id, icons)


# ── National Spirits / Ideas ───────────────────────────────────────


def serialize_idea(mod: Mod, idea_id: str, icons: IconResolver) -> dict[str, Any]:
    idea = mod.get_idea(idea_id, include_vanilla=True)
    modifiers = [_format_modifier_entry(k, v) for k, v in (idea.modifier or {}).items()]
    return {
        "id": idea.id,
        "name": _loc_or(mod, idea.id, _humanize_key(idea.id)),
        "description": _loc_or(mod, f"{idea.id}_desc", ""),
        "icon": idea.icon or "",
        "icon_data_uri": icons.resolve_idea_icon_uri(idea.icon or idea.id, max_size=64),
        "category": idea.category or "country",
        "removal_cost": _to_int_or_none(idea.removal_cost) if idea.removal_cost is not None else -1,
        "modifiers": modifiers,
    }


def create_idea_entity(mod: Mod, params: dict[str, Any], icons: IconResolver) -> dict[str, Any]:
    idea_id = str(params["idea_id"]).strip()
    if not idea_id:
        raise ValueError("Spirit ID is required.")
    name = str(params.get("name") or _humanize_key(idea_id)).strip()
    description = str(params.get("description") or "").strip()
    icon = str(params.get("icon") or "generic_political_support").strip()
    raw_mods = params.get("modifiers")
    modifier_dict: dict[str, str | int | float | bool] = {}
    if isinstance(raw_mods, dict):
        for k, v in raw_mods.items():
            modifier_dict[str(k)] = v
    else:
        modifier_dict["political_power_gain"] = 0.15

    mod.create_idea(idea_id, icon=icon, modifier=modifier_dict, removal_cost=-1)
    mod.set_loc(idea_id, name)
    if description:
        mod.set_loc(f"{idea_id}_desc", description)
    return serialize_idea(mod, idea_id, icons)


def update_idea_entity(mod: Mod, idea_id: str, params: dict[str, Any], icons: IconResolver) -> dict[str, Any]:
    fields: dict[str, Any] = {}
    if "icon" in params:
        fields["icon"] = str(params["icon"]).strip()
    if "removal_cost" in params and params["removal_cost"] is not None:
        fields["removal_cost"] = int(params["removal_cost"])
    if "modifiers" in params and isinstance(params["modifiers"], list):
        mod_dict: dict[str, str | int | float | bool] = {}
        for item in params["modifiers"]:
            if not isinstance(item, dict) or not item.get("key"):
                continue
            key = str(item["key"]).strip()
            val = item.get("value", 0)
            mod_dict[key] = val
        fields["modifier"] = mod_dict

    if "name" in params:
        mod.set_loc(idea_id, str(params["name"]))
    if "description" in params:
        mod.set_loc(f"{idea_id}_desc", str(params["description"]))
    if fields:
        mod.update_idea(idea_id, **fields)
    return serialize_idea(mod, idea_id, icons)


# ── Decisions ──────────────────────────────────────────────────────


def serialize_decision(mod: Mod, decision_id: str, icons: IconResolver) -> dict[str, Any]:
    dec = mod.get_decision(decision_id, include_vanilla=True)
    return {
        "id": dec.id,
        "name": _loc_or(mod, dec.id, _humanize_key(dec.id)),
        "description": _loc_or(mod, f"{dec.id}_desc", ""),
        "category": dec.category or "",
        "category_name": _loc_or(mod, dec.category or "", _humanize_key(dec.category or "")),
        "icon": dec.icon or "",
        "icon_data_uri": icons.resolve_data_uri(dec.icon or "", max_size=48),
        "cost": dec.cost if dec.cost is not None else 25,
        "days_remove": dec.days_remove,
        "days_re_enable": dec.days_re_enable,
        "fire_only_once": bool(dec.fire_only_once),
        "complete_effect_pills": parse_effect_pills(dec.complete_effect),
        "remove_effect_pills": parse_effect_pills(dec.remove_effect),
    }


def create_decision_entity(mod: Mod, params: dict[str, Any], icons: IconResolver) -> dict[str, Any]:
    decision_id = str(params["decision_id"]).strip()
    category_id = str(params.get("category_id") or "political_actions").strip()
    if not decision_id:
        raise ValueError("Decision ID is required.")
    if not category_id:
        raise ValueError("Category ID is required.")

    existing_cats = set(mod.list_decision_categories(include_vanilla=True))
    if category_id not in existing_cats:
        mod.create_decision_category(category_id, icon="generic_political_actions")
        mod.set_loc(category_id, _humanize_key(category_id))

    cost = _to_int_or_none(params.get("cost"))
    days_remove = _to_int_or_none(params.get("days_remove"))
    mod.create_decision(
        category_id,
        decision_id,
        icon=str(params.get("icon") or "generic_political_discourse"),
        cost=cost if cost is not None else 25,
        days_remove=days_remove,
        fire_only_once=bool(params.get("fire_only_once", False)),
        complete_effect="add_political_power = 25",
    )
    mod.set_loc(decision_id, str(params.get("name") or _humanize_key(decision_id)).strip())
    if params.get("description"):
        mod.set_loc(f"{decision_id}_desc", str(params["description"]).strip())
    return serialize_decision(mod, decision_id, icons)


def update_decision_entity(mod: Mod, decision_id: str, params: dict[str, Any], icons: IconResolver) -> dict[str, Any]:
    fields: dict[str, Any] = {}
    if "icon" in params:
        fields["icon"] = str(params["icon"])
    if "cost" in params:
        fields["cost"] = _to_int_or_none(params["cost"])
    if "days_remove" in params:
        fields["days_remove"] = _to_int_or_none(params["days_remove"])
    if "days_re_enable" in params:
        fields["days_re_enable"] = _to_int_or_none(params["days_re_enable"])
    if "fire_only_once" in params:
        fields["fire_only_once"] = bool(params["fire_only_once"])
    if "complete_effect_pills" in params:
        fields["complete_effect"] = serialize_effect_pills(list(params["complete_effect_pills"] or []))
    if "remove_effect_pills" in params:
        fields["remove_effect"] = serialize_effect_pills(list(params["remove_effect_pills"] or []))

    if "name" in params:
        mod.set_loc(decision_id, str(params["name"]))
    if "description" in params:
        mod.set_loc(f"{decision_id}_desc", str(params["description"]))
    if fields:
        mod.update_decision(decision_id, **fields)
    return serialize_decision(mod, decision_id, icons)


# ── Characters ─────────────────────────────────────────────────────


def serialize_character(mod: Mod, character_id: str, icons: IconResolver) -> dict[str, Any]:
    ch = mod.get_character(character_id, include_vanilla=True)
    portrait_ref = ""
    for p in ch.portraits:
        if p.large:
            portrait_ref = p.large
            break
    roles_out: list[dict[str, Any]] = []
    for role in ch.roles:
        if isinstance(role, CountryLeaderRole):
            roles_out.append(
                {
                    "type": "country_leader",
                    "label": "Country Leader",
                    "ideology": role.ideology,
                    "traits": list(role.traits or []),
                }
            )
        elif isinstance(role, ArmyCommanderRole):
            roles_out.append(
                {
                    "type": "army_commander",
                    "label": "Field Marshal" if str(role.kind) == "field_marshal" else "General",
                    "skill": role.skill,
                    "attack": role.attack_skill,
                    "defense": role.defense_skill,
                    "planning": role.planning_skill,
                    "logistics": role.logistics_skill,
                    "traits": list(role.traits or []),
                }
            )
        elif isinstance(role, NavyLeaderRole):
            roles_out.append(
                {
                    "type": "navy_leader",
                    "label": "Admiral",
                    "skill": role.skill,
                    "attack": role.attack_skill,
                    "defense": role.defense_skill,
                    "maneuvering": role.maneuvering_skill,
                    "coordination": role.coordination_skill,
                    "traits": list(role.traits or []),
                }
            )
        elif isinstance(role, AdvisorRole):
            roles_out.append(
                {
                    "type": "advisor",
                    "label": "Political Advisor",
                    "slot": role.slot,
                    "cost": role.cost,
                    "traits": list(role.traits or []),
                }
            )

    return {
        "id": ch.id,
        "name_key": ch.name or ch.id,
        "name": _loc_or(mod, ch.name or ch.id, ch.name or ch.id),
        "country_tag": ch.country_tag or "",
        "flag_data_uri": icons.resolve_flag_data_uri(ch.country_tag),
        "portrait_ref": portrait_ref,
        "portrait_data_uri": icons.resolve_portrait_data_uri(portrait_ref, max_size=140),
        "roles": roles_out,
    }


def create_character_entity(mod: Mod, params: dict[str, Any], icons: IconResolver) -> dict[str, Any]:
    tag = str(params["country_tag"]).strip().upper()
    character_id = str(params["character_id"]).strip()
    name = str(params.get("name") or _humanize_key(character_id)).strip()
    role_type = str(params.get("role_type") or "country_leader").strip()
    ideology = str(params.get("ideology") or "conservatism").strip()

    if len(tag) != 3:
        raise ValueError("Country TAG must be 3 letters.")
    if not character_id:
        raise ValueError("Character ID is required.")

    roles: list[Any] = []
    if role_type == "country_leader":
        roles.append(CountryLeaderRole(ideology=ideology))
    elif role_type == "general":
        roles.append(ArmyCommanderRole(kind="corps_commander", skill=2, attack_skill=2, defense_skill=2, planning_skill=2, logistics_skill=2))
    elif role_type == "advisor":
        roles.append(AdvisorRole(slot="political_advisor", cost=150))

    ch = Character(id=character_id, country_tag=tag, name=name, roles=roles)
    mod.create_character(tag, ch, recruit=True)
    return serialize_character(mod, character_id, icons)


def update_character_entity(mod: Mod, character_id: str, params: dict[str, Any], icons: IconResolver) -> dict[str, Any]:
    ch = mod.get_character(character_id, include_vanilla=True)
    if "name" in params:
        new_name = str(params["name"]).strip()
        if ch.name and mod.get_loc(ch.name, default=None) is not None:
            mod.set_loc(ch.name, new_name)
        else:
            mod.update_character(character_id, name=new_name)
    return serialize_character(mod, character_id, icons)


# ── States ─────────────────────────────────────────────────────────


def serialize_state(mod: Mod, state_id: int, icons: IconResolver) -> dict[str, Any]:
    st = mod.get_state(state_id, include_vanilla=True)
    mod_state_ids = set(mod.list_states(include_vanilla=False))
    return {
        "id": st.id,
        "name_key": st.name or f"STATE_{st.id}",
        "name": _loc_or(mod, st.name or f"STATE_{st.id}", st.name or f"State {st.id}"),
        "owner": st.owner or "",
        "owner_flag_uri": icons.resolve_flag_data_uri(st.owner) if st.owner else None,
        "cores": list(st.cores or []),
        "manpower": _to_int_or_none(st.manpower) or 0,
        "state_category": st.state_category or "rural",
        "province_count": len(st.provinces or []),
        "impassable": bool(st.impassable),
        "is_demilitarized_zone": bool(st.is_demilitarized_zone),
        "resources": {str(k): _to_int_or_none(v) or 0 for k, v in (st.resources or {}).items()},
        "is_mod_overridden": st.id in mod_state_ids,
    }


def update_state_entity(mod: Mod, state_id: int, params: dict[str, Any], icons: IconResolver) -> dict[str, Any]:
    if "owner" in params and str(params["owner"]).strip():
        owner_tag = str(params["owner"]).strip().upper()
        add_core = bool(params.get("add_core", False))
        mod.set_state_owner(state_id, owner_tag, add_core=add_core)

    add_cores = [str(c).strip().upper() for c in (params.get("add_cores") or []) if str(c).strip()]
    remove_cores = [str(c).strip().upper() for c in (params.get("remove_cores") or []) if str(c).strip()]

    fields: dict[str, Any] = {}
    if "manpower" in params and params["manpower"] is not None:
        fields["manpower"] = int(params["manpower"])
    if "state_category" in params and str(params["state_category"]).strip():
        fields["state_category"] = str(params["state_category"]).strip()
    if "is_demilitarized_zone" in params:
        fields["is_demilitarized_zone"] = bool(params["is_demilitarized_zone"])
    if "impassable" in params:
        fields["impassable"] = bool(params["impassable"])

    if fields or add_cores or remove_cores:
        mod.update_state(state_id, add_cores=add_cores, remove_cores=remove_cores, **fields)
    return serialize_state(mod, state_id, icons)
