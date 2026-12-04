"""Focus tree projection, shared_focus expansion, and DDS/TGA/PNG icon cache."""

from __future__ import annotations

import base64
import io
import re
from pathlib import Path
from typing import Any

from PIL import Image
from hoi4 import Focus, FocusTree, Mod
from hoi4.assets import find_flag_path
from hoi4.layers import replace_paths
from hoi4.focus_layout import resolve_focus_positions

from .effects_codec import parse_effect_pills


_GFX_COMMENT_OR_STR_RE = re.compile(r'"(?:[^"\\]|\\.)*"|#[^\n]*')
_GFX_SPRITE_START_RE = re.compile(r"\b(?:frameanimated)?spritetype\s*=\s*\{", re.IGNORECASE)
_GFX_BRACE_RE = re.compile(r"[{}]")
_GFX_NAME_RE = re.compile(r'\bname\s*=\s*(?:"([^"]+)"|([^\s{}#]+))', re.IGNORECASE)
_GFX_TEX_RE = re.compile(r'\btexturefile\s*=\s*(?:"([^"]+)"|([^\s{}#]+))', re.IGNORECASE)

# Process-wide cache of vanilla HOI4 install .gfx sprite definitions so switching mods
# never re-scans ~160 vanilla interface/*.gfx files (~22k sprites).
_VANILLA_SPRITE_CACHE: dict[Path, dict[str, str]] = {}


def _strip_gfx_comments(text: str) -> str:
    if "#" not in text:
        return text
    return _GFX_COMMENT_OR_STR_RE.sub(
        lambda m: m.group(0) if m.group(0)[0] == '"' else "",
        text,
    )


def _normalize_rel_texture(raw: str) -> str:
    return raw.replace("\\\\", "/").replace("\\", "/").lstrip("/")


def _extract_sprites_from_gfx_text(text: str, out: dict[str, str]) -> None:
    """Fast brace-aware scanner for spriteType/frameAnimatedSpriteType blocks."""
    if "spritetype" not in text.lower():
        return
    cleaned = _strip_gfx_comments(text)
    pos = 0
    for match in _GFX_SPRITE_START_RE.finditer(cleaned):
        start = match.end()
        if start < pos:
            continue
        close = cleaned.find("}", start)
        if close == -1:
            break
        if cleaned.find("{", start, close) == -1:
            body = cleaned[start:close]
            pos = close + 1
        else:
            depth = 1
            end = len(cleaned)
            pos = end
            for bm in _GFX_BRACE_RE.finditer(cleaned, start):
                if bm.group(0) == "{":
                    depth += 1
                else:
                    depth -= 1
                    if depth == 0:
                        end = bm.start()
                        pos = bm.end()
                        break
            body = cleaned[start:end]

        nm = _GFX_NAME_RE.search(body)
        if nm is None:
            continue
        name = nm.group(1) or nm.group(2)
        if not name or name.endswith("_shine"):
            continue
        tm = _GFX_TEX_RE.search(body)
        if tm is None:
            continue
        tex = tm.group(1) or tm.group(2)
        if tex:
            out[name] = _normalize_rel_texture(tex)


def _scan_root_sprites(root: Path) -> dict[str, str]:
    sprite_to_rel: dict[str, str] = {}
    iface = root / "interface"
    if not iface.is_dir():
        return sprite_to_rel
    for gfx_path in sorted(iface.rglob("*.gfx")):
        try:
            text = gfx_path.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        _extract_sprites_from_gfx_text(text, sprite_to_rel)
    return sprite_to_rel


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
        # Maps sprite name -> (normalized_relative_texture_path, defined_in_mod)
        self._sprite_rel_map: dict[str, tuple[str, bool]] | None = None
        self._path_cache: dict[str, Path | None] = {}
        self._hidden_paths: tuple[Path, ...] | None = None
        self._data_uri_cache: dict[str, str | None] = {}
        self._flag_cache: dict[str, str | None] = {}

    def _get_hidden_paths(self) -> tuple[Path, ...]:
        if self._hidden_paths is None:
            self._hidden_paths = (
                replace_paths(self.mod.mod_root) if self.mod.hoi4_install is not None else ()
            )
        return self._hidden_paths

    def _resolve_texture_path(self, clean_rel: str) -> Path | None:
        if not clean_rel:
            return None
        if clean_rel in self._path_cache:
            return self._path_cache[clean_rel]

        found: Path | None = None
        if self.mod.base_mod_paths:
            try:
                winning = self.mod.resolve_content_path(clean_rel)
                if winning is not None and winning.is_file():
                    found = winning
            except ValueError:
                found = None
        else:
            rel_path = Path(clean_rel)
            if not rel_path.is_absolute() and ".." not in rel_path.parts:
                writable = self.mod.mod_root / rel_path
                if writable.is_file():
                    found = writable
                elif self.mod.hoi4_install is not None and not any(
                    rel_path.is_relative_to(hidden) for hidden in self._get_hidden_paths()
                ):
                    vanilla = self.mod.hoi4_install / rel_path
                    if vanilla.is_file():
                        found = vanilla

        self._path_cache[clean_rel] = found
        return found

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

    def _build_sprite_index(self) -> dict[str, tuple[str, bool]]:
        if self._sprite_rel_map is not None:
            return self._sprite_rel_map

        combined: dict[str, tuple[str, bool]] = {}
        # Scan game first (cached across mods), then base mods, then mod so mod overrides vanilla.
        if self.mod.hoi4_install is not None:
            install_key = self.mod.hoi4_install.resolve()
            vanilla_sprites = _VANILLA_SPRITE_CACHE.get(install_key)
            if vanilla_sprites is None:
                vanilla_sprites = _scan_root_sprites(install_key)
                _VANILLA_SPRITE_CACHE[install_key] = vanilla_sprites
            for name, rel in vanilla_sprites.items():
                combined[name] = (rel, False)

        for base_root in self.mod.base_mod_paths:
            for name, rel in _scan_root_sprites(base_root).items():
                combined[name] = (rel, False)

        for name, rel in _scan_root_sprites(self.mod.mod_root).items():
            combined[name] = (rel, True)

        self._sprite_rel_map = combined
        return combined

    def resolve_data_uri(self, sprite_name: str, *, max_size: int = 64) -> str | None:
        if not sprite_name:
            return None
        cache_key = f"{sprite_name}@{max_size}"
        if cache_key in self._data_uri_cache:
            return self._data_uri_cache[cache_key]

        index = self._build_sprite_index()
        entry = index.get(sprite_name)
        if entry is None:
            self._data_uri_cache[cache_key] = None
            return None

        tex_path = self._resolve_texture_path(entry[0])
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
        matches: list[tuple[int, str, str]] = []
        for name, (rel, is_mod_def) in index.items():
            low = name.lower()
            if "goal" not in low and "focus" not in low and "goals" not in rel.lower():
                continue
            if q and q not in low:
                continue
            # Prefer mod icons first, then shorter/closer names
            matches.append((0 if is_mod_def else 1, name, rel))

        matches.sort(key=lambda item: (item[0], len(item[1]), item[1]))
        results: list[dict[str, Any]] = []
        for _mod_rank, name, rel in matches:
            if len(results) >= limit:
                break
            path = self._resolve_texture_path(rel)
            if path is None:
                continue
            is_mod_file = path.is_relative_to(self.mod.mod_root)
            results.append(
                {
                    "name": name,
                    "source": "mod" if is_mod_file else "vanilla",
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
        matches: list[tuple[int, str, str]] = []
        for name, (rel, is_mod_def) in index.items():
            low = name.lower()
            if not (low.startswith("gfx_idea_") or "ideas" in rel.lower()):
                continue
            if q and q not in low:
                continue
            matches.append((0 if is_mod_def else 1, name, rel))

        matches.sort(key=lambda item: (item[0], len(item[1]), item[1]))
        results: list[dict[str, Any]] = []
        for _mod_rank, name, rel in matches:
            if len(results) >= limit:
                break
            path = self._resolve_texture_path(rel)
            if path is None:
                continue
            is_mod_file = path.is_relative_to(self.mod.mod_root)
            idea_key = name[len("GFX_idea_") :] if name.startswith("GFX_idea_") else name
            results.append(
                {
                    "name": idea_key,
                    "sprite": name,
                    "source": "mod" if is_mod_file else "vanilla",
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
        # First try sprite index (e.g. GFX_portrait_...) when ref looks like a sprite name
        if "/" not in clean and "\\" not in clean and "." not in clean:
            via_sprite = self.resolve_data_uri(clean, max_size=max_size)
            if via_sprite:
                return via_sprite

        cache_key = f"path:{clean}@{max_size}"
        if cache_key in self._data_uri_cache:
            return self._data_uri_cache[cache_key]

        rel = _normalize_rel_texture(clean)
        tex_path = self._resolve_texture_path(rel)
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
