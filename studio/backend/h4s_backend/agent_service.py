"""Scoped Contextual AI Agent producing validated multi-domain Ghost Previews.

Supports subscription-backed local CLIs (no API key needed!) AND BYOK APIs:
  - Claude Code CLI (`claude -p`) — uses your Claude Pro/Max subscription
  - OpenAI Codex CLI (`codex exec`) — uses your ChatGPT Plus/Pro / Codex subscription
  - Google Gemini CLI (`gemini -p`) — uses your Google / Gemini subscription
  - OpenCode CLI (`opencode run`) — uses your configured OpenCode subscription/provider
  - BYOK OpenAI-compatible HTTP endpoints (OpenAI, DeepSeek, OpenRouter, Ollama, vLLM)
  - BYOK Anthropic Messages API & Google Gemini API
  - Built-in deterministic offline planner

Emits structured multi-domain SDK operations: Focuses, Focus Updates/Rewards,
Country & World News Events (with full lore & branching options), National Spirits,
Decisions, and Characters. Every proposal is dry-run inside `mod.transaction(save=False)`
and validated with `mod.validate_effect()` + `assert_no_visual_overlap()` before returning.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import tempfile
import urllib.error
import urllib.request
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from hoi4 import Character, EventOption, Focus, Mod
from hoi4.characters import AdvisorRole, ArmyCommanderRole, CountryLeaderRole
from hoi4.focus_layout import resolve_focus_positions

from .commands import (
    CommandEntry,
    make_compound_command,
    make_create_focus_command,
    make_toggle_mutually_exclusive_command,
    make_update_focus_fields_command,
    make_update_focus_loc_command,
)
from .effects_codec import (
    get_effect_catalog,
    parse_effect_pills,
    serialize_effect_pills,
)

CLI_PROVIDERS = {"t3_code", "claude_cli", "codex_cli", "gemini_cli", "opencode_cli"}

CLI_SEARCH_DIRS = (
    Path.home() / ".npm-global/bin",
    Path.home() / ".local/bin",
    Path.home() / ".cargo/bin",
    Path("/usr/local/bin"),
    Path("/usr/bin"),
)

CLI_PROVIDER_SPECS: tuple[tuple[str, str, str, str], ...] = (
    (
        "t3_code",
        "T3 Code (All Subscriptions)",
        "t3",
        "Routes through your running T3 Code server — Antigravity (Gemini 4 Neon / Carbon / Hydrogen), Claude 5.5, Codex (GPT-6.2 / 6.1), and OpenCode with zero API keys.",
    ),
    (
        "claude_cli",
        "Claude Code (Direct CLI)",
        "claude",
        "Uses your logged-in Claude Pro/Max subscription via official `claude -p`.",
    ),
    (
        "codex_cli",
        "OpenAI Codex (Direct CLI)",
        "codex",
        "Uses your logged-in ChatGPT Plus/Pro subscription via official `codex exec`.",
    ),
    (
        "opencode_cli",
        "OpenCode (Direct CLI)",
        "opencode",
        "Uses your configured OpenCode CLI provider via official `opencode run`.",
    ),
    (
        "gemini_cli",
        "Gemini CLI (Direct CLI)",
        "gemini",
        "Uses your standalone `gemini` CLI.",
    ),
)

T3_WORKSPACE_DIR = Path.home() / ".config/hoi4-modding-studio/t3-workspace"
_T3_WORKSPACE_READY = False


def resolve_cli_binary(binary_name: str) -> str | None:
    """Locate an installed CLI binary on PATH or standard user bin directories."""
    found = shutil.which(binary_name)
    if found:
        return found
    for directory in CLI_SEARCH_DIRS:
        candidate = directory / binary_name
        if candidate.is_file() and os.access(candidate, os.X_OK):
            return str(candidate)
    return None


def detect_cli_providers() -> list[dict[str, Any]]:
    """Return installed subscription-backed CLI providers available on this machine."""
    out: list[dict[str, Any]] = []
    for provider_id, label, binary, hint in CLI_PROVIDER_SPECS:
        resolved = resolve_cli_binary(binary)
        out.append(
            {
                "id": provider_id,
                "label": label,
                "binary": binary,
                "path": resolved,
                "available": resolved is not None,
                "hint": hint,
            }
        )
    return out


_MODEL_CATALOG_CACHE: dict[str, list[dict[str, str]]] | None = None


def _read_codex_default_model() -> str:
    cfg = Path.home() / ".codex/config.toml"
    if not cfg.is_file():
        return ""
    try:
        for line in cfg.read_text(encoding="utf-8", errors="replace").splitlines()[:60]:
            m = re.match(r'^\s*model\s*=\s*"([^"]+)"', line)
            if m:
                return m.group(1).strip()
    except OSError:
        pass
    return ""


def _read_claude_default_model() -> str:
    cfg = Path.home() / ".claude/settings.json"
    if not cfg.is_file():
        return ""
    try:
        data = json.loads(cfg.read_text(encoding="utf-8", errors="replace"))
        if isinstance(data, dict):
            raw_model = data.get("model")
            if isinstance(raw_model, str):
                return raw_model.strip()
    except (OSError, json.JSONDecodeError):
        pass
    return ""


def _query_opencode_models() -> list[str]:
    binary = resolve_cli_binary("opencode")
    if not binary:
        return []
    try:
        proc = subprocess.run(
            [binary, "models"],
            capture_output=True,
            text=True,
            cwd=tempfile.gettempdir(),
            timeout=6,
            check=False,
        )
        if proc.returncode != 0:
            return []
        return [
            line.strip()
            for line in proc.stdout.splitlines()
            if "/" in line.strip() and not line.strip().startswith(">")
        ]
    except Exception:  # noqa: BLE001
        return []


def discover_provider_models(*, refresh: bool = False) -> dict[str, list[dict[str, str]]]:
    """Discover real, up-to-date models for each subscription CLI & API provider."""
    global _MODEL_CATALOG_CACHE
    if _MODEL_CATALOG_CACHE is not None and not refresh:
        return _MODEL_CATALOG_CACHE

    opencode_all = _query_opencode_models()

    # 1. OpenAI Codex CLI (reads ~/.codex/config.toml default + ~/.codex/models_cache.json)
    codex_default = _read_codex_default_model()
    codex_models: list[dict[str, str]] = [
        {
            "id": "",
            "label": f"Subscription Default ({codex_default})" if codex_default else "Subscription Default",
        }
    ]
    codex_seen: set[str] = {""}
    codex_cache = Path.home() / ".codex/models_cache.json"
    if codex_cache.is_file():
        try:
            raw = json.loads(codex_cache.read_text(encoding="utf-8", errors="replace"))
            entries = [
                m
                for m in (raw.get("models") or [])
                if isinstance(m, dict) and m.get("slug") and m.get("visibility") == "list"
            ]
            entries.sort(key=lambda m: int(m.get("priority", 999)))
            for m in entries:
                slug = str(m["slug"]).strip()
                if slug in codex_seen:
                    continue
                codex_seen.add(slug)
                disp = str(m.get("display_name") or slug).strip()
                codex_models.append({"id": slug, "label": f"{disp} ({slug})" if disp.lower() != slug.lower() else slug})
        except (OSError, json.JSONDecodeError):
            pass
    if codex_default and codex_default not in codex_seen:
        codex_seen.add(codex_default)
        codex_models.append({"id": codex_default, "label": codex_default})

    # 2. Claude Code CLI (reads ~/.claude/settings.json default + official aliases + latest Anthropic slugs)
    claude_default = _read_claude_default_model()
    claude_models: list[dict[str, str]] = [
        {
            "id": "",
            "label": f"Subscription Default ({claude_default})" if claude_default else "Subscription Default",
        },
        {"id": "opus", "label": "Opus (latest alias)"},
        {"id": "sonnet", "label": "Sonnet (latest alias)"},
        {"id": "haiku", "label": "Haiku (fast alias)"},
    ]
    claude_seen: set[str] = {"", "opus", "sonnet", "haiku"}
    for full_id in opencode_all:
        if full_id.startswith("anthropic/"):
            short = full_id.split("/", 1)[1]
            if short not in claude_seen:
                claude_seen.add(short)
                claude_models.append({"id": short, "label": short})

    # 3. OpenCode CLI (direct live list from `opencode models`)
    opencode_models: list[dict[str, str]] = [{"id": "", "label": "OpenCode Default"}]
    for full_id in opencode_all:
        opencode_models.append({"id": full_id, "label": full_id})

    # 4. Gemini CLI
    gemini_cli_models: list[dict[str, str]] = [
        {"id": "", "label": "Subscription Default"},
        {"id": "gemini-3-pro", "label": "gemini-3-pro"},
        {"id": "gemini-3-flash", "label": "gemini-3-flash"},
        {"id": "gemini-2.5-pro", "label": "gemini-2.5-pro"},
        {"id": "gemini-2.5-flash", "label": "gemini-2.5-flash"},
    ]

    # 5. T3 Code unified catalog (Antigravity Gemini 4 + Claude 5.5 + Codex GPT-6.x + OpenCode)
    t3_models: list[dict[str, str]] = [
        {"id": "antigravity::gemini-4-neon", "label": "Gemini 4 Neon", "group": "Antigravity"},
        {"id": "antigravity::gemini-4-carbon", "label": "Gemini 4 Carbon", "group": "Antigravity"},
        {"id": "antigravity::gemini-4-hydrogen", "label": "Gemini 4 Hydrogen", "group": "Antigravity"},
        {"id": "antigravity::claude-opus-5-5", "label": "Claude Opus 5.5 (Antigravity)", "group": "Antigravity"},
        {"id": "antigravity::claude-sonnet-5-5", "label": "Claude Sonnet 5.5 (Antigravity)", "group": "Antigravity"},
        {"id": "claudeAgent::claude-opus-5-5", "label": "Claude Opus 5.5", "group": "Claude"},
        {"id": "claudeAgent::claude-sonnet-5-5", "label": "Claude Sonnet 5.5", "group": "Claude"},
        {"id": "claudeAgent::claude-fable-5-2", "label": "Claude Fable 5.2", "group": "Claude"},
        {"id": "claudeAgent::claude-haiku-5-5", "label": "Claude Haiku 5.5", "group": "Claude"},
    ]
    for cm in codex_models:
        if cm["id"]:
            t3_models.append(
                {
                    "id": f"codex::{cm['id']}",
                    "label": cm["label"],
                    "group": "Codex",
                }
            )
    if not any(m.get("group") == "Codex" for m in t3_models):
        t3_models.extend(
            [
                {"id": "codex::gpt-6.2-sol", "label": "GPT-6.2-Sol", "group": "Codex"},
                {"id": "codex::gpt-6.2-astra", "label": "GPT-6.2-Astra", "group": "Codex"},
                {"id": "codex::gpt-6.1-terra", "label": "GPT-6.1 Terra", "group": "Codex"},
            ]
        )
    for full_id in opencode_all[:30]:
        t3_models.append(
            {
                "id": f"opencode::{full_id}",
                "label": full_id,
                "group": "OpenCode",
            }
        )

    # 6. BYOK HTTP providers (derived from discovered models + sensible modern options)
    openai_api_models = [m for m in codex_models if m["id"]] or [
        {"id": "gpt-6.2-sol", "label": "gpt-6.2-sol"},
        {"id": "gpt-6.1-terra", "label": "gpt-6.1-terra"},
        {"id": "deepseek-chat", "label": "deepseek-chat"},
        {"id": "deepseek-reasoner", "label": "deepseek-reasoner"},
    ]
    anthropic_api_models = [m for m in claude_models if m["id"] and m["id"] not in {"opus", "sonnet", "haiku"}] or [
        {"id": "claude-opus-5-5", "label": "claude-opus-5-5"},
        {"id": "claude-sonnet-5-5", "label": "claude-sonnet-5-5"},
    ]
    gemini_api_models = [m for m in gemini_cli_models if m["id"]]

    _MODEL_CATALOG_CACHE = {
        "t3_code": t3_models,
        "claude_cli": claude_models,
        "codex_cli": codex_models,
        "opencode_cli": opencode_models,
        "gemini_cli": gemini_cli_models,
        "openai_compatible": openai_api_models,
        "anthropic": anthropic_api_models,
        "gemini": gemini_api_models,
    }
    return _MODEL_CATALOG_CACHE


def _parse_t3_target(model_spec: str) -> tuple[str, str]:
    clean = model_spec.strip()
    if "::" in clean:
        prov, slug = clean.split("::", 1)
        if prov.strip() and slug.strip():
            return prov.strip(), slug.strip()
    if clean:
        return "antigravity", clean
    return "antigravity", "gemini-4-neon"


def _ensure_t3_workspace(t3_binary: str) -> Path:
    """Ensure a clean isolated git directory is registered as a T3 Code project."""
    global _T3_WORKSPACE_READY
    T3_WORKSPACE_DIR.mkdir(parents=True, exist_ok=True)
    if not (T3_WORKSPACE_DIR / ".git").exists():
        subprocess.run(
            ["git", "init", "-q"],
            cwd=str(T3_WORKSPACE_DIR),
            capture_output=True,
            text=True,
            timeout=10,
            check=False,
        )
        subprocess.run(
            ["git", "config", "user.name", "H4S Studio"],
            cwd=str(T3_WORKSPACE_DIR),
            capture_output=True,
            text=True,
            timeout=10,
            check=False,
        )
        subprocess.run(
            ["git", "config", "user.email", "h4s@local"],
            cwd=str(T3_WORKSPACE_DIR),
            capture_output=True,
            text=True,
            timeout=10,
            check=False,
        )
        subprocess.run(
            ["git", "commit", "--allow-empty", "-m", "init", "-q"],
            cwd=str(T3_WORKSPACE_DIR),
            capture_output=True,
            text=True,
            timeout=10,
            check=False,
        )
    if not _T3_WORKSPACE_READY:
        subprocess.run(
            [t3_binary, "project", "add", "--title", "HOI4 Studio AI", str(T3_WORKSPACE_DIR)],
            capture_output=True,
            text=True,
            timeout=15,
            check=False,
        )
        _T3_WORKSPACE_READY = True
    return T3_WORKSPACE_DIR


def _run_t3_thread(
    config: AgentConfig,
    message: str,
    *,
    title: str,
    thread_id: str | None = None,
) -> tuple[str, str]:
    """Invoke the user's running T3 Code server via official `t3 thread start|send --wait --json`."""
    binary = resolve_cli_binary("t3")
    if not binary:
        raise RuntimeError("T3 Code CLI (`t3`) was not found on PATH.")
    ws_dir = _ensure_t3_workspace(binary)

    if thread_id:
        cmd = [binary, "thread", "send", "--wait", "--json", thread_id, "-"]
    else:
        prov, slug = _parse_t3_target(config.model)
        cmd = [
            binary,
            "thread",
            "start",
            "--provider",
            prov,
            "--model",
            slug,
            "--title",
            title[:72],
            "--wait",
            "--json",
            str(ws_dir),
            "-",
        ]

    proc = subprocess.run(
        cmd,
        input=message,
        capture_output=True,
        text=True,
        cwd=str(ws_dir),
        timeout=180,
        check=False,
    )
    raw = (proc.stdout or "").strip()
    if proc.returncode != 0:
        err = (proc.stderr or raw).strip()[:320]
        raise RuntimeError(f"T3 Code exited {proc.returncode}: {err}")

    data = _extract_json_object(raw)
    if data.get("error"):
        raise RuntimeError(f"T3 Code error: {data['error']}")
    reply = str(data.get("reply") or "").strip()
    out_thread_id = str(data.get("threadId") or thread_id or "")
    if not reply:
        raise RuntimeError(f"T3 Code returned an empty reply (status={data.get('status')}).")
    return reply, out_thread_id


SYSTEM_PROMPT = """You are the HOI4 Modding Studio 2.0 Mod Implementation Agent.
Users NEVER edit raw Clausewitz script files. You take any modding request — or brainstorm notes pasted from the Creative Companion — and emit ONLY a strict JSON object describing structured, multi-domain HOI4 operations across the entire mod.

CRITICAL CROSS-DOMAIN COHERENCE RULES:
1. Whenever a focus reward triggers a new event (`country_event` or `news_event`) that does NOT already exist in `workspace_context.existing_events`, you MUST ALSO emit a `create_event` operation in the SAME `operations` array with:
   - a compelling, atmospheric HOI4 headline (`title`),
   - rich multi-sentence historical/alt-history lore (`description`, 2-4 vivid sentences matching the user's premise!),
   - `is_triggered_only: true`,
   - and 1 to 3 meaningful `options`, each with flavorful button text and appropriate visual `effect_pills`.
   NEVER leave a dangling `country_event` ID like `lux.1` without creating the full event + lore!
2. Whenever a focus reward grants a new National Spirit (`add_ideas`) that does NOT already exist in `workspace_context.existing_ideas`, you MUST ALSO emit a `create_idea` operation with display name, flavor description, icon, and balanced HOI4 modifiers.
3. You can build across ALL domains in one batch: `create_country`, `create_focus_tree`, `add_focus`, `update_focus`, `add_effect_pills`, `set_mutually_exclusive`, `create_event`, `create_idea`, `create_decision`, `create_character`, and `set_state_owner`.
   - If the mod has no focus tree yet (or needs a new tree for a country), emit `create_focus_tree` BEFORE `add_focus` ops (and pass `"tree_id"` on `add_focus`).
   - If the user says "the reward should be ..." on a selected focus, use `update_focus` with `reward_pills`.
4. Use ONLY valid `reward_pills` / `effect_pills` matching `workspace_context.effect_tokens` (exact `kind`, `token`, and `params` field names).
5. Never collide with existing focus `(x, y)` coordinates when adding focuses. Prefer real vanilla `GFX_goal_*` / `GFX_report_event_*` / idea icon names.

Output JSON schema (return ONLY a raw JSON object — no markdown fences, no commentary outside JSON):
{
  "explanation": "Concise 1-sentence human summary of everything created/updated",
  "operations": [
    {
      "op": "create_country",
      "tag": "BAV",
      "name": "Kingdom of Bavaria",
      "ruling_party": "neutrality",
      "color": [44, 128, 198],
      "capital": 52,
      "leader_name": "Rupprecht von Wittelsbach"
    },
    {
      "op": "create_focus_tree",
      "tree_id": "bav_focus",
      "country_tag": "BAV"
    },
    {
      "op": "create_event",
      "event_id": "lux.1",
      "title": "The Shadow of the Vianden Road",
      "description": "Two to four atmospheric sentences of HOI4 lore explaining the story in full...",
      "event_type": "country_event",
      "picture": "GFX_report_event_generic_read_write",
      "is_triggered_only": true,
      "fire_only_once": true,
      "options": [
        {
          "name": "Let his legend echo through the Duchy.",
          "effect_pills": [
            {"kind": "scalar", "token": "add_war_support", "params": {"value": 0.05}}
          ]
        },
        {
          "name": "Bury the files before the press catches wind.",
          "effect_pills": [
            {"kind": "scalar", "token": "add_stability", "params": {"value": 0.05}}
          ]
        }
      ]
    },
    {
      "op": "update_focus",
      "tree_id": "optional_tree_id",
      "focus_id": "SELECTED_FOCUS_ID",
      "title": "Optional updated title",
      "description": "Optional updated flavor description",
      "reward_pills": [
        {"kind": "block", "token": "country_event", "params": {"id": "lux.1", "days": 1}}
      ]
    },
    {
      "op": "add_focus",
      "tree_id": "optional_tree_id",
      "id": "TAG_focus_id_snake_case",
      "title": "Human Display Title",
      "description": "1-2 sentence flavor description",
      "x": 0,
      "y": 1,
      "cost": 10,
      "icon": "GFX_goal_generic_construct_civ_factory",
      "prerequisites": [["ANCHOR_FOCUS_ID"]],
      "reward_pills": [
        {"kind": "scalar", "token": "add_political_power", "params": {"value": 100}}
      ]
    },
    {
      "op": "add_effect_pills",
      "tree_id": "optional_tree_id",
      "focus_id": "EXISTING_FOCUS_ID",
      "reward_pills": [
        {"kind": "scalar", "token": "add_stability", "params": {"value": 0.05}}
      ]
    },
    {
      "op": "set_mutually_exclusive",
      "tree_id": "optional_tree_id",
      "focus_a": "ID_A",
      "focus_b": "ID_B"
    },
    {
      "op": "create_idea",
      "idea_id": "lux_iron_discipline",
      "name": "Iron Discipline",
      "description": "Atmospheric spirit flavor text.",
      "icon": "generic_infantry_bonus",
      "modifiers": {"army_org_factor": 0.1, "stability_factor": 0.05}
    },
    {
      "op": "create_decision",
      "category_id": "political_actions",
      "decision_id": "lux_rally_volunteers",
      "name": "Rally Volunteers",
      "description": "Decision description.",
      "cost": 25,
      "days_remove": 30,
      "fire_only_once": false,
      "complete_effect_pills": [
        {"kind": "scalar", "token": "add_manpower", "params": {"value": 10000}}
      ]
    },
    {
      "op": "create_character",
      "country_tag": "LUX",
      "character_id": "LUX_jean_dupont",
      "name": "Jean Dupont",
      "role_type": "general",
      "ideology": "conservatism"
    },
    {
      "op": "set_state_owner",
      "state_id": 52,
      "tag": "BAV",
      "add_core": true
    }
  ]
}
"""


@dataclass
class AgentConfig:
    # "offline" | "claude_cli" | "codex_cli" | "gemini_cli" | "opencode_cli"
    # | "openai_compatible" | "anthropic" | "gemini"
    provider: str = "offline"
    api_key: str = ""
    base_url: str = "https://api.openai.com/v1"
    model: str = ""

    def to_public_dict(self) -> dict[str, Any]:
        return {
            "provider": self.provider,
            "has_api_key": bool(self.api_key),
            "base_url": self.base_url,
            "model": self.model,
            "cli_providers": detect_cli_providers(),
            "available_models": discover_provider_models(),
        }


@dataclass
class StagedProposal:
    proposal_id: str
    tree_id: str | None
    prompt: str
    provider_used: str
    explanation: str
    operations: list[dict[str, Any]]
    ghost_focuses: list[dict[str, Any]] = field(default_factory=list)
    pill_additions: list[dict[str, Any]] = field(default_factory=list)
    proposed_trees: list[dict[str, Any]] = field(default_factory=list)
    proposed_countries: list[dict[str, Any]] = field(default_factory=list)
    proposed_events: list[dict[str, Any]] = field(default_factory=list)
    proposed_ideas: list[dict[str, Any]] = field(default_factory=list)
    proposed_decisions: list[dict[str, Any]] = field(default_factory=list)
    proposed_characters: list[dict[str, Any]] = field(default_factory=list)
    proposed_states: list[dict[str, Any]] = field(default_factory=list)
    semantic_summary: str = ""
    validation_warnings: list[str] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return {
            "proposal_id": self.proposal_id,
            "tree_id": self.tree_id,
            "prompt": self.prompt,
            "provider_used": self.provider_used,
            "explanation": self.explanation,
            "ghost_focuses": self.ghost_focuses,
            "pill_additions": self.pill_additions,
            "proposed_trees": self.proposed_trees,
            "proposed_countries": self.proposed_countries,
            "proposed_events": self.proposed_events,
            "proposed_ideas": self.proposed_ideas,
            "proposed_decisions": self.proposed_decisions,
            "proposed_characters": self.proposed_characters,
            "proposed_states": self.proposed_states,
            "semantic_summary": self.semantic_summary,
            "validation_warnings": self.validation_warnings,
            "operation_count": len(self.operations),
        }


def _slugify(text: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9]+", "_", text).strip("_").lower()
    return cleaned[:32] or "new_focus"


def _next_event_id(mod: Mod, namespace: str) -> str:
    existing = set(mod.list_events(include_vanilla=False))
    ns = re.sub(r"[^a-z0-9_]", "", namespace.lower()) or "mod_event"
    n = 1
    while f"{ns}.{n}" in existing:
        n += 1
    return f"{ns}.{n}"


def _find_free_slot(occupied: set[tuple[int, int]], start_x: int, start_y: int) -> tuple[int, int]:
    for dx in (0, 2, -2, 4, -4, 6, -6, 1, -1, 3, -3):
        cand = (start_x + dx, start_y)
        if cand not in occupied:
            occupied.add(cand)
            return cand
    y = start_y + 1
    while (start_x, y) in occupied:
        y += 1
    occupied.add((start_x, y))
    return (start_x, y)


def _extract_json_object(raw_text: str) -> dict[str, Any]:
    """Robustly extract the top-level JSON object from HTTP or CLI model output."""
    text = raw_text.strip()
    if not text:
        raise ValueError("Model returned empty output.")

    # Strip outer markdown code fences if present
    fence_match = re.search(r"```(?:json)?\s*(\{.*\})\s*```", text, flags=re.DOTALL)
    if fence_match:
        text = fence_match.group(1).strip()

    try:
        parsed = json.loads(text)
        if isinstance(parsed, dict):
            # Unwrap Gemini CLI `-o json` envelope (`{"response": "..."}`)
            if "response" in parsed and "operations" not in parsed and isinstance(parsed["response"], str):
                return _extract_json_object(parsed["response"])
            return parsed
    except json.JSONDecodeError:
        pass

    # Fallback: scan for the first valid JSON object containing "operations"
    decoder = json.JSONDecoder()
    idx = 0
    best: dict[str, Any] | None = None
    while idx < len(text):
        brace = text.find("{", idx)
        if brace == -1:
            break
        try:
            obj, end = decoder.raw_decode(text, brace)
            if isinstance(obj, dict):
                if "operations" in obj:
                    return obj
                if "response" in obj and isinstance(obj["response"], str):
                    return _extract_json_object(obj["response"])
                if best is None:
                    best = obj
            idx = end
        except json.JSONDecodeError:
            idx = brace + 1

    if best is not None:
        return best
    raise ValueError(f"Could not find a valid JSON proposal in model output: {text[:240]}")


def _offline_plan(
    mod: Mod,
    tree_id: str | None,
    selected_focus_id: str | None,
    prompt: str,
) -> tuple[str, list[dict[str, Any]]]:
    """Deterministic zero-key planner for instant Ghost-Node / Event / Spirit preview."""
    low = prompt.lower()
    if not tree_id:
        # Mod-wide offline fallback when no focus tree exists yet
        countries = mod.list_countries(include_vanilla=False)
        prefix = (countries[0] if countries else "MOD").upper()
        if "event" in low:
            ev_id = _next_event_id(mod, prefix.lower())
            return (
                f"Drafted mod-wide event '{ev_id}'",
                [
                    {
                        "op": "create_event",
                        "event_id": ev_id,
                        "title": f"{prefix}: New Chapter",
                        "description": f"Draft event for: {prompt.strip()[:180]}",
                        "event_type": "news_event" if "news" in low else "country_event",
                        "is_triggered_only": True,
                        "options": [
                            {"name": "Proceed.", "effect_pills": [{"kind": "scalar", "token": "add_political_power", "params": {"value": 25}}]}
                        ],
                    }
                ],
            )
        new_tid = f"{prefix.lower()}_focus"
        return (
            f"Drafted starter focus tree '{new_tid}' with an opening focus",
            [
                {"op": "create_focus_tree", "tree_id": new_tid, "country_tag": prefix},
                {
                    "op": "add_focus",
                    "tree_id": new_tid,
                    "id": f"{prefix}_{_slugify(prompt)}",
                    "title": prompt.strip().rstrip(".!?")[:48].title() or "A New Path",
                    "description": f"Draft focus created from prompt: {prompt.strip()[:160]}",
                    "x": 4,
                    "y": 0,
                    "cost": 10,
                    "icon": "GFX_goal_generic_national_unity",
                    "reward_pills": [{"kind": "scalar", "token": "add_political_power", "params": {"value": 50}}],
                },
            ],
        )

    tree = mod.get_focus_tree(tree_id, include_vanilla=False)
    layout = resolve_focus_positions(tree)
    occupied: set[tuple[int, int]] = set(layout.positions.values())
    existing_ids = {f.id for f in tree.focuses}
    prefix = (tree.country_tag or tree.id.split("_")[0] or "MOD").upper()

    anchor_x, anchor_y = 0, 0
    anchor_id = selected_focus_id if selected_focus_id in existing_ids else None
    if anchor_id and anchor_id in layout.positions:
        anchor_x, anchor_y = layout.positions[anchor_id]
    elif occupied:
        anchor_x = min(x for x, _ in occupied)
        anchor_y = max(y for _, y in occupied)

    low = prompt.lower()

    def unique_id(stem: str) -> str:
        base = f"{prefix}_{stem}"
        cand = base
        n = 2
        while cand in existing_ids:
            cand = f"{base}_{n}"
            n += 1
        existing_ids.add(cand)
        return cand

    # Pattern 0: Event reward on selected focus -> create BOTH the event with draft lore AND the trigger pill!
    if anchor_id is not None and "event" in low:
        ev_id = _next_event_id(mod, prefix.lower())
        subject = prompt.strip().rstrip(".!?")
        return (
            f"Drafted event '{ev_id}' and wired it to trigger from {anchor_id}",
            [
                {
                    "op": "create_event",
                    "event_id": ev_id,
                    "title": f"{prefix}: A Turning Point",
                    "description": (
                        f"Offline draft event for: {subject}. "
                        "Switch AI Provider in Settings to Claude Code, Codex, or Gemini CLI for rich custom lore!"
                    ),
                    "event_type": "news_event" if "news" in low else "country_event",
                    "picture": "GFX_report_event_generic_read_write",
                    "is_triggered_only": True,
                    "fire_only_once": True,
                    "options": [
                        {
                            "name": "So the story begins.",
                            "effect_pills": [
                                {"kind": "scalar", "token": "add_political_power", "params": {"value": 25}}
                            ],
                        },
                        {
                            "name": "Keep the matter discreet.",
                            "effect_pills": [
                                {"kind": "scalar", "token": "add_stability", "params": {"value": 0.03}}
                            ],
                        },
                    ],
                },
                {
                    "op": "update_focus" if "should be" in low else "add_effect_pills",
                    "focus_id": anchor_id,
                    "reward_pills": [
                        {
                            "kind": "block",
                            "token": "news_event" if "news" in low else "country_event",
                            "params": {"id": ev_id, "days": 1},
                        }
                    ],
                },
            ],
        )

    # Pattern 1: Mutually exclusive fork or chain branch
    if any(k in low for k in ("exclusive", "split", "choice", "fork", "two path", "2 path", "branch")):
        count_match = re.search(r"\b([2-5])\b", low)
        if any(k in low for k in ("exclusive", "split", "choice", "fork", "two path", "2 path")):
            left_x, left_y = _find_free_slot(occupied, anchor_x - 1, anchor_y + 1)
            right_x, right_y = _find_free_slot(occupied, anchor_x + 1, anchor_y + 1)
            id_a = unique_id("reform_path")
            id_b = unique_id("hardline_path")
            prereq = [[anchor_id]] if anchor_id else []
            return (
                f"Drafted a mutually exclusive political fork below {anchor_id or 'the tree'}",
                [
                    {
                        "op": "add_focus",
                        "id": id_a,
                        "title": "Pragmatic Reform",
                        "description": "Pursue institutional stability and steady civilian growth.",
                        "x": left_x,
                        "y": left_y,
                        "cost": 10,
                        "icon": "GFX_goal_support_democracy",
                        "prerequisites": prereq,
                        "reward_pills": [
                            {"kind": "scalar", "token": "add_political_power", "params": {"value": 100}},
                            {"kind": "scalar", "token": "add_stability", "params": {"value": 0.05}},
                        ],
                    },
                    {
                        "op": "add_focus",
                        "id": id_b,
                        "title": "Decisive Mobilization",
                        "description": "Consolidate authority and accelerate war readiness.",
                        "x": right_x,
                        "y": right_y,
                        "cost": 10,
                        "icon": "GFX_goal_generic_demand_territory",
                        "prerequisites": prereq,
                        "reward_pills": [
                            {"kind": "scalar", "token": "add_war_support", "params": {"value": 0.1}},
                            {"kind": "scalar", "token": "army_experience", "params": {"value": 25}},
                        ],
                    },
                    {"op": "set_mutually_exclusive", "focus_a": id_a, "focus_b": id_b},
                ],
            )

        branch_len = int(count_match.group(1)) if count_match else 3
        is_mil = any(k in low for k in ("army", "military", "war", "tank", "air", "navy"))
        ops: list[dict[str, Any]] = []
        prev_id = anchor_id
        theme_steps = (
            [
                ("military_doctrine", "Modernize Doctrine", "GFX_goal_generic_army_doctrines", [{"kind": "scalar", "token": "army_experience", "params": {"value": 25}}]),
                ("arms_expansion", "Expand Arms Production", "GFX_goal_generic_construct_mil_factory", [{"kind": "block", "token": "add_offsite_building", "params": {"type": "arms_factory", "level": 2}}]),
                ("elite_corps", "Establish Elite Corps", "GFX_goal_generic_special_forces", [{"kind": "scalar", "token": "add_manpower", "params": {"value": 25000}}]),
                ("motorized_push", "Motorized Spearhead", "GFX_goal_generic_army_motorized", [{"kind": "block", "token": "add_tech_bonus", "params": {"name": "armor_bonus", "category": "armor", "bonus": 0.5, "uses": 1}}]),
                ("total_readiness", "Total Readiness", "GFX_goal_generic_major_war", [{"kind": "scalar", "token": "add_war_support", "params": {"value": 0.1}}]),
            ]
            if is_mil
            else [
                ("economic_plan", "National Economic Plan", "GFX_goal_generic_construct_civ_factory", [{"kind": "scalar", "token": "add_political_power", "params": {"value": 75}}]),
                ("industrial_expansion", "Heavy Industry Drive", "GFX_goal_generic_construction", [{"kind": "block", "token": "add_offsite_building", "params": {"type": "industrial_complex", "level": 2}}]),
                ("research_initiative", "Technical Institutes", "GFX_goal_generic_scientific_exchange", [{"kind": "block", "token": "add_tech_bonus", "params": {"name": "industry_bonus", "category": "industry", "bonus": 0.5, "uses": 2}}]),
                ("defense_contracts", "Defense Contracts", "GFX_goal_generic_construct_mil_factory", [{"kind": "block", "token": "add_offsite_building", "params": {"type": "arms_factory", "level": 2}}]),
                ("industrial_peak", "Industrial Self-Reliance", "GFX_goal_generic_production2", [{"kind": "scalar", "token": "add_research_slot", "params": {"value": 1}}]),
            ]
        )
        cur_y = anchor_y + 1
        for i in range(branch_len):
            stem, title, icon, pills = theme_steps[i % len(theme_steps)]
            fid = unique_id(stem)
            fx, fy = _find_free_slot(occupied, anchor_x, cur_y)
            ops.append(
                {
                    "op": "add_focus",
                    "id": fid,
                    "title": title,
                    "description": f"Generated for: {prompt.strip()}",
                    "x": fx,
                    "y": fy,
                    "cost": 10,
                    "icon": icon,
                    "prerequisites": [[prev_id]] if prev_id else [],
                    "reward_pills": pills,
                }
            )
            prev_id = fid
            cur_y = fy + 1
        return f"Drafted a {branch_len}-focus {'military' if is_mil else 'industrial'} branch", ops

    # Pattern 2: Add effects to the selected focus
    if anchor_id is not None and any(
        k in low
        for k in ("effect", "reward", "pp", "political power", "factory", "factories", "stability", "war support", "manpower", "xp", "slot")
    ):
        proposed_pills: list[dict[str, Any]] = []
        if "political power" in low or re.search(r"\bpp\b", low):
            m = re.search(r"(-?\d+)", low)
            proposed_pills.append({"kind": "scalar", "token": "add_political_power", "params": {"value": int(m.group(1)) if m else 100}})
        if "stability" in low:
            proposed_pills.append({"kind": "scalar", "token": "add_stability", "params": {"value": 0.05}})
        if "war support" in low:
            proposed_pills.append({"kind": "scalar", "token": "add_war_support", "params": {"value": 0.05}})
        if "civ" in low or "civilian" in low:
            proposed_pills.append({"kind": "block", "token": "add_offsite_building", "params": {"type": "industrial_complex", "level": 2}})
        if "mil" in low or "arms" in low:
            proposed_pills.append({"kind": "block", "token": "add_offsite_building", "params": {"type": "arms_factory", "level": 2}})
        if "research slot" in low:
            proposed_pills.append({"kind": "scalar", "token": "add_research_slot", "params": {"value": 1}})
        if "manpower" in low:
            proposed_pills.append({"kind": "scalar", "token": "add_manpower", "params": {"value": 25000}})
        if "xp" in low or "experience" in low:
            proposed_pills.append({"kind": "scalar", "token": "army_experience", "params": {"value": 25}})
        if not proposed_pills:
            proposed_pills.append({"kind": "scalar", "token": "add_political_power", "params": {"value": 75}})
        return (
            f"Proposed {len(proposed_pills)} visual reward effect(s) for {anchor_id}",
            [{"op": "add_effect_pills", "focus_id": anchor_id, "reward_pills": proposed_pills}],
        )

    # Default: add a single new focus linked from selected focus
    stem = _slugify(prompt)
    fid = unique_id(stem)
    fx, fy = _find_free_slot(occupied, anchor_x, anchor_y + 1)
    title = prompt.strip().rstrip(".!?")[:48].title() or "New Focus"
    return (
        f"Drafted focus '{title}' below {anchor_id or 'root'}",
        [
            {
                "op": "add_focus",
                "id": fid,
                "title": title,
                "description": f"Draft focus created from prompt: {prompt.strip()}",
                "x": fx,
                "y": fy,
                "cost": 10,
                "icon": "GFX_goal_generic_national_unity",
                "prerequisites": [[anchor_id]] if anchor_id else [],
                "reward_pills": [
                    {"kind": "scalar", "token": "add_political_power", "params": {"value": 50}}
                ],
            }
        ],
    )


def _call_cli_provider(
    config: AgentConfig,
    context_summary: dict[str, Any],
    prompt: str,
) -> tuple[str, list[dict[str, Any]]]:
    """Invoke a subscription-backed official CLI tool in read-only, non-interactive JSON mode."""
    user_payload = json.dumps(
        {"workspace_context": context_summary, "user_request": prompt},
        indent=2,
    )
    combined_prompt = (
        f"{SYSTEM_PROMPT}\n\n"
        f"Here is the current workspace context and user request (JSON):\n{user_payload}\n\n"
        "Respond with ONLY the valid JSON object."
    )
    model_opt = config.model.strip()
    isolated_cwd = tempfile.gettempdir()

    if config.provider == "t3_code":
        tree_label = str(context_summary.get("tree_id") or "Focus Tree")
        raw_text, _ = _run_t3_thread(
            config,
            combined_prompt,
            title=f"H4S Proposal: {tree_label}",
        )

    elif config.provider == "claude_cli":
        binary = resolve_cli_binary("claude")
        if not binary:
            raise RuntimeError("Claude Code CLI (`claude`) was not found on PATH.")
        cmd = [
            binary,
            "-p",
            "--output-format",
            "text",
            "--tools",
            "",
            "--no-session-persistence",
            "--system-prompt",
            SYSTEM_PROMPT,
        ]
        if model_opt:
            cmd.extend(["--model", model_opt])
        proc = subprocess.run(
            cmd,
            input=user_payload,
            capture_output=True,
            text=True,
            cwd=isolated_cwd,
            timeout=120,
            check=False,
        )
        if proc.returncode != 0:
            err = (proc.stderr or proc.stdout).strip()[:300]
            raise RuntimeError(f"Claude Code CLI exited {proc.returncode}: {err}")
        raw_text = proc.stdout

    elif config.provider == "codex_cli":
        binary = resolve_cli_binary("codex")
        if not binary:
            raise RuntimeError("Codex CLI (`codex`) was not found on PATH.")
        with tempfile.NamedTemporaryFile(prefix="h4s_codex_", suffix=".txt", delete=False) as tf:
            out_path = Path(tf.name)
        try:
            cmd = [
                binary,
                "exec",
                "--sandbox",
                "read-only",
                "--skip-git-repo-check",
                "--ephemeral",
                "--color",
                "never",
                "-o",
                str(out_path),
            ]
            if model_opt:
                cmd.extend(["-m", model_opt])
            cmd.append("-")
            proc = subprocess.run(
                cmd,
                input=combined_prompt,
                capture_output=True,
                text=True,
                cwd=isolated_cwd,
                timeout=120,
                check=False,
            )
            if proc.returncode != 0:
                err = (proc.stderr or proc.stdout).strip()[:300]
                raise RuntimeError(f"Codex CLI exited {proc.returncode}: {err}")
            raw_text = out_path.read_text(encoding="utf-8", errors="replace").strip() or proc.stdout
        finally:
            try:
                out_path.unlink(missing_ok=True)
            except OSError:
                pass

    elif config.provider == "gemini_cli":
        binary = resolve_cli_binary("gemini")
        if not binary:
            raise RuntimeError("Gemini CLI (`gemini`) was not found on PATH.")
        cmd = [
            binary,
            "-p",
            "Return ONLY the valid JSON proposal object for the workspace context and user request provided on stdin.",
            "-o",
            "json",
        ]
        if model_opt:
            cmd.extend(["-m", model_opt])
        proc = subprocess.run(
            cmd,
            input=combined_prompt,
            capture_output=True,
            text=True,
            cwd=isolated_cwd,
            timeout=120,
            check=False,
        )
        if proc.returncode != 0:
            err = (proc.stderr or proc.stdout).strip()[:300]
            raise RuntimeError(f"Gemini CLI exited {proc.returncode}: {err}")
        raw_text = proc.stdout

    elif config.provider == "opencode_cli":
        binary = resolve_cli_binary("opencode")
        if not binary:
            raise RuntimeError("OpenCode CLI (`opencode`) was not found on PATH.")
        cmd = [binary, "run", "--archived"]
        if model_opt:
            cmd.extend(["--model", model_opt])
        cmd.append(combined_prompt)
        proc = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            cwd=isolated_cwd,
            timeout=120,
            check=False,
        )
        if proc.returncode != 0:
            err = (proc.stderr or proc.stdout).strip()[:300]
            raise RuntimeError(f"OpenCode CLI exited {proc.returncode}: {err}")
        raw_text = proc.stdout

    else:
        raise ValueError(f"Unsupported CLI provider: {config.provider}")

    parsed = _extract_json_object(raw_text)
    return str(parsed.get("explanation") or "AI proposal"), list(parsed.get("operations") or [])


def _call_byok_llm(
    config: AgentConfig,
    context_summary: dict[str, Any],
    prompt: str,
) -> tuple[str, list[dict[str, Any]]]:
    user_payload = json.dumps(
        {"workspace_context": context_summary, "user_request": prompt},
        indent=2,
    )

    if config.provider == "openai_compatible":
        url = config.base_url.rstrip("/") + "/chat/completions"
        body = {
            "model": config.model or "gpt-6.2-sol",
            "temperature": 0.35,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": user_payload},
            ],
        }
        headers = {"Content-Type": "application/json"}
        if config.api_key:
            headers["Authorization"] = f"Bearer {config.api_key}"
        req = urllib.request.Request(url, data=json.dumps(body).encode("utf-8"), headers=headers, method="POST")
        with urllib.request.urlopen(req, timeout=60) as resp:  # noqa: S310
            data = json.loads(resp.read().decode("utf-8"))
        raw_text = data["choices"][0]["message"]["content"]
    elif config.provider == "anthropic":
        url = (config.base_url.rstrip("/") or "https://api.anthropic.com") + "/v1/messages"
        body = {
            "model": config.model or "claude-sonnet-4-5",
            "max_tokens": 4096,
            "system": SYSTEM_PROMPT,
            "messages": [{"role": "user", "content": user_payload}],
        }
        headers = {
            "Content-Type": "application/json",
            "x-api-key": config.api_key,
            "anthropic-version": "2023-06-01",
        }
        req = urllib.request.Request(url, data=json.dumps(body).encode("utf-8"), headers=headers, method="POST")
        with urllib.request.urlopen(req, timeout=60) as resp:  # noqa: S310
            data = json.loads(resp.read().decode("utf-8"))
        raw_text = "".join(part.get("text", "") for part in data.get("content", []) if part.get("type") == "text")
    elif config.provider == "gemini":
        model_id = config.model or "gemini-2.5-flash"
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/{model_id}:generateContent"
            f"?key={config.api_key}"
        )
        body = {
            "systemInstruction": {"parts": [{"text": SYSTEM_PROMPT}]},
            "contents": [{"role": "user", "parts": [{"text": user_payload}]}],
            "generationConfig": {"responseMimeType": "application/json", "temperature": 0.35},
        }
        req = urllib.request.Request(
            url,
            data=json.dumps(body).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=60) as resp:  # noqa: S310
            data = json.loads(resp.read().decode("utf-8"))
        raw_text = data["candidates"][0]["content"]["parts"][0]["text"]
    else:
        raise ValueError(f"Unsupported AI provider: {config.provider}")

    parsed = _extract_json_object(raw_text)
    return str(parsed.get("explanation") or "AI proposal"), list(parsed.get("operations") or [])


def _make_create_event_command(op: dict[str, Any]) -> CommandEntry:
    ev_id = str(op["event_id"]).strip()
    if "." not in ev_id:
        ev_id = f"mod_event.{ev_id}"
    title_text = str(op.get("title") or ev_id).strip()
    desc_text = str(op.get("description") or "").strip()
    ev_type = str(op.get("event_type") or "country_event").strip()
    picture = str(op.get("picture") or "GFX_report_event_generic_read_write").strip()
    is_triggered_only = bool(op.get("is_triggered_only", True))
    fire_only_once = bool(op.get("fire_only_once", False))
    raw_opts = list(op.get("options") or [])
    if not raw_opts:
        raw_opts = [{"name": "Understood.", "effect_pills": []}]

    title_key = f"{ev_id}.t"
    desc_key = f"{ev_id}.d"
    loc_keys = [title_key, desc_key]
    built_opts: list[tuple[str, str, str]] = []
    for idx, opt in enumerate(raw_opts):
        opt_key = f"{ev_id}.{chr(97 + min(idx, 25))}"
        opt_name = str(opt.get("name") or f"Option {idx + 1}").strip()
        opt_script = serialize_effect_pills(
            list(opt.get("effect_pills") or opt.get("pills") or [])
        )
        loc_keys.append(opt_key)
        built_opts.append((opt_key, opt_name, opt_script))

    def redo(m: Mod) -> None:
        m.create_event(
            ev_id,
            title=title_key,
            description=desc_key,
            event_type=ev_type,
            picture=picture,
            is_triggered_only=is_triggered_only,
            fire_only_once=fire_only_once,
            options=[EventOption(name=k, effect=eff) for k, _, eff in built_opts],
            overwrite=True,
        )
        m.set_loc(title_key, title_text)
        m.set_loc(desc_key, desc_text)
        for opt_key, opt_name, _ in built_opts:
            m.set_loc(opt_key, opt_name)

    def undo(m: Mod) -> None:
        try:
            m.delete_event(ev_id)
        except Exception:  # noqa: BLE001
            pass
        for k in loc_keys:
            try:
                m.delete_loc(k)
            except Exception:  # noqa: BLE001
                pass

    return CommandEntry(
        label=f"AI: create event {ev_id}",
        redo_fn=redo,
        undo_fn=undo,
    )


def _make_create_idea_command(op: dict[str, Any]) -> CommandEntry:
    idea_id = str(op["idea_id"]).strip()
    name = str(op.get("name") or idea_id).strip()
    desc = str(op.get("description") or "").strip()
    icon = str(op.get("icon") or "generic_political_support").strip()
    mods_raw = op.get("modifiers") or {}
    modifiers: dict[str, str | int | float | bool] = {
        str(k): v for k, v in mods_raw.items()
    } if isinstance(mods_raw, dict) else {}

    def redo(m: Mod) -> None:
        m.create_idea(idea_id, icon=icon, modifier=modifiers, removal_cost=-1, overwrite=True)
        m.set_loc(idea_id, name)
        if desc:
            m.set_loc(f"{idea_id}_desc", desc)

    def undo(m: Mod) -> None:
        try:
            m.delete_idea(idea_id)
        except Exception:  # noqa: BLE001
            pass
        for k in (idea_id, f"{idea_id}_desc"):
            try:
                m.delete_loc(k)
            except Exception:  # noqa: BLE001
                pass

    return CommandEntry(label=f"AI: create spirit {idea_id}", redo_fn=redo, undo_fn=undo)


def _make_create_decision_command(op: dict[str, Any]) -> CommandEntry:
    dec_id = str(op["decision_id"]).strip()
    cat_id = str(op.get("category_id") or "political_actions").strip()
    name = str(op.get("name") or dec_id).strip()
    desc = str(op.get("description") or "").strip()
    cost = int(op["cost"]) if op.get("cost") is not None else 25
    days_remove = int(op["days_remove"]) if op.get("days_remove") is not None else None
    fire_once = bool(op.get("fire_only_once", False))
    eff = serialize_effect_pills(list(op.get("complete_effect_pills") or []))

    def redo(m: Mod) -> None:
        if cat_id not in set(m.list_decision_categories(include_vanilla=True)):
            m.create_decision_category(cat_id, icon="generic_political_actions")
            m.set_loc(cat_id, cat_id.replace("_", " ").title())
        m.create_decision(
            cat_id,
            dec_id,
            cost=cost,
            days_remove=days_remove,
            fire_only_once=fire_once,
            complete_effect=eff,
            overwrite=True,
        )
        m.set_loc(dec_id, name)
        if desc:
            m.set_loc(f"{dec_id}_desc", desc)

    def undo(m: Mod) -> None:
        try:
            m.delete_decision(dec_id)
        except Exception:  # noqa: BLE001
            pass
        for k in (dec_id, f"{dec_id}_desc"):
            try:
                m.delete_loc(k)
            except Exception:  # noqa: BLE001
                pass

    return CommandEntry(label=f"AI: create decision {dec_id}", redo_fn=redo, undo_fn=undo)


def _make_create_character_command(op: dict[str, Any]) -> CommandEntry:
    tag = str(op.get("country_tag") or "").strip().upper()
    char_id = str(op["character_id"]).strip()
    name = str(op.get("name") or char_id).strip()
    role_type = str(op.get("role_type") or "country_leader").strip()
    ideology = str(op.get("ideology") or "conservatism").strip()

    def redo(m: Mod) -> None:
        roles: list[Any] = []
        if role_type == "country_leader":
            roles.append(CountryLeaderRole(ideology=ideology))
        elif role_type == "general":
            roles.append(
                ArmyCommanderRole(
                    kind="corps_commander",
                    skill=2,
                    attack_skill=2,
                    defense_skill=2,
                    planning_skill=2,
                    logistics_skill=2,
                )
            )
        elif role_type == "advisor":
            roles.append(AdvisorRole(slot="political_advisor", cost=150))
        m.create_character(
            tag,
            Character(id=char_id, country_tag=tag, name=name, roles=roles),
            recruit=True,
            overwrite=True,
        )

    def undo(m: Mod) -> None:
        try:
            m.delete_character(char_id, remove_recruitment=True)
        except Exception:  # noqa: BLE001
            pass

    return CommandEntry(label=f"AI: create character {char_id}", redo_fn=redo, undo_fn=undo)


def _make_create_focus_tree_command(op: dict[str, Any]) -> CommandEntry:
    tid = str(op["tree_id"]).strip()
    tag = str(op.get("country_tag") or "MOD").strip().upper()[:3]

    def redo(m: Mod) -> None:
        if tid not in set(m.list_focus_trees(include_vanilla=False)):
            m.create_focus_tree(tid, tag)

    def undo(m: Mod) -> None:
        try:
            m.delete_focus_tree(tid)
        except Exception:  # noqa: BLE001
            pass

    return CommandEntry(
        label=f"AI: create focus tree {tid}",
        redo_fn=redo,
        undo_fn=undo,
        affected_tree_id=tid,
    )


def _make_create_country_command(op: dict[str, Any]) -> CommandEntry:
    tag = str(op["tag"]).strip().upper()[:3]
    name = str(op.get("name") or tag).strip()
    ruling = str(op.get("ruling_party") or "neutrality").strip()
    raw_color = op.get("color")
    color: tuple[int, int, int] | None = (
        (int(raw_color[0]), int(raw_color[1]), int(raw_color[2]))
        if isinstance(raw_color, (list, tuple)) and len(raw_color) == 3
        else None
    )
    capital = int(op.get("capital") or 1)
    leader_name = str(op.get("leader_name") or f"{name} Council").strip()

    def redo(m: Mod) -> None:
        m.create_country(
            tag,
            name,
            adjective=str(op.get("adjective") or name).strip(),
            color=color,
            capital=capital,
            ruling_party=ruling,
            elections_allowed=bool(op.get("elections_allowed", ruling == "democratic")),
            leader_name=leader_name,
            overwrite=True,
            overwrite_vanilla=True,
        )

    def undo(m: Mod) -> None:
        try:
            m.delete_country(tag)
        except Exception:  # noqa: BLE001
            pass

    return CommandEntry(label=f"AI: create country {tag}", redo_fn=redo, undo_fn=undo)


def _make_set_state_owner_command(mod: Mod, op: dict[str, Any]) -> CommandEntry:
    state_id = int(op["state_id"])
    new_tag = str(op["tag"]).strip().upper()[:3]
    add_core = bool(op.get("add_core", True))
    prev_owner = ""
    try:
        prev_st = mod.get_state(state_id, include_vanilla=True)
        prev_owner = str(prev_st.owner or "").upper()
    except Exception:  # noqa: BLE001
        pass

    def redo(m: Mod) -> None:
        m.set_state_owner(state_id, new_tag, add_core=add_core)

    def undo(m: Mod) -> None:
        if prev_owner:
            try:
                m.set_state_owner(state_id, prev_owner, add_core=False)
            except Exception:  # noqa: BLE001
                pass

    return CommandEntry(
        label=f"AI: assign state #{state_id} to {new_tag}",
        redo_fn=redo,
        undo_fn=undo,
    )


def _build_commands_from_ops(
    mod: Mod,
    default_tree_id: str | None,
    operations: list[dict[str, Any]],
) -> list[CommandEntry]:
    """Turn structured multi-domain agent operations into reversible CommandEntries."""
    entries: list[CommandEntry] = []
    staged_rewards: dict[tuple[str, str], list[dict[str, Any]]] = {}
    current_tree_id = default_tree_id

    for op in operations:
        kind = op.get("op")
        if kind == "create_country":
            entries.append(_make_create_country_command(op))
        elif kind == "create_focus_tree":
            tid = str(op["tree_id"]).strip()
            if tid:
                current_tree_id = tid
                entries.append(_make_create_focus_tree_command(op))
        elif kind == "set_state_owner":
            sid = int(op["state_id"])
            if mod.get_state(sid, include_vanilla=True, default=None) is not None:
                entries.append(_make_set_state_owner_command(mod, op))
        elif kind == "create_event":
            entries.append(_make_create_event_command(op))
        elif kind == "create_idea":
            entries.append(_make_create_idea_command(op))
        elif kind == "create_decision":
            entries.append(_make_create_decision_command(op))
        elif kind == "create_character":
            entries.append(_make_create_character_command(op))
        elif kind == "add_focus":
            target_tree = str(op.get("tree_id") or current_tree_id or "").strip()
            if not target_tree:
                continue
            fid = str(op.get("id") or op.get("focus_id") or "").strip()
            if not fid:
                continue
            pills = list(op.get("reward_pills") or op.get("pills") or [])
            reward_script = serialize_effect_pills(pills) if pills else ""
            prereqs = op.get("prerequisites") or []
            norm_pre = [[str(x) for x in (g if isinstance(g, list) else [g]) if x] for g in prereqs]
            norm_pre = [g for g in norm_pre if g]
            focus = Focus(
                id=fid,
                x=int(op.get("x", 0)),
                y=int(op.get("y", 0)),
                cost=float(op.get("cost", 10)),
                icon=str(op.get("icon") or "GFX_goal_generic_national_unity"),
                prerequisites=norm_pre,
                completion_reward=reward_script,
            )
            entries.append(
                make_create_focus_command(
                    mod,
                    target_tree,
                    focus,
                    str(op.get("title") or fid),
                    str(op.get("description") or ""),
                )
            )
        elif kind == "update_focus":
            target_tree = str(op.get("tree_id") or current_tree_id or "").strip()
            if not target_tree:
                continue
            fid = str(op["focus_id"]).strip()
            updates: dict[str, Any] = {}
            if "cost" in op and op["cost"] is not None:
                updates["cost"] = float(op["cost"])
            if "icon" in op and op["icon"]:
                updates["icon"] = str(op["icon"])
            if "reward_pills" in op:
                pills = list(op.get("reward_pills") or [])
                staged_rewards[(target_tree, fid)] = pills
                updates["completion_reward"] = serialize_effect_pills(pills)
            if updates:
                entries.append(
                    make_update_focus_fields_command(
                        mod,
                        target_tree,
                        fid,
                        updates,
                        label=f"AI: update {fid}",
                    )
                )
            if "title" in op or "description" in op:
                cur_title = mod.get_loc(fid, default=fid)
                cur_desc = mod.get_loc(f"{fid}_desc", default="")
                entries.append(
                    make_update_focus_loc_command(
                        mod,
                        target_tree,
                        fid,
                        str(op.get("title") if op.get("title") is not None else cur_title),
                        str(op.get("description") if op.get("description") is not None else cur_desc),
                    )
                )
        elif kind == "add_effect_pills":
            target_tree = str(op.get("tree_id") or current_tree_id or "").strip()
            if not target_tree:
                continue
            fid = str(op["focus_id"]).strip()
            key = (target_tree, fid)
            if key not in staged_rewards:
                existing = mod.get_focus(target_tree, fid, include_vanilla=False)
                staged_rewards[key] = parse_effect_pills(existing.completion_reward)
            new_pills = list(op.get("reward_pills") or [])
            combined = staged_rewards[key] + new_pills
            staged_rewards[key] = combined
            new_script = serialize_effect_pills(combined)
            entries.append(
                make_update_focus_fields_command(
                    mod,
                    target_tree,
                    fid,
                    {"completion_reward": new_script},
                    label=f"AI: add {len(new_pills)} effect(s) to {fid}",
                )
            )
        elif kind == "set_mutually_exclusive":
            target_tree = str(op.get("tree_id") or current_tree_id or "").strip()
            if not target_tree:
                continue
            fa = str(op["focus_a"]).strip()
            fb = str(op["focus_b"]).strip()

            def _make_deferred_mx(t_id: str, a: str, b: str) -> CommandEntry:
                def redo(m: Mod) -> None:
                    m.set_focuses_mutually_exclusive(t_id, a, b)

                def undo(m: Mod) -> None:
                    cmd = make_toggle_mutually_exclusive_command(m, t_id, a, b)
                    cmd.redo_fn(m)

                return CommandEntry(
                    label=f"Set mutually exclusive {a} <-> {b}",
                    redo_fn=redo,
                    undo_fn=undo,
                    affected_tree_id=t_id,
                    affected_focus_id=a,
                )

            entries.append(_make_deferred_mx(target_tree, fa, fb))

    return entries


class AgentService:
    """Manages contextual CLI / BYOK / offline proposals with transaction dry-runs."""

    def __init__(self, config: AgentConfig | None = None) -> None:
        self.config = config or AgentConfig()
        self.staged: dict[str, StagedProposal] = {}
        self._companion_t3_thread_id: str | None = None
        self._companion_t3_model: str = ""
        self._companion_t3_mod: str = ""

    def propose(
        self,
        mod: Mod,
        tree_id: str | None,
        selected_focus_id: str | None,
        prompt: str,
    ) -> StagedProposal:
        available_trees = mod.list_focus_trees(include_vanilla=False)
        resolved_tree_id: str | None = (
            tree_id if tree_id and tree_id in available_trees else (available_trees[0] if available_trees else None)
        )

        selected_detail: dict[str, Any] | None = None
        existing_focuses: list[dict[str, Any]] = []
        country_tag: str | None = None

        if resolved_tree_id:
            tree = mod.get_focus_tree(resolved_tree_id, include_vanilla=False)
            layout = resolve_focus_positions(tree)
            country_tag = tree.country_tag
            if selected_focus_id:
                for f in tree.focuses:
                    if f.id == selected_focus_id:
                        selected_detail = {
                            "id": f.id,
                            "title": mod.get_loc(f.id, default=f.id),
                            "description": mod.get_loc(f"{f.id}_desc", default=""),
                            "x": layout.positions.get(f.id, (f.x, f.y))[0],
                            "y": layout.positions.get(f.id, (f.x, f.y))[1],
                            "cost": f.cost,
                            "icon": f.icon,
                            "reward_pills": parse_effect_pills(f.completion_reward),
                        }
                        break
            existing_focuses = [
                {
                    "id": f.id,
                    "x": layout.positions.get(f.id, (f.x, f.y))[0],
                    "y": layout.positions.get(f.id, (f.x, f.y))[1],
                    "title": mod.get_loc(f.id, default=f.id),
                }
                for f in tree.focuses[:80]
            ]

        existing_countries = [
            {
                "tag": tag,
                "name": mod.get_loc(tag, default=tag),
            }
            for tag in mod.list_countries(include_vanilla=False)[:30]
        ]
        if not country_tag and existing_countries:
            country_tag = existing_countries[0]["tag"]

        existing_events = [
            {
                "id": eid,
                "title": mod.get_loc(f"{eid}.t", default=eid),
            }
            for eid in mod.list_events(include_vanilla=False)[:40]
        ]
        existing_ideas = [
            {
                "id": iid,
                "name": mod.get_loc(iid, default=iid),
            }
            for iid in mod.list_ideas(include_vanilla=False)[:40]
        ]
        existing_characters = [
            {
                "id": cid,
                "name": mod.get_loc(cid, default=cid),
            }
            for cid in mod.list_characters(include_vanilla=False)[:40]
        ]
        effect_tokens = [
            {
                "kind": t["kind"],
                "token": t["token"],
                "params": [f["name"] for f in t["fields"]],
            }
            for t in get_effect_catalog()
        ]

        ns_seed = (
            country_tag
            or (resolved_tree_id.split("_")[0] if resolved_tree_id else "")
            or "mod"
        ).lower()
        context_summary = {
            "tree_id": resolved_tree_id,
            "all_focus_trees": available_trees,
            "country_tag": country_tag,
            "selected_focus": selected_detail,
            "existing_focuses": existing_focuses,
            "existing_countries": existing_countries,
            "existing_events": existing_events,
            "existing_ideas": existing_ideas,
            "existing_characters": existing_characters,
            "next_suggested_event_id": _next_event_id(mod, ns_seed),
            "effect_tokens": effect_tokens,
        }

        provider_used = self.config.provider
        warnings: list[str] = []

        if self.config.provider == "offline":
            explanation, operations = _offline_plan(mod, resolved_tree_id, selected_focus_id, prompt)
        elif self.config.provider in CLI_PROVIDERS:
            explanation, operations = _call_cli_provider(self.config, context_summary, prompt)
            if self.config.model:
                provider_used = f"{self.config.provider}:{self.config.model}"
        else:
            if not (
                self.config.api_key
                or "localhost" in self.config.base_url
                or "127.0.0.1" in self.config.base_url
            ):
                raise RuntimeError(
                    f"Provider '{self.config.provider}' requires an API key — "
                    "add one in Settings or switch to T3 Code / a subscription CLI."
                )
            explanation, operations = _call_byok_llm(self.config, context_summary, prompt)
            if self.config.model:
                provider_used = f"{self.config.provider}:{self.config.model}"

        # Dry-run inside `mod.transaction(save=False)` so disk & live state stay untouched!
        ghost_focuses: list[dict[str, Any]] = []
        pill_additions: list[dict[str, Any]] = []
        proposed_trees: list[dict[str, Any]] = []
        proposed_countries: list[dict[str, Any]] = []
        proposed_events: list[dict[str, Any]] = []
        proposed_ideas: list[dict[str, Any]] = []
        proposed_decisions: list[dict[str, Any]] = []
        proposed_characters: list[dict[str, Any]] = []
        proposed_states: list[dict[str, Any]] = []
        semantic_summary = ""
        effective_tree_id = resolved_tree_id

        with mod.transaction(save=False):
            commands = _build_commands_from_ops(mod, resolved_tree_id, operations)
            for cmd in commands:
                cmd.redo_fn(mod)
            semantic_summary = mod.preview_summary()

            touched_trees: set[str] = set()
            for op in operations:
                kind = op.get("op")
                if kind == "create_focus_tree":
                    tid = str(op["tree_id"]).strip()
                    if tid:
                        touched_trees.add(tid)
                        if effective_tree_id is None:
                            effective_tree_id = tid
                        proposed_trees.append(
                            {
                                "tree_id": tid,
                                "country_tag": str(op.get("country_tag") or "").upper(),
                            }
                        )
                elif kind == "create_country":
                    proposed_countries.append(
                        {
                            "tag": str(op["tag"]).strip().upper()[:3],
                            "name": str(op.get("name") or op["tag"]),
                            "ruling_party": str(op.get("ruling_party") or "neutrality"),
                        }
                    )
                elif kind == "set_state_owner":
                    sid = int(op["state_id"])
                    if mod.get_state(sid, include_vanilla=True, default=None) is None:
                        warnings.append(
                            f"Skipped state #{sid}: state not found in mod or vanilla HOI4."
                        )
                    else:
                        proposed_states.append(
                            {
                                "state_id": sid,
                                "tag": str(op["tag"]).strip().upper()[:3],
                            }
                        )
                elif kind == "add_focus":
                    target_tid = str(op.get("tree_id") or effective_tree_id or "").strip()
                    if target_tid:
                        touched_trees.add(target_tid)
                    fid = str(op.get("id") or op.get("focus_id") or "").strip()
                    if not fid:
                        continue
                    script = serialize_effect_pills(
                        list(op.get("reward_pills") or op.get("pills") or [])
                    )
                    if script.strip():
                        for issue in mod.validate_effect(script, advice=False):
                            if issue.severity == "error":
                                warnings.append(f"{fid}: {issue.message}")
                    ghost_focuses.append(
                        {
                            "id": fid,
                            "tree_id": target_tid or None,
                            "title": str(op.get("title") or fid),
                            "description": str(op.get("description") or ""),
                            "x": int(op.get("x", 0)),
                            "y": int(op.get("y", 0)),
                            "cost": float(op.get("cost", 10)),
                            "icon": str(op.get("icon") or "GFX_goal_generic_national_unity"),
                            "prerequisites": op.get("prerequisites") or [],
                            "reward_pills": parse_effect_pills(script),
                        }
                    )
                elif kind in {"add_effect_pills", "update_focus"} and "reward_pills" in op:
                    fid = str(op["focus_id"])
                    script = serialize_effect_pills(list(op.get("reward_pills") or []))
                    if script.strip():
                        for issue in mod.validate_effect(script, advice=False):
                            if issue.severity == "error":
                                warnings.append(f"{fid}: {issue.message}")
                    pill_additions.append(
                        {
                            "focus_id": fid,
                            "mode": "replace" if kind == "update_focus" else "append",
                            "pills": parse_effect_pills(script),
                        }
                    )
                elif kind == "create_event":
                    ev_id = str(op["event_id"]).strip()
                    if "." not in ev_id:
                        ev_id = f"mod_event.{ev_id}"
                    opts_preview: list[dict[str, Any]] = []
                    for opt in op.get("options") or [{"name": "Understood.", "effect_pills": []}]:
                        opt_script = serialize_effect_pills(
            list(opt.get("effect_pills") or opt.get("pills") or [])
        )
                        if opt_script.strip():
                            for issue in mod.validate_effect(opt_script, advice=False):
                                if issue.severity == "error":
                                    warnings.append(f"{ev_id}: {issue.message}")
                        opts_preview.append(
                            {
                                "name": str(opt.get("name") or "Option"),
                                "effect_pills": parse_effect_pills(opt_script),
                            }
                        )
                    proposed_events.append(
                        {
                            "event_id": ev_id,
                            "title": str(op.get("title") or ev_id),
                            "description": str(op.get("description") or ""),
                            "event_type": str(op.get("event_type") or "country_event"),
                            "options": opts_preview,
                        }
                    )
                elif kind == "create_idea":
                    proposed_ideas.append(
                        {
                            "idea_id": str(op["idea_id"]),
                            "name": str(op.get("name") or op["idea_id"]),
                            "description": str(op.get("description") or ""),
                            "icon": str(op.get("icon") or "generic_political_support"),
                            "modifiers": op.get("modifiers") or {},
                        }
                    )
                elif kind == "create_decision":
                    proposed_decisions.append(
                        {
                            "decision_id": str(op["decision_id"]),
                            "category_id": str(op.get("category_id") or "political_actions"),
                            "name": str(op.get("name") or op["decision_id"]),
                            "cost": op.get("cost"),
                            "days_remove": op.get("days_remove"),
                        }
                    )
                elif kind == "create_character":
                    proposed_characters.append(
                        {
                            "character_id": str(op["character_id"]),
                            "country_tag": str(op.get("country_tag") or "").upper(),
                            "name": str(op.get("name") or op["character_id"]),
                            "role_type": str(op.get("role_type") or "country_leader"),
                        }
                    )

            for tid in touched_trees:
                try:
                    mod.assert_no_visual_overlap(tid)
                except ValueError as exc:
                    warnings.append(f"Layout overlap ({tid}): {exc}")

        proposal = StagedProposal(
            proposal_id=uuid.uuid4().hex[:12],
            tree_id=effective_tree_id,
            prompt=prompt,
            provider_used=provider_used,
            explanation=explanation,
            operations=operations,
            ghost_focuses=ghost_focuses,
            pill_additions=pill_additions,
            proposed_trees=proposed_trees,
            proposed_countries=proposed_countries,
            proposed_events=proposed_events,
            proposed_ideas=proposed_ideas,
            proposed_decisions=proposed_decisions,
            proposed_characters=proposed_characters,
            proposed_states=proposed_states,
            semantic_summary=semantic_summary,
            validation_warnings=warnings,
        )
        self.staged[proposal.proposal_id] = proposal
        return proposal

    def build_accept_command(self, mod: Mod, proposal_id: str) -> tuple[StagedProposal, CommandEntry]:
        proposal = self.staged.pop(proposal_id, None)
        if proposal is None:
            raise KeyError(f"Unknown or already resolved proposal: {proposal_id}")
        entries = _build_commands_from_ops(mod, proposal.tree_id, proposal.operations)
        first_focus = proposal.ghost_focuses[0]["id"] if proposal.ghost_focuses else None
        compound = make_compound_command(
            label=f"AI: {proposal.explanation}",
            entries=entries,
            tree_id=proposal.tree_id,
            focus_id=first_focus,
        )
        return proposal, compound

    def reject(self, proposal_id: str) -> bool:
        return self.staged.pop(proposal_id, None) is not None

    def chat(
        self,
        mod: Mod | None,
        mod_name: str | None,
        messages: list[dict[str, str]],
        *,
        active_domain: str = "focus_trees",
        active_tree_id: str | None = None,
    ) -> dict[str, Any]:
        """Pure conversational HOI4 creative companion (read-only, zero mod mutations)."""
        cleaned_history: list[dict[str, str]] = []
        for msg in messages[-20:]:
            role = "assistant" if str(msg.get("role")) == "assistant" else "user"
            content = str(msg.get("content") or "").strip()
            if content:
                cleaned_history.append({"role": role, "content": content})
        if not cleaned_history:
            raise ValueError("Chat message cannot be empty.")

        story_ctx = _build_mod_story_context(
            mod,
            mod_name=mod_name,
            active_domain=active_domain,
            active_tree_id=active_tree_id,
        )
        provider_used = self.config.provider

        if self.config.provider == "offline":
            reply = _offline_brainstorm_reply(story_ctx, cleaned_history[-1]["content"])
        elif self.config.provider == "t3_code":
            prov, slug = _parse_t3_target(self.config.model)
            model_sig = f"{prov}::{slug}"
            mod_sig = str(story_ctx.get("mod_name") or "")
            can_reuse = (
                len(cleaned_history) > 1
                and self._companion_t3_thread_id is not None
                and self._companion_t3_model == model_sig
                and self._companion_t3_mod == mod_sig
            )
            if can_reuse:
                followup_msg = (
                    f"[Current view: {active_domain} · {story_ctx.get('summary_line', '')}]\n\n"
                    f"{cleaned_history[-1]['content']}"
                )
                reply, tid = _run_t3_thread(
                    self.config,
                    followup_msg,
                    title=f"H4S Companion: {mod_sig or 'Brainstorm'}",
                    thread_id=self._companion_t3_thread_id,
                )
            else:
                first_msg = (
                    f"{BRAINSTORM_SYSTEM_PROMPT}\n\n"
                    f"{_format_chat_transcript(story_ctx, cleaned_history)}"
                )
                reply, tid = _run_t3_thread(
                    self.config,
                    first_msg,
                    title=f"H4S Companion: {mod_sig or 'Brainstorm'}",
                )
            self._companion_t3_thread_id = tid or None
            self._companion_t3_model = model_sig
            self._companion_t3_mod = mod_sig
            provider_used = slug
        elif self.config.provider in CLI_PROVIDERS:
            reply = _call_cli_chat(self.config, story_ctx, cleaned_history)
            if self.config.model:
                provider_used = f"{self.config.provider}:{self.config.model}"
        else:
            if not (
                self.config.api_key
                or "localhost" in self.config.base_url
                or "127.0.0.1" in self.config.base_url
            ):
                raise RuntimeError(
                    f"Provider '{self.config.provider}' requires an API key — "
                    "add one in Settings or switch to Claude Code, Codex, or OpenCode CLI."
                )
            reply = _call_byok_chat(self.config, story_ctx, cleaned_history)
            if self.config.model:
                provider_used = f"{self.config.provider}:{self.config.model}"

        return {
            "reply": reply,
            "provider_used": provider_used,
            "context_summary": story_ctx.get("summary_line", ""),
        }


BRAINSTORM_SYSTEM_PROMPT = """You are the Creative Modding Companion inside HOI4 Modding Studio 2.0.
Your ONLY purpose is to brainstorm and converse with the modder about Hearts of Iron IV worldbuilding, alt-history plausibility, story arcs, political factions, characters, events, national spirits, and gameplay design.

STRICT RULES:
1. NEVER write raw Paradox/Clausewitz script, code blocks, `.txt` syntax, JSON, or file paths. Talk strictly in natural language about HOI4 design concepts (focuses, mutually exclusive branches, events & choices, national spirits, decisions, characters, diplomacy, map changes).
2. Ground every suggestion in the modder's actual open mod context (their existing countries, focuses, events, spirits, and characters) whenever a mod is open. Build directly on the lore they've already written!
3. Make alt-history feel plausible and playable: explain the historical/political tension, domestic factions pushing back, economic or diplomatic ripple effects on neighboring powers, and meaningful player trade-offs (never just generic "+10% everything" buffs).
4. Keep replies sharp, vivid, and easy to scan: short paragraphs, 2-4 concrete ideas or beats with bold titles, and end with 1 brief follow-up question to keep the brainstorm moving.
5. You do NOT edit the mod yourself — you are the creative partner. When the modder likes an idea, they can build it visually or ask the focused canvas AI to place it.
"""


def _build_mod_story_context(
    mod: Mod | None,
    *,
    mod_name: str | None = None,
    active_domain: str = "focus_trees",
    active_tree_id: str | None = None,
) -> dict[str, Any]:
    if mod is None:
        return {
            "mod_open": False,
            "summary_line": "No mod open · brainstorming a new mod concept",
        }

    countries: list[dict[str, Any]] = []
    for tag in mod.list_countries(include_vanilla=False)[:20]:
        try:
            c = mod.get_country(tag, include_vanilla=False)
            countries.append(
                {
                    "tag": c.tag,
                    "name": c.name or mod.get_loc(c.tag, default=c.tag),
                    "ruling_party": c.ruling_party,
                    "leader": c.leader.name if c.leader else "",
                }
            )
        except Exception:  # noqa: BLE001
            continue

    trees_out: list[dict[str, Any]] = []
    tree_ids = mod.list_focus_trees(include_vanilla=False)
    for tid in tree_ids[:6]:
        try:
            t = mod.get_focus_tree(tid, include_vanilla=False)
            focus_items = [
                {
                    "title": mod.get_loc(f.id, default=f.id),
                    "description": str(mod.get_loc(f"{f.id}_desc", default="") or "")[:180],
                }
                for f in t.focuses[:30]
            ]
            trees_out.append(
                {
                    "id": t.id,
                    "country_tag": t.country_tag,
                    "focus_count": len(t.focuses),
                    "focuses": focus_items,
                }
            )
        except Exception:  # noqa: BLE001
            continue

    events_out: list[dict[str, Any]] = []
    event_ids = mod.list_events(include_vanilla=False)
    for eid in event_ids[:25]:
        try:
            ev = mod.get_event(eid, include_vanilla=False)
            t_key = ev.title or f"{ev.id}.t"
            d_key = ev.description or f"{ev.id}.d"
            events_out.append(
                {
                    "id": ev.id,
                    "title": mod.get_loc(t_key, default=t_key),
                    "lore": str(mod.get_loc(d_key, default="") or "")[:280],
                    "options": [
                        mod.get_loc(opt.name or "", default=opt.name or "")
                        for opt in ev.options[:4]
                    ],
                }
            )
        except Exception:  # noqa: BLE001
            continue

    ideas_out: list[dict[str, Any]] = []
    idea_ids = mod.list_ideas(include_vanilla=False)
    for iid in idea_ids[:25]:
        ideas_out.append(
            {
                "id": iid,
                "name": mod.get_loc(iid, default=iid),
                "description": str(mod.get_loc(f"{iid}_desc", default="") or "")[:180],
            }
        )

    char_ids = mod.list_characters(include_vanilla=False)
    chars_out = [
        {"id": cid, "name": mod.get_loc(cid, default=cid)}
        for cid in char_ids[:25]
    ]

    summary = (
        f"{mod_name or mod.mod_root.name} · "
        f"{len(tree_ids)} tree{'s' if len(tree_ids) != 1 else ''} · "
        f"{len(event_ids)} event{'s' if len(event_ids) != 1 else ''} · "
        f"{len(idea_ids)} spirit{'s' if len(idea_ids) != 1 else ''}"
    )

    return {
        "mod_open": True,
        "mod_name": mod_name or mod.mod_root.name,
        "active_view": active_domain,
        "active_tree_id": active_tree_id,
        "countries": countries,
        "focus_trees": trees_out,
        "events": events_out,
        "national_spirits": ideas_out,
        "characters": chars_out,
        "summary_line": summary,
    }


def _clean_cli_chat_output(provider: str, raw_text: str) -> str:
    text = raw_text.strip()
    if provider == "gemini_cli":
        try:
            parsed = json.loads(text)
            if isinstance(parsed, dict) and isinstance(parsed.get("response"), str):
                text = parsed["response"].strip()
        except json.JSONDecodeError:
            pass
    lines = text.splitlines()
    # Strip known non-content CLI banners (e.g. Claude sign-in notice or OpenCode model banner)
    while lines and (
        lines[0].startswith("Warning: this sign-in can end")
        or lines[0].startswith("> build ·")
        or not lines[0].strip()
    ):
        lines.pop(0)
    return "\n".join(lines).strip() or text


def _format_chat_transcript(story_ctx: dict[str, Any], history: list[dict[str, str]]) -> str:
    ctx_json = json.dumps(story_ctx, indent=2)
    turns = "\n\n".join(
        f"{'Modder' if m['role'] == 'user' else 'Companion'}: {m['content']}"
        for m in history
    )
    return (
        f"CURRENT MOD CONTEXT (JSON snapshot — reference naturally, never dump raw JSON):\n{ctx_json}\n\n"
        f"CONVERSATION SO FAR:\n{turns}\n\n"
        "Respond directly as the Creative Modding Companion to the Modder's latest message."
    )


def _call_cli_chat(
    config: AgentConfig,
    story_ctx: dict[str, Any],
    history: list[dict[str, str]],
) -> str:
    transcript = _format_chat_transcript(story_ctx, history)
    combined = f"{BRAINSTORM_SYSTEM_PROMPT}\n\n{transcript}"
    model_opt = config.model.strip()
    isolated_cwd = tempfile.gettempdir()

    if config.provider == "t3_code":
        reply, _ = _run_t3_thread(config, combined, title="H4S Companion")
        return reply

    if config.provider == "claude_cli":
        binary = resolve_cli_binary("claude")
        if not binary:
            raise RuntimeError("Claude Code CLI (`claude`) was not found on PATH.")
        cmd = [
            binary,
            "-p",
            "--output-format",
            "text",
            "--tools",
            "",
            "--no-session-persistence",
            "--system-prompt",
            BRAINSTORM_SYSTEM_PROMPT,
        ]
        if model_opt:
            cmd.extend(["--model", model_opt])
        proc = subprocess.run(
            cmd,
            input=transcript,
            capture_output=True,
            text=True,
            cwd=isolated_cwd,
            timeout=120,
            check=False,
        )
        if proc.returncode != 0:
            err = (proc.stderr or proc.stdout).strip()[:300]
            raise RuntimeError(f"Claude Code CLI exited {proc.returncode}: {err}")
        return _clean_cli_chat_output("claude_cli", proc.stdout)

    if config.provider == "codex_cli":
        binary = resolve_cli_binary("codex")
        if not binary:
            raise RuntimeError("Codex CLI (`codex`) was not found on PATH.")
        with tempfile.NamedTemporaryFile(prefix="h4s_codex_chat_", suffix=".txt", delete=False) as tf:
            out_path = Path(tf.name)
        try:
            cmd = [
                binary,
                "exec",
                "--sandbox",
                "read-only",
                "--skip-git-repo-check",
                "--ephemeral",
                "--color",
                "never",
                "-o",
                str(out_path),
            ]
            if model_opt:
                cmd.extend(["-m", model_opt])
            cmd.append("-")
            proc = subprocess.run(
                cmd,
                input=combined,
                capture_output=True,
                text=True,
                cwd=isolated_cwd,
                timeout=120,
                check=False,
            )
            if proc.returncode != 0:
                err = (proc.stderr or proc.stdout).strip()[:300]
                raise RuntimeError(f"Codex CLI exited {proc.returncode}: {err}")
            raw = out_path.read_text(encoding="utf-8", errors="replace").strip() or proc.stdout
            return _clean_cli_chat_output("codex_cli", raw)
        finally:
            try:
                out_path.unlink(missing_ok=True)
            except OSError:
                pass

    if config.provider == "gemini_cli":
        binary = resolve_cli_binary("gemini")
        if not binary:
            raise RuntimeError("Gemini CLI (`gemini`) was not found on PATH.")
        cmd = [
            binary,
            "-p",
            "Respond directly as the Creative Modding Companion to the conversation on stdin.",
            "-o",
            "json",
        ]
        if model_opt:
            cmd.extend(["-m", model_opt])
        proc = subprocess.run(
            cmd,
            input=combined,
            capture_output=True,
            text=True,
            cwd=isolated_cwd,
            timeout=120,
            check=False,
        )
        if proc.returncode != 0:
            err = (proc.stderr or proc.stdout).strip()[:300]
            raise RuntimeError(f"Gemini CLI exited {proc.returncode}: {err}")
        return _clean_cli_chat_output("gemini_cli", proc.stdout)

    if config.provider == "opencode_cli":
        binary = resolve_cli_binary("opencode")
        if not binary:
            raise RuntimeError("OpenCode CLI (`opencode`) was not found on PATH.")
        cmd = [binary, "run", "--archived"]
        if model_opt:
            cmd.extend(["--model", model_opt])
        cmd.append(combined)
        proc = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            cwd=isolated_cwd,
            timeout=120,
            check=False,
        )
        if proc.returncode != 0:
            err = (proc.stderr or proc.stdout).strip()[:300]
            raise RuntimeError(f"OpenCode CLI exited {proc.returncode}: {err}")
        return _clean_cli_chat_output("opencode_cli", proc.stdout)

    raise ValueError(f"Unsupported CLI provider: {config.provider}")


def _call_byok_chat(
    config: AgentConfig,
    story_ctx: dict[str, Any],
    history: list[dict[str, str]],
) -> str:
    ctx_note = f"Current mod context snapshot:\n{json.dumps(story_ctx, indent=2)}"
    system = f"{BRAINSTORM_SYSTEM_PROMPT}\n\n{ctx_note}"

    if config.provider == "openai_compatible":
        url = config.base_url.rstrip("/") + "/chat/completions"
        body = {
            "model": config.model or "gpt-6.2-sol",
            "temperature": 0.7,
            "messages": [{"role": "system", "content": system}, *history],
        }
        headers = {"Content-Type": "application/json"}
        if config.api_key:
            headers["Authorization"] = f"Bearer {config.api_key}"
        req = urllib.request.Request(url, data=json.dumps(body).encode("utf-8"), headers=headers, method="POST")
        with urllib.request.urlopen(req, timeout=60) as resp:  # noqa: S310
            data = json.loads(resp.read().decode("utf-8"))
        return str(data["choices"][0]["message"]["content"]).strip()

    if config.provider == "anthropic":
        url = (config.base_url.rstrip("/") or "https://api.anthropic.com") + "/v1/messages"
        body = {
            "model": config.model or "claude-sonnet-4-5",
            "max_tokens": 2048,
            "system": system,
            "messages": history,
        }
        headers = {
            "Content-Type": "application/json",
            "x-api-key": config.api_key,
            "anthropic-version": "2023-06-01",
        }
        req = urllib.request.Request(url, data=json.dumps(body).encode("utf-8"), headers=headers, method="POST")
        with urllib.request.urlopen(req, timeout=60) as resp:  # noqa: S310
            data = json.loads(resp.read().decode("utf-8"))
        return "".join(
            part.get("text", "") for part in data.get("content", []) if part.get("type") == "text"
        ).strip()

    if config.provider == "gemini":
        model_id = config.model or "gemini-2.5-flash"
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/{model_id}:generateContent"
            f"?key={config.api_key}"
        )
        contents = [
            {
                "role": "model" if m["role"] == "assistant" else "user",
                "parts": [{"text": m["content"]}],
            }
            for m in history
        ]
        body = {
            "systemInstruction": {"parts": [{"text": system}]},
            "contents": contents,
            "generationConfig": {"temperature": 0.7},
        }
        req = urllib.request.Request(
            url,
            data=json.dumps(body).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=60) as resp:  # noqa: S310
            data = json.loads(resp.read().decode("utf-8"))
        return str(data["candidates"][0]["content"]["parts"][0]["text"]).strip()

    raise ValueError(f"Unsupported AI provider: {config.provider}")


def _offline_brainstorm_reply(story_ctx: dict[str, Any], latest_prompt: str) -> str:
    mod_label = story_ctx.get("mod_name") or "your mod"
    return (
        f"You're currently on the **Offline** engine — switch to **Claude Code**, **OpenAI Codex**, or **OpenCode** "
        f"in Settings (click the engine pill above) for live story & worldbuilding conversations!\n\n"
        f"Meanwhile, three strong ways to make **{mod_label}** feel grounded around *\"{latest_prompt[:90]}\"*:\n"
        "- **Domestic Friction First:** Give the ruling coalition an immediate internal rival (parliament, army staff, or industrialists) represented by a negative starting National Spirit.\n"
        "- **A 3-Beat Crisis Chain:** Open with an inciting incident event, escalate via a timed Decision or press backlash, and resolve with a mutually exclusive Focus fork that has lasting trade-offs.\n"
        "- **Neighboring Reactions:** Think about how neighboring majors react in 1936–1939 — guarantees, trade embargoes, or covert backing turn small nations into tense geopolitical puzzles.\n\n"
        "Which angle do you want to flesh out first once you switch on a live AI engine?"
    )
