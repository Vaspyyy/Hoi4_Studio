"""Single-owner Mod workspace state, settings persistence, and RPC handlers."""

from __future__ import annotations

import json
import os
import shutil
import sys
from pathlib import Path
from typing import Any

import hoi4
from hoi4 import Focus, Mod
from hoi4.project import (
    create_mod_structure,
    detect_launcher_mod_directory,
    detect_supported_version,
    write_mod_descriptors,
)

from .agent_service import AgentConfig, AgentService, resolve_cli_binary
from .commands import (
    CommandJournal,
    make_create_focus_command,
    make_delete_focus_command,
    make_move_focus_command,
    make_toggle_mutually_exclusive_command,
    make_toggle_prerequisite_command,
    make_update_focus_fields_command,
    make_update_focus_loc_command,
)
from .domain_service import (
    add_event_option_entity,
    create_character_entity,
    create_country_entity,
    create_decision_entity,
    create_event_entity,
    create_idea_entity,
    empty_mod_overview,
    get_mod_overview,
    serialize_character,
    serialize_country,
    serialize_decision,
    serialize_event,
    serialize_idea,
    serialize_state,
    update_character_entity,
    update_country_entity,
    update_decision_entity,
    update_event_entity,
    update_event_option_entity,
    update_idea_entity,
    update_state_entity,
)
from .effects_codec import get_effect_catalog, serialize_effect_pills
from .focus_service import IconResolver, list_focus_trees_summary, serialize_focus_tree
from .launcher_service import launch_hoi4
from .map_service import WorldMapService
from .validation_service import (
    read_game_error_log,
    validate_active_focus_tree,
    validate_full_mod,
    validate_single_focus_effects,
)


STEAM_INSTALL_CANDIDATES = (
    Path.home() / ".local/share/Steam/steamapps/common/Hearts of Iron IV",
    Path.home() / ".steam/steam/steamapps/common/Hearts of Iron IV",
    Path.home()
    / ".var/app/com.valvesoftware.Steam/.local/share/Steam/steamapps/common/Hearts of Iron IV",
)

USER_MOD_CANDIDATES = (
    Path.home() / ".local/share/Paradox Interactive/Hearts of Iron IV/mod",
    Path.home() / "Documents/Paradox Interactive/Hearts of Iron IV/mod",
)

SETTINGS_PATH = Path.home() / ".config/hoi4-modding-studio/studio2.json"
LEGACY_SETTINGS_PATH = Path.home() / ".config/hoi4-modding-studio/settings.json"


def _sdk_version() -> str:
    ver = getattr(hoi4, "__version__", None)
    if ver:
        return str(ver)
    pyproject = Path(hoi4.__file__).resolve().parents[2] / "pyproject.toml"
    if pyproject.is_file():
        for line in pyproject.read_text(encoding="utf-8").splitlines():
            if line.strip().startswith("version ="):
                return line.split("=", 1)[1].strip().strip('"')
    return "0.7.0"


def _mod_display_name(mod_dir: Path) -> str:
    desc = mod_dir / "descriptor.mod"
    if desc.is_file():
        try:
            for line in desc.read_text(encoding="utf-8", errors="replace").splitlines():
                s = line.strip()
                if s.startswith("name="):
                    return s.split("=", 1)[1].strip().strip('"')
        except OSError:
            pass
    return mod_dir.name


class StudioWorkspace:
    """Owns the active hoi4-agent-sdk `Mod`, Undo/Redo journal, icons, and AI service."""

    def __init__(self, *, settings_path: Path = SETTINGS_PATH) -> None:
        self.settings_path = settings_path
        self.hoi4_install: Path | None = None
        self.agent = AgentService()
        self.mod: Mod | None = None
        self.mod_path: Path | None = None
        self.icons: IconResolver | None = None
        self.journal = CommandJournal()
        self.world_map = WorldMapService()
        self._load_settings()

    def _load_settings(self) -> None:
        data: dict[str, Any] = {}
        if self.settings_path.is_file():
            try:
                data = json.loads(self.settings_path.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError):
                data = {}

        # Detect HOI4 install: studio2.json -> env -> legacy studio settings -> Steam paths
        install_candidates: list[Path] = []
        if saved := data.get("hoi4_install"):
            install_candidates.append(Path(saved).expanduser())
        if env := os.environ.get("HOI4_INSTALL"):
            install_candidates.append(Path(env).expanduser())
        if LEGACY_SETTINGS_PATH.is_file():
            try:
                leg = json.loads(LEGACY_SETTINGS_PATH.read_text(encoding="utf-8"))
                if cand := leg.get("hoi4_install"):
                    install_candidates.append(Path(cand).expanduser())
            except (OSError, json.JSONDecodeError):
                pass
        install_candidates.extend(STEAM_INSTALL_CANDIDATES)
        for cand in install_candidates:
            if cand.is_dir():
                self.hoi4_install = cand.resolve()
                break

        ai = data.get("ai") or {}
        if ai.get("provider"):
            loaded_provider = str(ai["provider"])
            loaded_model = str(ai.get("model") or "").strip()
        elif self.settings_path == SETTINGS_PATH and resolve_cli_binary("t3"):
            # On real desktop machines with T3 Code installed, default to T3 Code + Gemini 4 Neon
            loaded_provider = "t3_code"
            loaded_model = "antigravity::gemini-4-neon"
        else:
            loaded_provider = "offline"
            loaded_model = ""
        # Clean up legacy placeholder default if user switched to a subscription CLI
        if (
            loaded_provider in {"t3_code", "claude_cli", "codex_cli", "gemini_cli", "opencode_cli"}
            and loaded_model == "gpt-4.1-mini"
        ):
            loaded_model = "antigravity::gemini-4-neon" if loaded_provider == "t3_code" else ""
        self.agent.config = AgentConfig(
            provider=loaded_provider,
            api_key=str(ai.get("api_key") or ""),
            base_url=str(ai.get("base_url") or "https://api.openai.com/v1"),
            model=loaded_model,
        )

    def _save_settings(self) -> None:
        self.settings_path.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "hoi4_install": str(self.hoi4_install) if self.hoi4_install else None,
            "ai": {
                "provider": self.agent.config.provider,
                "api_key": self.agent.config.api_key,
                "base_url": self.agent.config.base_url,
                "model": self.agent.config.model,
            },
        }
        self.settings_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")

    def _require_mod(self) -> Mod:
        if self.mod is None:
            raise RuntimeError("No mod is currently open.")
        return self.mod

    def _require_icons(self) -> IconResolver:
        if self.icons is None:
            self.icons = IconResolver(self._require_mod())
        return self.icons

    def _workspace_meta(self) -> dict[str, Any]:
        mod = self.mod
        summary = mod.preview_summary() if mod is not None else "No semantic changes detected"
        has_changes = bool(
            mod is not None and summary != "No semantic changes detected"
        )
        return {
            "journal": self.journal.state_dict(),
            "semantic_summary": summary,
            "has_unsaved_changes": has_changes,
        }

    def dispatch(self, method: str, params: dict[str, Any]) -> Any:
        handler = getattr(self, f"rpc_{method}", None)
        if handler is None:
            raise KeyError(f"Unknown RPC method: {method}")
        return handler(params)

    # ── System & Settings ──────────────────────────────────────────

    def rpc_ping(self, _params: dict[str, Any]) -> dict[str, Any]:
        return {
            "ok": True,
            "pid": os.getpid(),
            "python_version": f"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}",
            "sdk_version": _sdk_version(),
            "sdk_file": str(Path(hoi4.__file__).resolve()),
            "hoi4_install": str(self.hoi4_install) if self.hoi4_install else None,
        }

    def rpc_get_settings(self, _params: dict[str, Any]) -> dict[str, Any]:
        return {
            "hoi4_install": str(self.hoi4_install) if self.hoi4_install else "",
            "ai": self.agent.config.to_public_dict(),
        }

    def rpc_update_settings(self, params: dict[str, Any]) -> dict[str, Any]:
        if "hoi4_install" in params:
            raw = str(params["hoi4_install"] or "").strip()
            self.hoi4_install = Path(raw).expanduser().resolve() if raw and Path(raw).expanduser().is_dir() else None
        if ai := params.get("ai"):
            if "provider" in ai:
                self.agent.config.provider = str(ai["provider"])
            if "base_url" in ai:
                self.agent.config.base_url = str(ai["base_url"])
            if "model" in ai:
                self.agent.config.model = str(ai["model"])
            if ai.get("api_key"):
                self.agent.config.api_key = str(ai["api_key"])
            elif ai.get("clear_api_key"):
                self.agent.config.api_key = ""
        self._save_settings()
        return self.rpc_get_settings({})

    # ── Mod Discovery & Project Lifecycle ──────────────────────────

    def rpc_discover_mods(self, _params: dict[str, Any]) -> dict[str, Any]:
        mods: list[dict[str, str]] = []
        seen: set[Path] = set()

        for user_dir in USER_MOD_CANDIDATES:
            if not user_dir.is_dir():
                continue
            for child in sorted(user_dir.iterdir()):
                if child.is_dir() and (child / "descriptor.mod").is_file():
                    real = child.resolve()
                    if real not in seen:
                        seen.add(real)
                        mods.append({"name": _mod_display_name(real), "path": str(real), "source": "local"})

        ws_dir = Path.home() / ".local/share/Steam/steamapps/workshop/content/394360"
        if ws_dir.is_dir():
            for child in sorted(ws_dir.iterdir()):
                if child.is_dir() and (child / "descriptor.mod").is_file():
                    real = child.resolve()
                    if real not in seen:
                        seen.add(real)
                        mods.append({"name": _mod_display_name(real), "path": str(real), "source": "workshop"})

        return {
            "hoi4_install": str(self.hoi4_install) if self.hoi4_install else None,
            "default_mods_dir": str(self._default_mods_dir()),
            "supported_version": detect_supported_version(self.hoi4_install),
            "mods": mods,
        }

    def _default_mods_dir(self) -> Path:
        if self.hoi4_install is not None:
            detected = detect_launcher_mod_directory(self.hoi4_install, require_existing=False)
            if detected is not None:
                return detected
        for cand in USER_MOD_CANDIDATES:
            if cand.is_dir():
                return cand
        return USER_MOD_CANDIDATES[0]

    def rpc_create_mod(self, params: dict[str, Any]) -> dict[str, Any]:
        name = str(params.get("name") or "").strip()
        if not name:
            raise ValueError("Mod name is required.")
        raw_folder = str(params.get("folder_name") or "").strip()
        if not raw_folder:
            raw_folder = "".join(ch if ch.isalnum() or ch in "-_" else "_" for ch in name).strip("_") or "new_mod"
        parent_dir = (
            Path(str(params["parent_dir"])).expanduser().resolve()
            if params.get("parent_dir")
            else self._default_mods_dir()
        )
        parent_dir.mkdir(parents=True, exist_ok=True)
        mod_root = parent_dir / raw_folder
        if mod_root.exists():
            raise FileExistsError(f"A folder named '{raw_folder}' already exists in {parent_dir}.")

        tags_raw = params.get("tags") or ["Alternative History"]
        tags = [str(t).strip() for t in tags_raw if str(t).strip()] or ["Alternative History"]
        version = str(params.get("version") or "1.0").strip()
        supported_version = str(params.get("supported_version") or "").strip() or detect_supported_version(
            self.hoi4_install
        )

        create_mod_structure(mod_root)
        write_mod_descriptors(
            mod_root,
            parent_dir,
            name=name,
            supported_version=supported_version,
            hoi4_install=self.hoi4_install,
            tags=tags,
            version=version,
            launcher_filename=f"{raw_folder}.mod",
        )

        # Open the new mod immediately and optionally seed a starter focus tree.
        opened = self.rpc_open_mod({"mod_path": str(mod_root)})
        starter_tag = str(params.get("starter_country_tag") or "").strip().upper()
        if starter_tag and len(starter_tag) == 3:
            mod = self._require_mod()
            tree_id = f"{starter_tag.lower()}_focus"
            mod.create_focus_tree(tree_id, starter_tag)
            root_id = f"{starter_tag}_new_beginning"
            mod.add_focus(
                tree_id,
                Focus(
                    id=root_id,
                    x=4,
                    y=0,
                    cost=5,
                    icon="GFX_goal_generic_national_unity",
                    completion_reward="add_political_power = 50",
                ),
            )
            mod.set_focus_loc(
                root_id,
                "A New Direction",
                f"Begin charting a new course for {starter_tag}.",
            )
            mod.save()
            opened = self.rpc_open_mod({"mod_path": str(mod_root)})

        return opened

    def rpc_delete_mod(self, params: dict[str, Any]) -> dict[str, Any]:
        raw_path = str(params.get("mod_path") or "").strip()
        if not raw_path:
            raise ValueError("mod_path is required.")
        mod_path = Path(raw_path).expanduser().resolve()
        if not mod_path.is_dir() or not (mod_path / "descriptor.mod").is_file():
            raise ValueError(f"Not a valid HOI4 mod folder (missing descriptor.mod): {mod_path}")

        # Never delete Steam Workshop mods
        if "workshop/content/394360" in str(mod_path).replace("\\", "/"):
            raise PermissionError("Steam Workshop mods cannot be deleted from H4S Studio.")

        allowed_parents = {
            cand.expanduser().resolve()
            for cand in (*USER_MOD_CANDIDATES, self._default_mods_dir())
        }
        is_open_mod = self.mod_path is not None and mod_path == self.mod_path.resolve()
        if mod_path.parent not in allowed_parents and not is_open_mod:
            raise PermissionError(
                f"Refusing to delete mod outside the HOI4 local mods directory: {mod_path}"
            )

        mod_name = _mod_display_name(mod_path)
        removed_descriptors: list[str] = []
        parent = mod_path.parent
        folder_name = mod_path.name
        norm_mod_path = str(mod_path).replace("\\", "/").rstrip("/")

        for desc_file in sorted(parent.glob("*.mod")):
            if not desc_file.is_file():
                continue
            should_remove = desc_file.stem == folder_name
            if not should_remove:
                try:
                    text = desc_file.read_text(encoding="utf-8", errors="replace")
                    for line in text.splitlines():
                        s = line.strip()
                        if s.startswith("path="):
                            target = s.split("=", 1)[1].strip().strip('"').replace("\\", "/").rstrip("/")
                            if (
                                target == norm_mod_path
                                or target == f"mod/{folder_name}"
                                or target.endswith(f"/mod/{folder_name}")
                            ):
                                should_remove = True
                                break
                except OSError:
                    pass
            if should_remove:
                desc_file.unlink()
                removed_descriptors.append(str(desc_file))

        shutil.rmtree(mod_path)

        closed_active = False
        if is_open_mod:
            self.mod = None
            self.mod_path = None
            self.icons = None
            self.journal.reset()
            self.agent.staged.clear()
            self.world_map.clear_cache()
            closed_active = True

        discovered = self.rpc_discover_mods({})
        return {
            "deleted_name": mod_name,
            "deleted_path": str(mod_path),
            "removed_descriptors": removed_descriptors,
            "closed_active": closed_active,
            "mods": discovered["mods"],
            "meta": self._workspace_meta(),
        }

    def rpc_open_mod(self, params: dict[str, Any]) -> dict[str, Any]:
        mod_path = Path(params["mod_path"]).expanduser().resolve()
        if not mod_path.is_dir():
            raise FileNotFoundError(f"Mod folder does not exist: {mod_path}")
        install = (
            Path(params["hoi4_install"]).expanduser().resolve()
            if params.get("hoi4_install")
            else self.hoi4_install
        )
        self.mod = Mod(mod_path, hoi4_install=install)
        self.mod_path = mod_path
        self.icons = IconResolver(self.mod)
        self.journal.reset()
        self.agent.staged.clear()
        self.world_map.clear_cache()

        include_overview = bool(params.get("include_overview", True))
        trees = list_focus_trees_summary(self.mod, include_vanilla=False, icons=self.icons)
        overview = get_mod_overview(self.mod, self.icons) if include_overview else empty_mod_overview()
        return {
            "mod_name": _mod_display_name(mod_path),
            "mod_path": str(mod_path),
            "hoi4_install": str(install) if install else None,
            "trees": trees,
            "overview": overview,
            "overview_loaded": include_overview,
            "meta": self._workspace_meta(),
        }

    def rpc_save_mod(self, _params: dict[str, Any]) -> dict[str, Any]:
        mod = self._require_mod()
        result = mod.save()
        self.journal.mark_saved()
        return {
            "changed": result.changed,
            "written_files": [str(p) for p in result.written_files],
            "dirty_sections": list(result.dirty_sections),
            "message": result.message,
            "meta": self._workspace_meta(),
        }

    def rpc_discard_changes(self, _params: dict[str, Any]) -> dict[str, Any]:
        mod = self._require_mod()
        mod.discard()
        self.journal.reset()
        self.agent.staged.clear()
        icons = self._require_icons()
        return {
            "trees": list_focus_trees_summary(mod, include_vanilla=False, icons=icons),
            "overview": get_mod_overview(mod, icons),
            "meta": self._workspace_meta(),
        }

    # ── Focus Tree Queries & Icons ─────────────────────────────────

    def rpc_list_focus_trees(self, params: dict[str, Any]) -> list[dict[str, Any]]:
        mod = self._require_mod()
        include_vanilla = bool(params.get("include_vanilla", False))
        return list_focus_trees_summary(mod, include_vanilla=include_vanilla, icons=self._require_icons())

    def rpc_get_focus_tree(self, params: dict[str, Any]) -> dict[str, Any]:
        mod = self._require_mod()
        tree_id = str(params["tree_id"])
        include_vanilla = bool(params.get("include_vanilla", True))
        resolve_icons = bool(params.get("resolve_icons", True))
        tree_data = serialize_focus_tree(
            mod,
            tree_id,
            self._require_icons(),
            include_vanilla=include_vanilla,
            resolve_icons=resolve_icons,
        )
        local_issues = validate_active_focus_tree(mod, tree_id)
        return {
            "tree": tree_data,
            "issues": local_issues,
            "meta": self._workspace_meta(),
        }

    def rpc_create_focus_tree(self, params: dict[str, Any]) -> dict[str, Any]:
        mod = self._require_mod()
        tree_id = str(params["tree_id"]).strip()
        country_tag = str(params["country_tag"]).strip().upper()
        mod.create_focus_tree(tree_id, country_tag)
        return {
            "trees": list_focus_trees_summary(mod, include_vanilla=False, icons=self._require_icons()),
            "tree_id": tree_id,
            "meta": self._workspace_meta(),
        }

    def rpc_search_icons(self, params: dict[str, Any]) -> list[dict[str, Any]]:
        icons = self._require_icons()
        query = str(params.get("query") or "")
        limit = int(params.get("limit") or 48)
        return icons.search_goal_icons(query, limit=limit)

    def rpc_effect_catalog(self, _params: dict[str, Any]) -> list[dict[str, Any]]:
        return get_effect_catalog()

    # ── Visual Focus Mutations (All Undoable!) ─────────────────────

    def _tree_mutation_response(self, tree_id: str, selected_focus_id: str | None = None) -> dict[str, Any]:
        mod = self._require_mod()
        return {
            "tree": serialize_focus_tree(mod, tree_id, self._require_icons(), include_vanilla=True),
            "issues": validate_active_focus_tree(mod, tree_id),
            "selected_focus_id": selected_focus_id,
            "meta": self._workspace_meta(),
        }

    def rpc_move_focus(self, params: dict[str, Any]) -> dict[str, Any]:
        mod = self._require_mod()
        tree_id = str(params["tree_id"])
        focus_id = str(params["focus_id"])
        x = int(params["x"])
        y = int(params["y"])
        cmd = make_move_focus_command(mod, tree_id, focus_id, x, y)
        self.journal.execute(mod, cmd)
        return self._tree_mutation_response(tree_id, focus_id)

    def rpc_update_focus(self, params: dict[str, Any]) -> dict[str, Any]:
        mod = self._require_mod()
        tree_id = str(params["tree_id"])
        focus_id = str(params["focus_id"])
        updates: dict[str, Any] = {}
        for key in ("x", "y", "cost", "icon", "relative_position_id", "prerequisites", "mutually_exclusive"):
            if key in params:
                updates[key] = params[key]
        if "reward_pills" in params:
            updates["completion_reward"] = serialize_effect_pills(list(params["reward_pills"] or []))
        if updates:
            cmd = make_update_focus_fields_command(mod, tree_id, focus_id, updates)
            self.journal.execute(mod, cmd)
        return self._tree_mutation_response(tree_id, focus_id)

    def rpc_update_focus_loc(self, params: dict[str, Any]) -> dict[str, Any]:
        mod = self._require_mod()
        tree_id = str(params["tree_id"])
        focus_id = str(params["focus_id"])
        title = str(params.get("title") or "")
        description = str(params.get("description") or "")
        cmd = make_update_focus_loc_command(mod, tree_id, focus_id, title, description)
        self.journal.execute(mod, cmd)
        return self._tree_mutation_response(tree_id, focus_id)

    def rpc_create_focus(self, params: dict[str, Any]) -> dict[str, Any]:
        mod = self._require_mod()
        tree_id = str(params["tree_id"])
        focus_id = str(params["focus_id"]).strip()
        x = int(params.get("x", 0))
        y = int(params.get("y", 0))
        cost = float(params.get("cost", 10))
        icon = str(params.get("icon") or "GFX_goal_generic_national_unity")
        parent_id = params.get("parent_focus_id")
        prereqs = [[str(parent_id)]] if parent_id else []
        title = str(params.get("title") or focus_id)
        description = str(params.get("description") or "")
        focus = Focus(
            id=focus_id,
            x=x,
            y=y,
            cost=cost,
            icon=icon,
            prerequisites=prereqs,
        )
        cmd = make_create_focus_command(mod, tree_id, focus, title, description)
        self.journal.execute(mod, cmd)
        return self._tree_mutation_response(tree_id, focus_id)

    def rpc_delete_focus(self, params: dict[str, Any]) -> dict[str, Any]:
        mod = self._require_mod()
        tree_id = str(params["tree_id"])
        focus_id = str(params["focus_id"])
        cmd = make_delete_focus_command(mod, tree_id, focus_id)
        self.journal.execute(mod, cmd)
        return self._tree_mutation_response(tree_id, None)

    def rpc_toggle_prerequisite(self, params: dict[str, Any]) -> dict[str, Any]:
        mod = self._require_mod()
        tree_id = str(params["tree_id"])
        source_id = str(params["source_id"])
        target_id = str(params["target_id"])
        or_mode = bool(params.get("or_mode", False))
        cmd = make_toggle_prerequisite_command(mod, tree_id, source_id, target_id, or_mode=or_mode)
        self.journal.execute(mod, cmd)
        return self._tree_mutation_response(tree_id, target_id)

    def rpc_toggle_mutually_exclusive(self, params: dict[str, Any]) -> dict[str, Any]:
        mod = self._require_mod()
        tree_id = str(params["tree_id"])
        focus_a_id = str(params["focus_a_id"])
        focus_b_id = str(params["focus_b_id"])
        cmd = make_toggle_mutually_exclusive_command(mod, tree_id, focus_a_id, focus_b_id)
        self.journal.execute(mod, cmd)
        return self._tree_mutation_response(tree_id, focus_a_id)

    def rpc_undo(self, params: dict[str, Any]) -> dict[str, Any]:
        mod = self._require_mod()
        icons = self._require_icons()
        entry = self.journal.undo(mod)
        trees = list_focus_trees_summary(mod, include_vanilla=False, icons=icons)
        tree_ids = {t["id"] for t in trees}
        tree_id = params.get("active_tree_id") or (entry.affected_tree_id if entry else None)
        out: dict[str, Any] = {
            "undone": entry.label if entry else None,
            "trees": trees,
            "overview": get_mod_overview(mod, icons),
            "meta": self._workspace_meta(),
        }
        if tree_id and str(tree_id) in tree_ids:
            out["tree"] = serialize_focus_tree(mod, str(tree_id), icons, include_vanilla=True)
            out["issues"] = validate_active_focus_tree(mod, str(tree_id))
        else:
            out["tree"] = None
            out["issues"] = []
        return out

    def rpc_redo(self, params: dict[str, Any]) -> dict[str, Any]:
        mod = self._require_mod()
        icons = self._require_icons()
        entry = self.journal.redo(mod)
        trees = list_focus_trees_summary(mod, include_vanilla=False, icons=icons)
        tree_ids = {t["id"] for t in trees}
        tree_id = params.get("active_tree_id") or (entry.affected_tree_id if entry else None)
        out: dict[str, Any] = {
            "redone": entry.label if entry else None,
            "trees": trees,
            "overview": get_mod_overview(mod, icons),
            "meta": self._workspace_meta(),
        }
        if tree_id and str(tree_id) in tree_ids:
            out["tree"] = serialize_focus_tree(mod, str(tree_id), icons, include_vanilla=True)
            out["issues"] = validate_active_focus_tree(mod, str(tree_id))
        else:
            out["tree"] = None
            out["issues"] = []
        return out

    # ── Validation & Game Log ──────────────────────────────────────

    def rpc_validate_tree(self, params: dict[str, Any]) -> list[dict[str, Any]]:
        mod = self._require_mod()
        return validate_active_focus_tree(mod, str(params["tree_id"]))

    def rpc_validate_focus_effects(self, params: dict[str, Any]) -> list[dict[str, Any]]:
        mod = self._require_mod()
        return validate_single_focus_effects(mod, str(params["tree_id"]), str(params["focus_id"]))

    def rpc_validate_full_mod(self, params: dict[str, Any]) -> list[dict[str, Any]]:
        mod = self._require_mod()
        stage = str(params.get("stage") or "build")
        return validate_full_mod(mod, stage=stage)

    def rpc_launch_hoi4(self, params: dict[str, Any]) -> dict[str, Any]:
        debug_mode = bool(params.get("debug", True))
        return launch_hoi4(
            self.hoi4_install,
            debug_mode=debug_mode,
            log_path=self.settings_path.parent / "hoi4-launch.log",
        )

    def rpc_read_game_log(self, params: dict[str, Any]) -> dict[str, Any]:
        mod = self._require_mod()
        explicit = Path(params["log_path"]) if params.get("log_path") else None
        return read_game_error_log(mod.mod_root, explicit)

    # ── Scoped Contextual Agent (Ghost Nodes + Pill Proposals) ─────

    def rpc_agent_propose(self, params: dict[str, Any]) -> dict[str, Any]:
        mod = self._require_mod()
        raw_tree = params.get("tree_id")
        tree_id = str(raw_tree).strip() if raw_tree else None
        raw_focus = params.get("selected_focus_id")
        selected_focus_id = str(raw_focus).strip() if raw_focus else None
        prompt = str(params["prompt"]).strip()
        if not prompt:
            raise ValueError("Prompt cannot be empty.")
        proposal = self.agent.propose(mod, tree_id, selected_focus_id, prompt)
        return proposal.to_dict()

    def rpc_agent_accept(self, params: dict[str, Any]) -> dict[str, Any]:
        mod = self._require_mod()
        icons = self._require_icons()
        proposal_id = str(params["proposal_id"])
        proposal, cmd = self.agent.build_accept_command(mod, proposal_id)
        self.journal.execute(mod, cmd)

        trees = list_focus_trees_summary(mod, include_vanilla=False, icons=icons)
        target_tree_id = proposal.tree_id
        if target_tree_id and target_tree_id in {t["id"] for t in trees}:
            res = self._tree_mutation_response(target_tree_id, cmd.affected_focus_id)
        else:
            res = {
                "tree": None,
                "issues": [],
                "selected_focus_id": None,
                "meta": self._workspace_meta(),
            }
        res["trees"] = trees
        res["overview"] = get_mod_overview(mod, icons)
        res["created_trees"] = [t["tree_id"] for t in proposal.proposed_trees]
        res["created_countries"] = [c["tag"] for c in proposal.proposed_countries]
        res["created_events"] = [e["event_id"] for e in proposal.proposed_events]
        res["created_ideas"] = [i["idea_id"] for i in proposal.proposed_ideas]
        res["created_decisions"] = [d["decision_id"] for d in proposal.proposed_decisions]
        res["created_characters"] = [c["character_id"] for c in proposal.proposed_characters]
        return res

    def rpc_agent_reject(self, params: dict[str, Any]) -> dict[str, Any]:
        proposal_id = str(params["proposal_id"])
        return {"rejected": self.agent.reject(proposal_id)}

    def rpc_agent_chat(self, params: dict[str, Any]) -> dict[str, Any]:
        messages = list(params.get("messages") or [])
        active_domain = str(params.get("active_domain") or "focus_trees")
        active_tree_id = str(params["active_tree_id"]) if params.get("active_tree_id") else None
        mod_name = _mod_display_name(self.mod_path) if self.mod_path else None
        return self.agent.chat(
            self.mod,
            mod_name,
            messages,
            active_domain=active_domain,
            active_tree_id=active_tree_id,
        )

    # ── Multi-Domain Visual Editors (Countries, Events, Spirits, Decisions, Characters, Map) ──

    def rpc_get_mod_overview(self, params: dict[str, Any]) -> dict[str, Any]:
        mod = self._require_mod()
        raw_domains = params.get("domains")
        domains = [str(d) for d in raw_domains] if isinstance(raw_domains, list) else None
        return {
            "overview": get_mod_overview(mod, self._require_icons(), domains=domains),
            "domains": domains,
            "meta": self._workspace_meta(),
        }

    def rpc_search_idea_icons(self, params: dict[str, Any]) -> list[dict[str, Any]]:
        icons = self._require_icons()
        query = str(params.get("query") or "")
        limit = int(params.get("limit") or 48)
        return icons.search_idea_icons(query, limit=limit)

    # Countries
    def rpc_get_country(self, params: dict[str, Any]) -> dict[str, Any]:
        mod = self._require_mod()
        return serialize_country(mod, str(params["tag"]), self._require_icons())

    def rpc_create_country(self, params: dict[str, Any]) -> dict[str, Any]:
        mod = self._require_mod()
        icons = self._require_icons()
        country = create_country_entity(mod, params, icons)
        return {
            "country": country,
            "overview": get_mod_overview(mod, icons),
            "meta": self._workspace_meta(),
        }

    def rpc_update_country(self, params: dict[str, Any]) -> dict[str, Any]:
        mod = self._require_mod()
        icons = self._require_icons()
        tag = str(params["tag"])
        country = update_country_entity(mod, tag, params, icons)
        return {
            "country": country,
            "overview": get_mod_overview(mod, icons),
            "meta": self._workspace_meta(),
        }

    # Events
    def rpc_get_event(self, params: dict[str, Any]) -> dict[str, Any]:
        mod = self._require_mod()
        return serialize_event(mod, str(params["event_id"]), self._require_icons())

    def rpc_create_event(self, params: dict[str, Any]) -> dict[str, Any]:
        mod = self._require_mod()
        icons = self._require_icons()
        event = create_event_entity(mod, params, icons)
        return {
            "event": event,
            "overview": get_mod_overview(mod, icons),
            "meta": self._workspace_meta(),
        }

    def rpc_update_event(self, params: dict[str, Any]) -> dict[str, Any]:
        mod = self._require_mod()
        icons = self._require_icons()
        event = update_event_entity(mod, str(params["event_id"]), params, icons)
        return {
            "event": event,
            "overview": get_mod_overview(mod, icons),
            "meta": self._workspace_meta(),
        }

    def rpc_add_event_option(self, params: dict[str, Any]) -> dict[str, Any]:
        mod = self._require_mod()
        icons = self._require_icons()
        event = add_event_option_entity(
            mod,
            str(params["event_id"]),
            str(params.get("name_text") or "New Option"),
            icons,
        )
        return {
            "event": event,
            "overview": get_mod_overview(mod, icons),
            "meta": self._workspace_meta(),
        }

    def rpc_update_event_option(self, params: dict[str, Any]) -> dict[str, Any]:
        mod = self._require_mod()
        icons = self._require_icons()
        event = update_event_option_entity(
            mod,
            str(params["event_id"]),
            int(params["option_index"]),
            params,
            icons,
        )
        return {
            "event": event,
            "overview": get_mod_overview(mod, icons),
            "meta": self._workspace_meta(),
        }

    # National Spirits / Ideas
    def rpc_get_idea(self, params: dict[str, Any]) -> dict[str, Any]:
        mod = self._require_mod()
        return serialize_idea(mod, str(params["idea_id"]), self._require_icons())

    def rpc_create_idea(self, params: dict[str, Any]) -> dict[str, Any]:
        mod = self._require_mod()
        icons = self._require_icons()
        idea = create_idea_entity(mod, params, icons)
        return {
            "idea": idea,
            "overview": get_mod_overview(mod, icons),
            "meta": self._workspace_meta(),
        }

    def rpc_update_idea(self, params: dict[str, Any]) -> dict[str, Any]:
        mod = self._require_mod()
        icons = self._require_icons()
        idea = update_idea_entity(mod, str(params["idea_id"]), params, icons)
        return {
            "idea": idea,
            "overview": get_mod_overview(mod, icons),
            "meta": self._workspace_meta(),
        }

    def rpc_delete_idea(self, params: dict[str, Any]) -> dict[str, Any]:
        mod = self._require_mod()
        icons = self._require_icons()
        mod.delete_idea(str(params["idea_id"]))
        return {
            "overview": get_mod_overview(mod, icons),
            "meta": self._workspace_meta(),
        }

    # Decisions
    def rpc_get_decision(self, params: dict[str, Any]) -> dict[str, Any]:
        mod = self._require_mod()
        return serialize_decision(mod, str(params["decision_id"]), self._require_icons())

    def rpc_create_decision(self, params: dict[str, Any]) -> dict[str, Any]:
        mod = self._require_mod()
        icons = self._require_icons()
        decision = create_decision_entity(mod, params, icons)
        return {
            "decision": decision,
            "overview": get_mod_overview(mod, icons),
            "meta": self._workspace_meta(),
        }

    def rpc_update_decision(self, params: dict[str, Any]) -> dict[str, Any]:
        mod = self._require_mod()
        icons = self._require_icons()
        decision = update_decision_entity(mod, str(params["decision_id"]), params, icons)
        return {
            "decision": decision,
            "overview": get_mod_overview(mod, icons),
            "meta": self._workspace_meta(),
        }

    # Characters
    def rpc_get_character(self, params: dict[str, Any]) -> dict[str, Any]:
        mod = self._require_mod()
        return serialize_character(mod, str(params["character_id"]), self._require_icons())

    def rpc_create_character(self, params: dict[str, Any]) -> dict[str, Any]:
        mod = self._require_mod()
        icons = self._require_icons()
        character = create_character_entity(mod, params, icons)
        return {
            "character": character,
            "overview": get_mod_overview(mod, icons),
            "meta": self._workspace_meta(),
        }

    def rpc_update_character(self, params: dict[str, Any]) -> dict[str, Any]:
        mod = self._require_mod()
        icons = self._require_icons()
        character = update_character_entity(mod, str(params["character_id"]), params, icons)
        return {
            "character": character,
            "overview": get_mod_overview(mod, icons),
            "meta": self._workspace_meta(),
        }

    # States & World Map (WebGL2)
    def rpc_get_world_map(self, _params: dict[str, Any]) -> dict[str, Any]:
        mod = self._require_mod()
        return self.world_map.get_world_map_data(mod)

    def rpc_get_state(self, params: dict[str, Any]) -> dict[str, Any]:
        mod = self._require_mod()
        return serialize_state(mod, int(params["state_id"]), self._require_icons())

    def rpc_update_state(self, params: dict[str, Any]) -> dict[str, Any]:
        mod = self._require_mod()
        icons = self._require_icons()
        state = update_state_entity(mod, int(params["state_id"]), params, icons)
        return {
            "state": state,
            "overview": get_mod_overview(mod, icons),
            "meta": self._workspace_meta(),
        }

    def rpc_set_state_owner(self, params: dict[str, Any]) -> dict[str, Any]:
        mod = self._require_mod()
        icons = self._require_icons()
        state_id = int(params["state_id"])
        tag = str(params["tag"]).strip().upper()
        add_core = bool(params.get("add_core", True))
        mod.set_state_owner(state_id, tag, add_core=add_core)
        return {
            "state": serialize_state(mod, state_id, icons),
            "overview": get_mod_overview(mod, icons),
            "meta": self._workspace_meta(),
        }
