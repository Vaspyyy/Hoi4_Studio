"""Focus tree projection, shared_focus expansion, and DDS/TGA/PNG icon cache."""

from __future__ import annotations

import base64
import io
from pathlib import Path
from typing import Any

from PIL import Image
from hoi4 import Focus, FocusTree, Mod
from hoi4.assets import find_flag_path
from hoi4.focus_layout import resolve_focus_positions
from hoi4.syntax import Assignment, Block, Scalar, parse as parse_syntax

from .effects_codec import parse_effect_pills


def _normalize_prereqs(raw: Any) -> list[list[str]]:
    if not raw:
        return []
    out: list[list[str]] = []
    for entry in raw:
        if isinstance(entry, str):
            out.append([entry])
        elif isinstance(entry, (list, tuple, set)):
            group = [str(x) for x in entry if x]
            if group:
                out.append(group)
    return out


def _normalize_mutually_exclusive(raw: Any) -> list[str]:
    if not raw:
        return []
    out: list[str] = []
    seen: set[str] = set()
    for entry in raw:
        items = [entry] if isinstance(entry, str) else list(entry)
        for x in items:
            s = str(x)
            if s and s not in seen:
                seen.add(s)
                out.append(s)
    return out


class IconResolver:
    """Lazy spriteName -> DDS/TGA/PNG -> cached PNG data-URI resolver across mod + vanilla."""

    def __init__(self, mod: Mod) -> None:
        self.mod = mod
        self._sprite_map: dict[str, Path] | None = None
        self._data_uri_cache: dict[str, str | None] = {}
        self._flag_cache: dict[str, str | None] = {}

    def resolve_flag_data_uri(self, country_tag: str | None) -> str | None:
        if not country_tag:
            return None
        tag = country_tag.strip().upper()
        if tag in self._flag_cache:
            return self._flag_cache[tag]

        roots: list[Path] = [self.mod.mod_root, *self.mod.base_mod_paths]
        if self.mod.hoi4_install:
            roots.append(self.mod.hoi4_install)

        found: Path | None = None
        for root in roots:
            for size in ("medium", "large", "small"):
                for ideol in (None, "neutrality", "democratic", "fascism", "communism"):
                    cand = find_flag_path(root, tag, ideology=ideol, size=size)  # type: ignore[arg-type]
                    if cand is not None and cand.is_file():
                        found = cand
                        break
                if found is not None:
                    break
            if found is not None:
                break

        if found is None:
            self._flag_cache[tag] = None
            return None

        try:
            with Image.open(found) as img:
                rgba = img.convert("RGBA")
                rgba.thumbnail((44, 28), Image.Resampling.LANCZOS)
                buf = io.BytesIO()
                rgba.save(buf, format="PNG")
                uri = "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("ascii")
                self._flag_cache[tag] = uri
                return uri
        except Exception:  # noqa: BLE001
            self._flag_cache[tag] = None
            return None

    def _build_sprite_index(self) -> dict[str, Path]:
        if self._sprite_map is not None:
            return self._sprite_map

        sprite_to_rel: dict[str, str] = {}
        # Scan game first, then mod so mod overrides vanilla sprites.
        roots: list[Path] = []
        if self.mod.hoi4_install:
            roots.append(self.mod.hoi4_install)
        roots.extend(self.mod.base_mod_paths)
        roots.append(self.mod.mod_root)

        for root in roots:
            iface = root / "interface"
            if not iface.is_dir():
                continue
            for gfx_path in sorted(iface.rglob("*.gfx")):
                try:
                    text = gfx_path.read_text(encoding="utf-8", errors="replace")
                except OSError:
                    continue
                if "spriteType" not in text and "SpriteType" not in text:
                    continue
                doc = parse_syntax(text)
                self._walk_sprite_block(doc.root, sprite_to_rel)

        # Resolve winning file paths across layers (mod -> base mods -> vanilla).
        resolved: dict[str, Path] = {}
        for name, rel in sprite_to_rel.items():
            clean_rel = rel.replace("\\", "/").lstrip("/")
            winning = self.mod.resolve_content_path(clean_rel)
            if winning is not None and winning.is_file():
                resolved[name] = winning
        self._sprite_map = resolved
        return resolved

    def _walk_sprite_block(self, block: Block, out: dict[str, str]) -> None:
        for item in block.items:
            if not isinstance(item, Assignment) or not isinstance(item.value, Block):
                continue
            key_low = item.key.value.lower()
            if key_low == "spritetypes":
                self._walk_sprite_block(item.value, out)
            elif key_low in {"spritetype", "frameanimatedspritetype"}:
                name: str | None = None
                texture: str | None = None
                for field in item.value.items:
                    if not isinstance(field, Assignment) or not isinstance(field.value, Scalar):
                        continue
                    fk = field.key.value.lower()
                    if fk == "name":
                        name = field.value.value
                    elif fk == "texturefile":
                        texture = field.value.value
                if name and texture and not name.endswith("_shine"):
                    out[name] = texture

    def resolve_data_uri(self, sprite_name: str, *, max_size: int = 64) -> str | None:
        if not sprite_name:
            return None
        cache_key = f"{sprite_name}@{max_size}"
        if cache_key in self._data_uri_cache:
            return self._data_uri_cache[cache_key]

        index = self._build_sprite_index()
        tex_path = index.get(sprite_name)
        if tex_path is None:
            self._data_uri_cache[cache_key] = None
            return None

        try:
            with Image.open(tex_path) as img:
                rgba = img.convert("RGBA")
                rgba.thumbnail((max_size, max_size), Image.Resampling.LANCZOS)
                buf = io.BytesIO()
                rgba.save(buf, format="PNG")
                uri = "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("ascii")
                self._data_uri_cache[cache_key] = uri
                return uri
        except Exception:  # noqa: BLE001
            self._data_uri_cache[cache_key] = None
            return None

    def search_goal_icons(self, query: str = "", *, limit: int = 48) -> list[dict[str, Any]]:
        index = self._build_sprite_index()
        q = query.strip().lower()
        matches: list[tuple[int, str, Path]] = []
        for name, path in index.items():
            low = name.lower()
            if "goal" not in low and "focus" not in low and "goals" not in str(path).lower():
                continue
            if q and q not in low:
                continue
            # Prefer mod icons first, then shorter/closer names
            is_mod = path.is_relative_to(self.mod.mod_root)
            score = (0 if is_mod else 1, len(name), name)
            matches.append((score[0], name, path))

        matches.sort(key=lambda item: (item[0], len(item[1]), item[1]))
        results: list[dict[str, Any]] = []
        for is_vanilla_flag, name, path in matches[:limit]:
            results.append(
                {
                    "name": name,
                    "source": "mod" if is_vanilla_flag == 0 else "vanilla",
                    "data_uri": self.resolve_data_uri(name, max_size=56),
                    "file_name": path.name,
                }
            )
        return results

    def resolve_idea_icon_uri(self, icon_name: str, *, max_size: int = 56) -> str | None:
        if not icon_name:
            return None
        clean = icon_name.strip()
        for candidate in (
            clean,
            f"GFX_idea_{clean}" if not clean.startswith("GFX_") else clean,
            f"GFX_{clean}" if not clean.startswith("GFX_") else clean,
        ):
            uri = self.resolve_data_uri(candidate, max_size=max_size)
            if uri:
                return uri
        return None

    def search_idea_icons(self, query: str = "", *, limit: int = 48) -> list[dict[str, Any]]:
        index = self._build_sprite_index()
        q = query.strip().lower()
        matches: list[tuple[int, str, Path]] = []
        for name, path in index.items():
            low = name.lower()
            if not (low.startswith("gfx_idea_") or "ideas" in str(path).lower()):
                continue
            if q and q not in low:
                continue
            is_mod = path.is_relative_to(self.mod.mod_root)
            matches.append((0 if is_mod else 1, name, path))

        matches.sort(key=lambda item: (item[0], len(item[1]), item[1]))
        results: list[dict[str, Any]] = []
        for is_vanilla_flag, name, path in matches[:limit]:
            idea_key = name[len("GFX_idea_") :] if name.startswith("GFX_idea_") else name
            results.append(
                {
                    "name": idea_key,
                    "sprite": name,
                    "source": "mod" if is_vanilla_flag == 0 else "vanilla",
                    "data_uri": self.resolve_data_uri(name, max_size=56),
                    "file_name": path.name,
                }
            )
        return results

    def resolve_event_picture_uri(self, picture_name: str, *, max_size: int = 240) -> str | None:
        if not picture_name:
            return None
        return self.resolve_data_uri(picture_name.strip(), max_size=max_size)

    def resolve_portrait_data_uri(self, portrait_ref: str, *, max_size: int = 96) -> str | None:
        if not portrait_ref:
            return None
        clean = portrait_ref.strip().strip('"')
        if not clean:
            return None
        # First try sprite index (e.g. GFX_portrait_...)
        via_sprite = self.resolve_data_uri(clean, max_size=max_size)
        if via_sprite:
            return via_sprite

        cache_key = f"path:{clean}@{max_size}"
        if cache_key in self._data_uri_cache:
            return self._data_uri_cache[cache_key]

        rel = clean.replace("\\", "/").lstrip("/")
        tex_path = self.mod.resolve_content_path(rel)
        if tex_path is None or not tex_path.is_file():
            self._data_uri_cache[cache_key] = None
            return None
        try:
            with Image.open(tex_path) as img:
                rgba = img.convert("RGBA")
                rgba.thumbnail((max_size, max_size), Image.Resampling.LANCZOS)
                buf = io.BytesIO()
                rgba.save(buf, format="PNG")
                uri = "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("ascii")
                self._data_uri_cache[cache_key] = uri
                return uri
        except Exception:  # noqa: BLE001
            self._data_uri_cache[cache_key] = None
            return None


def _expand_shared_focuses(mod: Mod, tree: FocusTree) -> tuple[list[tuple[Focus, str | None]], int]:
    """Return [(focus, source_shared_tree_id_or_None)] including referenced shared_focus branches."""
    entries: list[tuple[Focus, str | None]] = [(f, None) for f in tree.focuses]
    if not tree.shared_focuses:
        return entries, 0

    existing_ids = {f.id for f in tree.focuses}
    shared_roots = set(tree.shared_focuses)
    expanded_count = 0

    # Index shared_focus containers (file trees with kind == "file") in the mod.
    for tid in mod.list_focus_trees(include_vanilla=False):
        if tid == tree.id:
            continue
        candidate = mod.get_focus_tree(tid, include_vanilla=False)
        if candidate.kind != "file":
            continue
        cand_ids = {f.id for f in candidate.focuses}
        if not (cand_ids & shared_roots):
            continue
        # Pull every reachable focus in this shared container starting from shared_roots
        # (including descendants via prerequisites / relative_position_id).
        included: set[str] = set(cand_ids & shared_roots)
        changed = True
        while changed:
            changed = False
            for f in candidate.focuses:
                if f.id in included:
                    continue
                prereq_ids = {p for grp in _normalize_prereqs(f.prerequisites) for p in grp}
                if (prereq_ids & included) or (f.relative_position_id in included):
                    included.add(f.id)
                    changed = True
        for f in candidate.focuses:
            if f.id in included and f.id not in existing_ids:
                existing_ids.add(f.id)
                entries.append((f, candidate.id))
                expanded_count += 1

    return entries, expanded_count


def list_focus_trees_summary(
    mod: Mod,
    *,
    include_vanilla: bool = False,
    icons: IconResolver | None = None,
) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for tid in mod.list_focus_trees(include_vanilla=include_vanilla):
        tree = mod.get_focus_tree(tid, include_vanilla=include_vanilla)
        out.append(
            {
                "id": tree.id,
                "country_tag": tree.country_tag,
                "flag_data_uri": (
                    icons.resolve_flag_data_uri(tree.country_tag)
                    if icons is not None and tree.country_tag
                    else None
                ),
                "kind": tree.kind,
                "focus_count": len(tree.focuses),
                "shared_focus_roots": list(tree.shared_focuses),
                "is_vanilla": bool(
                    tree.path is not None and not tree.path.is_relative_to(mod.mod_root)
                ),
            }
        )
    return out


def serialize_focus_tree(
    mod: Mod,
    tree_id: str,
    icons: IconResolver,
    *,
    include_vanilla: bool = True,
    resolve_icons: bool = True,
) -> dict[str, Any]:
    tree = mod.get_focus_tree(tree_id, include_vanilla=include_vanilla)
    entries, expanded_shared = _expand_shared_focuses(mod, tree)

    # Build a synthetic FocusTree view if shared focuses were expanded so focus_layout resolves all coords.
    layout_tree = (
        FocusTree(
            id=tree.id,
            country_tag=tree.country_tag,
            focuses=[f for f, _ in entries],
            path=tree.path,
            kind=tree.kind,
        )
        if expanded_shared > 0
        else tree
    )
    layout = resolve_focus_positions(layout_tree)

    focuses_out: list[dict[str, Any]] = []
    for focus, shared_source in entries:
        rx, ry = layout.positions.get(focus.id, (focus.x, focus.y))
        title = mod.get_loc(focus.id, default=None)
        desc = mod.get_loc(f"{focus.id}_desc", default=None)
        icon_name = focus.icon or ""
        focuses_out.append(
            {
                "id": focus.id,
                "title": title if isinstance(title, str) else focus.id,
                "description": desc if isinstance(desc, str) else "",
                "has_loc": isinstance(title, str),
                "x": rx,
                "y": ry,
                "raw_x": focus.x,
                "raw_y": focus.y,
                "relative_position_id": focus.relative_position_id,
                "cost": focus.cost,
                "icon": icon_name,
                "icon_data_uri": (
                    icons.resolve_data_uri(icon_name, max_size=56)
                    if resolve_icons and icon_name
                    else None
                ),
                "prerequisites": _normalize_prereqs(focus.prerequisites),
                "mutually_exclusive": _normalize_mutually_exclusive(focus.mutually_exclusive),
                "reward_pills": parse_effect_pills(focus.completion_reward),
                "has_available": bool(focus.available),
                "has_bypass": bool(focus.bypass),
                "kind": focus.kind,
                "shared_source_tree": shared_source,
                "editable": shared_source is None
                and (tree.path is None or tree.path.is_relative_to(mod.mod_root)),
            }
        )

    return {
        "id": tree.id,
        "country_tag": tree.country_tag,
        "flag_data_uri": icons.resolve_flag_data_uri(tree.country_tag),
        "kind": tree.kind,
        "path": str(tree.path) if tree.path else None,
        "editable": tree.path is None or tree.path.is_relative_to(mod.mod_root),
        "shared_focus_roots": list(tree.shared_focuses),
        "expanded_shared_count": expanded_shared,
        "focuses": focuses_out,
        "unresolved_positions": sorted(layout.unresolved),
    }
