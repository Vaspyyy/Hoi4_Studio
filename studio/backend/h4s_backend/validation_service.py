"""Fast active-tree validation, full SDK validation, and HOI4 error.log parsing."""

from __future__ import annotations

from pathlib import Path
from typing import Any, Literal

from hoi4 import Mod
from hoi4.focus_layout import resolve_focus_positions
from hoi4.game_log import parse_hoi4_error_log


def validate_active_focus_tree(mod: Mod, tree_id: str) -> list[dict[str, Any]]:
    """Sub-50ms targeted validation for the currently open focus tree.

    Designed for instant red/amber node feedback on every visual edit, even on
    multi-gigabyte total-conversion mods where full `mod.validate()` takes minutes.
    """
    tree = mod.get_focus_tree(tree_id, include_vanilla=True)
    issues: list[dict[str, Any]] = []
    file_path = str(tree.path) if tree.path else None

    focus_ids = {f.id for f in tree.focuses}
    layout = resolve_focus_positions(tree)

    for bad_id in sorted(layout.unresolved):
        issues.append(
            {
                "source": "tree",
                "severity": "warning",
                "code": "unresolved_focus_position",
                "message": f"Focus '{bad_id}' has an unresolved relative_position_id anchor or cycle.",
                "focus_id": bad_id,
                "focus_tree_id": tree.id,
                "file_path": file_path,
                "line": None,
            }
        )

    # Direct visual overlap detection on resolved coordinates (attaches focus_id to every colliding node)
    by_coord: dict[tuple[int, int], list[str]] = {}
    for fid, coord in layout.positions.items():
        by_coord.setdefault(coord, []).append(fid)
    for (gx, gy), ids in sorted(by_coord.items()):
        if len(ids) > 1:
            joined = ", ".join(ids)
            for fid in ids:
                issues.append(
                    {
                        "source": "tree",
                        "severity": "error",
                        "code": "focus_position_overlap",
                        "message": f"Visual overlap at grid ({gx}, {gy}): {joined}",
                        "focus_id": fid,
                        "focus_tree_id": tree.id,
                        "file_path": file_path,
                        "line": None,
                    }
                )

    # Local reference, localisation, and cost sanity checks
    for focus in tree.focuses:
        if focus.cost <= 0:
            issues.append(
                {
                    "source": "tree",
                    "severity": "error",
                    "code": "invalid_focus_cost",
                    "message": f"Focus '{focus.id}' must have positive cost (currently {focus.cost}).",
                    "focus_id": focus.id,
                    "focus_tree_id": tree.id,
                    "file_path": file_path,
                    "line": None,
                }
            )

        for grp in focus.prerequisites or ():
            items = [grp] if isinstance(grp, str) else list(grp)
            for req in items:
                if req not in focus_ids and not tree.shared_focuses:
                    issues.append(
                        {
                            "source": "tree",
                            "severity": "error",
                            "code": "missing_prerequisite_focus",
                            "message": f"Focus '{focus.id}' requires missing focus '{req}'.",
                            "focus_id": focus.id,
                            "focus_tree_id": tree.id,
                            "file_path": file_path,
                            "line": None,
                        }
                    )

        if mod.get_loc(focus.id, default=None) is None:
            issues.append(
                {
                    "source": "tree",
                    "severity": "warning",
                    "code": "missing_focus_localization",
                    "message": f"Focus '{focus.id}' has no English display title yet.",
                    "focus_id": focus.id,
                    "focus_tree_id": tree.id,
                    "file_path": file_path,
                    "line": None,
                }
            )

        if not focus.icon:
            issues.append(
                {
                    "source": "tree",
                    "severity": "warning",
                    "code": "missing_focus_icon",
                    "message": f"Focus '{focus.id}' has no icon assigned.",
                    "focus_id": focus.id,
                    "focus_tree_id": tree.id,
                    "file_path": file_path,
                    "line": None,
                }
            )

    return issues


def validate_single_focus_effects(mod: Mod, tree_id: str, focus_id: str) -> list[dict[str, Any]]:
    """Run SDK `validate_effect()` on one focus's completion_reward."""
    focus = mod.get_focus(tree_id, focus_id, include_vanilla=True)
    if not focus.completion_reward or not focus.completion_reward.strip():
        return []
    found = mod.validate_effect(focus.completion_reward, advice=False)
    return [
        {
            "source": "effect",
            "severity": i.severity,
            "code": i.code,
            "message": i.message,
            "focus_id": focus_id,
            "focus_tree_id": tree_id,
            "file_path": i.file_path,
            "line": i.line,
        }
        for i in found
    ]


def validate_full_mod(mod: Mod, *, stage: str = "build") -> list[dict[str, Any]]:
    """Run full-mod `mod.validate()` and return JSON-friendly issues."""
    valid_stage: Literal["build", "package", "release"] = (
        stage if stage in ("build", "package", "release") else "build"  # type: ignore[assignment]
    )
    issues = mod.validate(stage=valid_stage)
    return [
        {
            "source": "sdk",
            "severity": i.severity,
            "code": i.code,
            "message": i.message,
            "focus_id": i.focus_id,
            "focus_tree_id": i.focus_tree_id,
            "country_tag": i.country_tag,
            "state_id": i.state_id,
            "event_id": i.event_id,
            "file_path": i.file_path,
            "line": i.line,
        }
        for i in issues
    ]


def read_game_error_log(mod_root: Path, log_path: Path | None = None) -> dict[str, Any]:
    """Parse HOI4's `logs/error.log` using hoi4-agent-sdk's game_log reader."""
    candidates = [
        log_path,
        Path.home() / ".local/share/Paradox Interactive/Hearts of Iron IV/logs/error.log",
        Path.home() / "Documents/Paradox Interactive/Hearts of Iron IV/logs/error.log",
    ]
    resolved = next((p for p in candidates if p is not None and p.is_file()), None)
    if resolved is None:
        return {
            "found": False,
            "log_path": None,
            "issues": [],
            "ignored_count": 0,
            "unscoped_count": 0,
        }

    report = parse_hoi4_error_log(resolved, mod_root)
    issues = [
        {
            "source": "game_log",
            "severity": "error",
            "code": entry.error_class or "game_log_error",
            "message": entry.message,
            "focus_id": None,
            "focus_tree_id": None,
            "file_path": entry.relative_path,
            "line": entry.line,
            "timestamp": entry.timestamp,
        }
        for entry in report.entries
    ]
    return {
        "found": True,
        "log_path": str(resolved),
        "issues": issues,
        "ignored_count": report.ignored_entry_count,
        "unscoped_count": report.unscoped_entry_count,
    }
