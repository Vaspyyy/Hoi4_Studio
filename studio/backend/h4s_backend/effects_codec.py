"""Bidirectional Visual Effect Pills <-> Clausewitz script codec.

Parses HOI4 `completion_reward` blocks into structured visual pills for the
zero-code Inspector UI and serializes edits back to valid Clausewitz script
while preserving unrecognized/complex custom blocks losslessly byte-for-byte.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from hoi4 import effects as sdk_effects
from hoi4.syntax import Assignment, Block, Scalar, parse as parse_syntax, quote


@dataclass(frozen=True)
class FieldSchema:
    name: str
    label: str
    field_type: str  # "int" | "float" | "str" | "enum" | "bool"
    default: Any
    options: tuple[str, ...] = ()
    step: float | None = None
    placeholder: str = ""

    def to_dict(self) -> dict[str, Any]:
        return {
            "name": self.name,
            "label": self.label,
            "field_type": self.field_type,
            "default": self.default,
            "options": list(self.options),
            "step": self.step,
            "placeholder": self.placeholder,
        }


@dataclass(frozen=True)
class EffectTemplate:
    token: str
    label: str
    category: str
    description: str
    kind: str  # "scalar" | "block"
    fields: tuple[FieldSchema, ...]

    def to_dict(self) -> dict[str, Any]:
        return {
            "token": self.token,
            "label": self.label,
            "category": self.category,
            "description": self.description,
            "kind": self.kind,
            "fields": [f.to_dict() for f in self.fields],
        }


BUILDING_OPTIONS: tuple[str, ...] = (
    "industrial_complex",
    "arms_factory",
    "dockyard",
    "infrastructure",
    "air_base",
    "anti_air_building",
    "radar_station",
    "synthetic_refinery",
    "fuel_silo",
    "bunker",
    "coastal_bunker",
)

IDEOLOGY_OPTIONS: tuple[str, ...] = (
    "democratic",
    "communism",
    "fascism",
    "neutrality",
)

WARGOAL_OPTIONS: tuple[str, ...] = (
    "annex_everything",
    "take_state_focus",
    "puppet_wargoal_focus",
    "topple_government",
)


EFFECT_TEMPLATES: tuple[EffectTemplate, ...] = (
    # Politics
    EffectTemplate(
        token="add_political_power",
        label="Political Power",
        category="Politics",
        description="Add or subtract political power.",
        kind="scalar",
        fields=(FieldSchema("value", "Amount", "int", 100, step=10),),
    ),
    EffectTemplate(
        token="add_stability",
        label="Stability",
        category="Politics",
        description="Change national stability (e.g. 0.05 = +5%).",
        kind="scalar",
        fields=(FieldSchema("value", "Delta", "float", 0.05, step=0.05),),
    ),
    EffectTemplate(
        token="add_war_support",
        label="War Support",
        category="Politics",
        description="Change national war support (e.g. 0.10 = +10%).",
        kind="scalar",
        fields=(FieldSchema("value", "Delta", "float", 0.05, step=0.05),),
    ),
    EffectTemplate(
        token="add_popularity",
        label="Party Popularity",
        category="Politics",
        description="Shift ideology popularity.",
        kind="block",
        fields=(
            FieldSchema("ideology", "Ideology", "enum", "democratic", options=IDEOLOGY_OPTIONS),
            FieldSchema("popularity", "Delta", "float", 0.10, step=0.05),
        ),
    ),
    EffectTemplate(
        token="set_politics",
        label="Set Ruling Party",
        category="Politics",
        description="Change ruling party and election status.",
        kind="block",
        fields=(
            FieldSchema("ruling_party", "Ruling Party", "enum", "democratic", options=IDEOLOGY_OPTIONS),
            FieldSchema("elections_allowed", "Elections Allowed", "bool", True),
        ),
    ),
    # National Spirits
    EffectTemplate(
        token="add_ideas",
        label="Add National Spirit",
        category="Spirits",
        description="Grant an idea / national spirit ID.",
        kind="scalar",
        fields=(FieldSchema("value", "Idea ID", "str", "", placeholder="my_national_spirit"),),
    ),
    EffectTemplate(
        token="remove_ideas",
        label="Remove National Spirit",
        category="Spirits",
        description="Remove an active idea / national spirit.",
        kind="scalar",
        fields=(FieldSchema("value", "Idea ID", "str", "", placeholder="old_spirit"),),
    ),
    EffectTemplate(
        token="swap_ideas",
        label="Swap National Spirit",
        category="Spirits",
        description="Upgrade or replace one national spirit with another.",
        kind="block",
        fields=(
            FieldSchema("remove_idea", "Remove Idea", "str", "", placeholder="old_spirit"),
            FieldSchema("add_idea", "Add Idea", "str", "", placeholder="new_spirit"),
        ),
    ),
    EffectTemplate(
        token="add_timed_idea",
        label="Timed National Spirit",
        category="Spirits",
        description="Grant a national spirit for a fixed number of days.",
        kind="block",
        fields=(
            FieldSchema("idea", "Idea ID", "str", "", placeholder="timed_spirit"),
            FieldSchema("days", "Days", "int", 180, step=30),
        ),
    ),
    # Military
    EffectTemplate(
        token="add_manpower",
        label="Manpower",
        category="Military",
        description="Add manpower to the reserve pool.",
        kind="scalar",
        fields=(FieldSchema("value", "Manpower", "int", 25000, step=5000),),
    ),
    EffectTemplate(
        token="army_experience",
        label="Army XP",
        category="Military",
        description="Grant Army Experience.",
        kind="scalar",
        fields=(FieldSchema("value", "Amount", "int", 25, step=5),),
    ),
    EffectTemplate(
        token="navy_experience",
        label="Navy XP",
        category="Military",
        description="Grant Navy Experience.",
        kind="scalar",
        fields=(FieldSchema("value", "Amount", "int", 25, step=5),),
    ),
    EffectTemplate(
        token="air_experience",
        label="Air XP",
        category="Military",
        description="Grant Air Experience.",
        kind="scalar",
        fields=(FieldSchema("value", "Amount", "int", 25, step=5),),
    ),
    EffectTemplate(
        token="add_equipment_to_stockpile",
        label="Add Equipment",
        category="Military",
        description="Add equipment directly to stockpile.",
        kind="block",
        fields=(
            FieldSchema("type", "Equipment Type", "str", "infantry_equipment", placeholder="infantry_equipment"),
            FieldSchema("amount", "Amount", "int", 1000, step=250),
        ),
    ),
    # Industry & Research
    EffectTemplate(
        token="add_offsite_building",
        label="Offsite Factory",
        category="Industry",
        description="Add off-map civilian/military factories or dockyards.",
        kind="block",
        fields=(
            FieldSchema("type", "Building", "enum", "industrial_complex", options=("industrial_complex", "arms_factory", "dockyard")),
            FieldSchema("level", "Level", "int", 2, step=1),
        ),
    ),
    EffectTemplate(
        token="add_research_slot",
        label="Add Research Slot",
        category="Research",
        description="Increase research slots.",
        kind="scalar",
        fields=(FieldSchema("value", "Slots", "int", 1, step=1),),
    ),
    EffectTemplate(
        token="add_tech_bonus",
        label="Research Bonus",
        category="Research",
        description="Grant a technology research speed bonus.",
        kind="block",
        fields=(
            FieldSchema("name", "Bonus Loc Key", "str", "industrial_bonus", placeholder="industrial_bonus"),
            FieldSchema("category", "Tech Category", "str", "industry", placeholder="industry"),
            FieldSchema("bonus", "Bonus (0.5 = 50%)", "float", 0.5, step=0.25),
            FieldSchema("uses", "Uses", "int", 1, step=1),
        ),
    ),
    # Events & Diplomacy / War
    EffectTemplate(
        token="country_event",
        label="Fire Country Event",
        category="Events",
        description="Trigger a country event immediately or after a delay.",
        kind="block",
        fields=(
            FieldSchema("id", "Event ID", "str", "", placeholder="my_mod.1"),
            FieldSchema("days", "Delay (Days)", "int", 0, step=1),
        ),
    ),
    EffectTemplate(
        token="news_event",
        label="Fire News Event",
        category="Events",
        description="Trigger a global news event.",
        kind="block",
        fields=(
            FieldSchema("id", "Event ID", "str", "", placeholder="my_news.1"),
            FieldSchema("days", "Delay (Days)", "int", 0, step=1),
        ),
    ),
    EffectTemplate(
        token="create_wargoal",
        label="Create War Goal",
        category="War",
        description="Grant a war goal against a target country tag.",
        kind="block",
        fields=(
            FieldSchema("target", "Target Tag", "str", "FRA", placeholder="FRA"),
            FieldSchema("type", "War Goal Type", "enum", "annex_everything", options=WARGOAL_OPTIONS),
        ),
    ),
    EffectTemplate(
        token="declare_war_on",
        label="Declare War",
        category="War",
        description="Immediately declare war on a country tag.",
        kind="block",
        fields=(
            FieldSchema("target", "Target Tag", "str", "FRA", placeholder="FRA"),
            FieldSchema("type", "War Goal Type", "enum", "annex_everything", options=WARGOAL_OPTIONS),
        ),
    ),
    # Map / Territory
    EffectTemplate(
        token="transfer_state",
        label="Transfer State",
        category="Map",
        description="Transfer ownership & control of a state ID to this country.",
        kind="scalar",
        fields=(FieldSchema("value", "State ID", "int", 1, step=1),),
    ),
    EffectTemplate(
        token="add_state_core",
        label="Add State Core",
        category="Map",
        description="Add a core on a state ID for this country.",
        kind="scalar",
        fields=(FieldSchema("value", "State ID", "int", 1, step=1),),
    ),
    EffectTemplate(
        token="release",
        label="Release Country",
        category="Diplomacy",
        description="Release a country tag as independent.",
        kind="scalar",
        fields=(FieldSchema("value", "Country Tag", "str", "POL", placeholder="POL"),),
    ),
    EffectTemplate(
        token="release_puppet",
        label="Release Puppet",
        category="Diplomacy",
        description="Release a country tag as a puppet.",
        kind="scalar",
        fields=(FieldSchema("value", "Country Tag", "str", "POL", placeholder="POL"),),
    ),
    EffectTemplate(
        token="custom_effect_tooltip",
        label="Custom Tooltip",
        category="Meta",
        description="Display a localisation tooltip key to the player.",
        kind="scalar",
        fields=(FieldSchema("value", "Loc Key", "str", "", placeholder="my_tooltip_tt"),),
    ),
)

TEMPLATES_BY_TOKEN: dict[str, EffectTemplate] = {t.token: t for t in EFFECT_TEMPLATES}


def _coerce_field_value(schema: FieldSchema, raw_text: str) -> Any:
    text = raw_text.strip().strip('"')
    if schema.field_type == "int":
        try:
            return int(float(text))
        except ValueError:
            return schema.default
    if schema.field_type == "float":
        try:
            return float(text)
        except ValueError:
            return schema.default
    if schema.field_type == "bool":
        return text.lower() in {"yes", "true", "1"}
    return text


def _format_summary(template: EffectTemplate, params: dict[str, Any]) -> str:
    if template.kind == "scalar":
        val = params.get("value", "")
        if template.token in {"add_stability", "add_war_support"} and isinstance(val, (int, float)):
            sign = "+" if val >= 0 else ""
            return f"{sign}{val * 100:.0f}%"
        if template.token in {"add_political_power", "add_manpower", "army_experience", "navy_experience", "air_experience", "add_research_slot"} and isinstance(val, (int, float)):
            sign = "+" if val >= 0 else ""
            return f"{sign}{val:g}"
        return str(val)
    parts: list[str] = []
    for f in template.fields:
        val = params.get(f.name)
        if val is None or val == "" or (f.name == "days" and val == 0):
            continue
        if f.field_type == "bool":
            parts.append(f"{f.label}: {'Yes' if val else 'No'}")
        elif f.name in {"popularity", "bonus"} and isinstance(val, (int, float)):
            parts.append(f"{val * 100:+.0f}%")
        else:
            parts.append(str(val))
    return " · ".join(parts) if parts else "Configured"


def _format_tooltip_line(template: EffectTemplate, params: dict[str, Any]) -> dict[str, str]:
    """Generate an authentic human-readable HOI4-style tooltip line (zero raw script)."""
    tok = template.token
    if tok == "add_political_power":
        v = int(float(params.get("value", 0)))
        return {"tone": "pos" if v >= 0 else "neg", "text": f"Political Power: {v:+d}"}
    if tok == "add_stability":
        vf = float(params.get("value", 0)) * 100.0
        return {"tone": "pos" if vf >= 0 else "neg", "text": f"Base Stability: {vf:+.1f}%"}
    if tok == "add_war_support":
        vf = float(params.get("value", 0)) * 100.0
        return {"tone": "pos" if vf >= 0 else "neg", "text": f"Base War Support: {vf:+.1f}%"}
    if tok == "add_manpower":
        v = int(float(params.get("value", 0)))
        return {"tone": "pos" if v >= 0 else "neg", "text": f"Manpower: {v:+,d}"}
    if tok in {"army_experience", "navy_experience", "air_experience"}:
        v = int(float(params.get("value", 0)))
        kind = tok.split("_")[0].title()
        return {"tone": "pos" if v >= 0 else "neg", "text": f"{kind} Experience: {v:+d}"}
    if tok == "add_research_slot":
        v = int(float(params.get("value", 1)))
        return {"tone": "pos" if v >= 0 else "neg", "text": f"Gain {v:+d} Research Slot(s)"}
    if tok == "add_ideas":
        return {"tone": "pos", "text": f"Gain National Spirit: {params.get('value') or '?'}"}
    if tok == "remove_ideas":
        return {"tone": "warn", "text": f"Remove National Spirit: {params.get('value') or '?'}"}
    if tok == "swap_ideas":
        return {
            "tone": "pos",
            "text": f"Replace {params.get('remove_idea') or '?'} with {params.get('add_idea') or '?'}",
        }
    if tok == "add_timed_idea":
        return {
            "tone": "pos",
            "text": f"Gain {params.get('idea') or '?'} for {params.get('days', 180)} days",
        }
    if tok == "add_offsite_building":
        btype = str(params.get("type", "industrial_complex")).replace("_", " ").title()
        lvl = int(float(params.get("level", 1)))
        return {"tone": "pos" if lvl >= 0 else "neg", "text": f"Add {lvl:+d} Offsite {btype}"}
    if tok == "add_tech_bonus":
        bonus = float(params.get("bonus", 0.5)) * 100.0
        uses = int(float(params.get("uses", 1)))
        cat = str(params.get("category", "industry")).replace("_", " ").title()
        return {"tone": "pos", "text": f"{uses}× {bonus:.0f}% Research Bonus for {cat}"}
    if tok in {"country_event", "news_event"}:
        ev = params.get("id") or "?"
        days = int(float(params.get("days", 0) or 0))
        suffix = f" in {days} days" if days > 0 else " immediately"
        return {"tone": "info", "text": f"Triggers event '{ev}'{suffix}"}
    if tok == "create_wargoal":
        return {"tone": "warn", "text": f"Gain War Goal ({params.get('type', 'annex')}) vs {params.get('target', '?')}"}
    if tok == "declare_war_on":
        return {"tone": "neg", "text": f"Declares War on {params.get('target', '?')}"}
    if tok == "add_popularity":
        ideol = str(params.get("ideology", "democratic")).title()
        delta = float(params.get("popularity", 0)) * 100.0
        return {"tone": "info", "text": f"{ideol} Popularity: {delta:+.1f}%"}
    if tok == "transfer_state":
        return {"tone": "pos", "text": f"Becomes owner and controller of State #{params.get('value', '?')}"}
    if tok == "add_state_core":
        return {"tone": "pos", "text": f"Gains core on State #{params.get('value', '?')}"}
    return {"tone": "info", "text": f"{template.label}: {_format_summary(template, params)}"}


def parse_effect_pills(script: str | None) -> list[dict[str, Any]]:
    """Parse a Clausewitz effect block into editable pills + lossless custom cards."""
    if not script or not script.strip():
        return []
    doc = parse_syntax(script)
    pills: list[dict[str, Any]] = []

    for idx, item in enumerate(doc.root.items):
        if not isinstance(item, Assignment):
            raw_chunk = item.raw.strip()
            if raw_chunk:
                pills.append(
                    {
                        "id": f"pill-{idx}",
                        "kind": "custom_logic",
                        "token": "custom",
                        "label": "Custom Logic Block",
                        "category": "Custom",
                        "summary": f"{raw_chunk.count(chr(10)) + 1} lines",
                        "params": {},
                        "line_count": raw_chunk.count("\n") + 1,
                        "raw_opaque": raw_chunk,
                        "tooltip_line": {
                            "tone": "info",
                            "text": f"Custom Logic Effect ({raw_chunk.count(chr(10)) + 1} lines)",
                        },
                    }
                )
            continue

        key = item.key.value
        raw_chunk = item.raw.strip()
        line_count = raw_chunk.count("\n") + 1
        template = TEMPLATES_BY_TOKEN.get(key)

        if template is not None and template.kind == "scalar" and isinstance(item.value, Scalar):
            schema = template.fields[0]
            val = _coerce_field_value(schema, item.value.value)
            params = {"value": val}
            pills.append(
                {
                    "id": f"pill-{idx}",
                    "kind": "scalar",
                    "token": key,
                    "label": template.label,
                    "category": template.category,
                    "summary": _format_summary(template, params),
                    "params": params,
                    "line_count": 1,
                    "raw_opaque": None,
                    "tooltip_line": _format_tooltip_line(template, params),
                }
            )
            continue

        if template is not None and template.kind == "block" and isinstance(item.value, Block):
            # Only lift into an editable typed pill if every child assignment matches known schema keys
            known_keys = {f.name for f in template.fields}
            child_map: dict[str, str] = {}
            all_simple = True
            for child in item.value.items:
                if (
                    isinstance(child, Assignment)
                    and isinstance(child.value, Scalar)
                    and child.key.value in known_keys
                ):
                    child_map[child.key.value] = child.value.value
                else:
                    all_simple = False
                    break
            if all_simple and child_map:
                params = {
                    f.name: _coerce_field_value(f, child_map[f.name]) if f.name in child_map else f.default
                    for f in template.fields
                }
                pills.append(
                    {
                        "id": f"pill-{idx}",
                        "kind": "block",
                        "token": key,
                        "label": template.label,
                        "category": template.category,
                        "summary": _format_summary(template, params),
                        "params": params,
                        "line_count": line_count,
                        "raw_opaque": None,
                        "tooltip_line": _format_tooltip_line(template, params),
                    }
                )
                continue

        # Fallback: opaque lossless Custom Logic Block (for nested scopes, `if`, mod scripted effects, etc.)
        if isinstance(item.value, Block):
            summary = f"{len(item.value.items)} sub-rule(s)"
        elif isinstance(item.value, Scalar):
            summary = str(item.value.value)
        else:
            summary = item.value.raw.strip()
        human_label = f"State #{key}" if key.isdigit() else key.replace("_", " ").title()
        custom_category = (
            "Map"
            if key.isdigit()
            else "Logic"
            if key in {"if", "else", "else_if", "hidden_effect"}
            else "Custom"
        )
        pills.append(
            {
                "id": f"pill-{idx}",
                "kind": "custom_logic",
                "token": key,
                "label": human_label,
                "category": custom_category,
                "summary": summary,
                "params": {},
                "line_count": line_count,
                "raw_opaque": raw_chunk,
                "tooltip_line": {
                    "tone": "info",
                    "text": f"{human_label} ({summary})",
                },
            }
        )

    return pills


def _format_scalar(schema: FieldSchema, value: Any) -> str:
    if schema.field_type == "bool":
        return "yes" if bool(value) else "no"
    if schema.field_type == "int":
        return str(int(float(value)))
    if schema.field_type == "float":
        num = float(value)
        return f"{num:g}"
    text = str(value).strip()
    if not text:
        return quote("")
    if any(ch.isspace() or ch in '={}"#' for ch in text):
        return quote(text)
    return text


def serialize_effect_pills(pills: list[dict[str, Any]]) -> str:
    """Serialize visual pills back into clean Clausewitz effect statements.

    Custom logic blocks emit their exact preserved `raw_opaque` text untouched.
    """
    chunks: list[str] = []
    for pill in pills:
        kind = pill.get("kind")
        if kind == "custom_logic":
            raw = str(pill.get("raw_opaque") or "").strip()
            if raw:
                chunks.append(raw)
            continue

        token = str(pill.get("token") or "")
        params = dict(pill.get("params") or {})
        template = TEMPLATES_BY_TOKEN.get(token)
        if template is None:
            raw = str(pill.get("raw_opaque") or "").strip()
            if raw:
                chunks.append(raw)
            continue

        # Prefer SDK effect builders where available for canonical HOI4 formatting.
        if token == "country_event":
            ev_id = str(params.get("id") or "").strip()
            days = int(float(params.get("days") or 0))
            if ev_id:
                chunks.append(sdk_effects.schedule_country_event(ev_id, days=days))
            continue
        if token == "swap_ideas":
            old_id = str(params.get("remove_idea") or "").strip()
            new_id = str(params.get("add_idea") or "").strip()
            if old_id and new_id:
                chunks.append(sdk_effects.swap_idea(old_id, new_id))
            continue
        if token == "add_tech_bonus":
            name = str(params.get("name") or "tech_bonus").strip()
            cat = str(params.get("category") or "industry").strip()
            bonus = float(params.get("bonus") or 0.5)
            uses = int(float(params.get("uses") or 1))
            chunks.append(sdk_effects.add_tech_bonus(name, cat, uses=uses, bonus=bonus))
            continue
        if token == "create_wargoal":
            target = str(params.get("target") or "").strip().upper()
            wg_type = str(params.get("type") or "annex_everything").strip()
            if target:
                chunks.append(sdk_effects.create_wargoal(target, war_goal_type=wg_type))
            continue
        if token == "declare_war_on":
            target = str(params.get("target") or "").strip().upper()
            wg_type = str(params.get("type") or "annex_everything").strip()
            if target:
                chunks.append(sdk_effects.declare_war(target, war_goal_type=wg_type))
            continue

        if template.kind == "scalar":
            schema = template.fields[0]
            val = params.get("value", schema.default)
            chunks.append(f"{token} = {_format_scalar(schema, val)}")
        else:
            inner: list[str] = []
            for f in template.fields:
                val = params.get(f.name, f.default)
                if f.name == "days" and int(float(val or 0)) == 0:
                    continue
                if f.field_type == "str" and not str(val).strip():
                    continue
                inner.append(f"    {f.name} = {_format_scalar(f, val)}")
            if inner:
                chunks.append(f"{token} = {{\n" + "\n".join(inner) + "\n}")

    return "\n".join(chunks)


def get_effect_catalog() -> list[dict[str, Any]]:
    return [t.to_dict() for t in EFFECT_TEMPLATES]
