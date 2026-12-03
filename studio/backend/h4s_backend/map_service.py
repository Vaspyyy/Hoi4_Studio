"""Hardware-accelerated WebGL2 World Map texture + state metadata builder."""

from __future__ import annotations

import base64
import csv
import io
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image
from hoi4 import Mod
from hoi4.map_render import (
    load_country_colors,
    load_map_state_data,
    resolve_country_colors,
)


@dataclass
class _CachedBaseMap:
    cache_key: tuple[str, str, int, int]
    width: int
    height: int
    png_data_uri: str
    centroids: dict[int, tuple[float, float]]


def _parse_definition_with_types(
    path: Path,
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Parse definition.csv into sorted uint32 RGB24 keys -> (province_id, kind_code)."""
    rgb_keys: list[int] = []
    prov_ids: list[int] = []
    kind_codes: list[int] = []
    with path.open("r", encoding="utf-8", errors="replace", newline="") as handle:
        reader = csv.reader(handle, delimiter=";")
        for row in reader:
            if len(row) < 5:
                continue
            try:
                pid = int(row[0].strip())
                r = int(row[1].strip())
                g = int(row[2].strip())
                b = int(row[3].strip())
            except ValueError:
                continue
            ptype = row[4].strip().lower()
            # 0 = sea, 1 = land, 2 = lake
            if ptype == "land":
                kind = 1
            elif ptype == "lake":
                kind = 2
            else:
                kind = 0
            rgb_keys.append((r << 16) | (g << 8) | b)
            prov_ids.append(pid)
            kind_codes.append(kind)

    keys_arr = np.array(rgb_keys, dtype=np.uint32)
    ids_arr = np.array(prov_ids, dtype=np.int32)
    kinds_arr = np.array(kind_codes, dtype=np.uint8)
    order = np.argsort(keys_arr)
    return keys_arr[order], ids_arr[order], kinds_arr[order]


class WorldMapService:
    """Encodes HOI4 provinces.bmp -> 16-bit State-ID PNG for WebGL2 LUT shading."""

    def __init__(self) -> None:
        self._cache: _CachedBaseMap | None = None

    def clear_cache(self) -> None:
        self._cache = None

    def _build_base_map(self, mod: Mod, provinces_bmp: Path, definition_csv: Path) -> _CachedBaseMap:
        stat_p = provinces_bmp.stat()
        stat_d = definition_csv.stat()
        cache_key = (str(provinces_bmp), str(definition_csv), stat_p.st_mtime_ns, stat_d.st_mtime_ns)
        if self._cache is not None and self._cache.cache_key == cache_key:
            return self._cache

        map_state = load_map_state_data(mod.mod_root, mod.hoi4_install)
        prov_to_state = map_state.province_to_state

        keys_sorted, prov_ids_sorted, kinds_sorted = _parse_definition_with_types(definition_csv)

        with Image.open(provinces_bmp) as img:
            rgb_img = img.convert("RGB")
            orig_w, orig_h = rgb_img.size
            # Downsample 2x nearest-neighbor so province/state boundaries stay razor-sharp
            # while keeping payload ~120-220 KB and WebGL2 upload <5ms.
            target_w = max(1, orig_w // 2) if orig_w > 2816 else orig_w
            target_h = max(1, orig_h // 2) if orig_h > 1024 else orig_h
            if (target_w, target_h) != (orig_w, orig_h):
                rgb_img = rgb_img.resize((target_w, target_h), Image.Resampling.NEAREST)
            arr = np.asarray(rgb_img, dtype=np.uint8)

        h, w, _ = arr.shape
        rgb24 = (
            (arr[:, :, 0].astype(np.uint32) << 16)
            | (arr[:, :, 1].astype(np.uint32) << 8)
            | arr[:, :, 2].astype(np.uint32)
        )
        flat_rgb = rgb24.ravel()
        pos = np.searchsorted(keys_sorted, flat_rgb)
        clipped = np.minimum(pos, max(0, len(keys_sorted) - 1))
        valid = (len(keys_sorted) > 0) & (keys_sorted[clipped] == flat_rgb)

        flat_prov = np.where(valid, prov_ids_sorted[clipped], 0)
        flat_kind = np.where(valid, kinds_sorted[clipped], 0).astype(np.uint8)

        flat_prov_max = int(np.max(flat_prov)) if flat_prov.size else 0
        max_prov = int(max(flat_prov_max, max(prov_to_state.keys(), default=0)))
        prov_lut = np.zeros(max_prov + 1, dtype=np.uint16)
        for pid, sid in prov_to_state.items():
            if 0 <= pid <= max_prov and 0 <= sid < 65536:
                prov_lut[pid] = sid

        flat_state = prov_lut[np.clip(flat_prov, 0, max_prov)]
        # Ensure ocean/lake pixels never carry a stray state ID
        flat_state = np.where(flat_kind == 1, flat_state, 0).astype(np.uint16)

        # Compute normalized [0..1] state centroids for smooth camera pan-to-state & labels
        max_state = int(np.max(flat_state)) if flat_state.size else 0
        centroids: dict[int, tuple[float, float]] = {}
        if max_state > 0:
            counts = np.bincount(flat_state, minlength=max_state + 1)
            ys = np.repeat(np.arange(h, dtype=np.float64), w)
            xs = np.tile(np.arange(w, dtype=np.float64), h)
            sum_x = np.bincount(flat_state, weights=xs, minlength=max_state + 1)
            sum_y = np.bincount(flat_state, weights=ys, minlength=max_state + 1)
            nonzero = np.nonzero(counts)[0]
            for sid_np in nonzero:
                sid = int(sid_np)
                if sid == 0:
                    continue
                cnt = float(counts[sid])
                centroids[sid] = (round(float(sum_x[sid] / cnt) / w, 5), round(float(sum_y[sid] / cnt) / h, 5))

        out_rgb = np.empty((h, w, 3), dtype=np.uint8)
        state_2d = flat_state.reshape((h, w))
        out_rgb[:, :, 0] = (state_2d & 0xFF).astype(np.uint8)
        out_rgb[:, :, 1] = ((state_2d >> 8) & 0xFF).astype(np.uint8)
        out_rgb[:, :, 2] = flat_kind.reshape((h, w))

        buf = io.BytesIO()
        Image.fromarray(out_rgb, mode="RGB").save(buf, format="PNG", compress_level=4)
        data_uri = "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("ascii")

        cached = _CachedBaseMap(
            cache_key=cache_key,
            width=w,
            height=h,
            png_data_uri=data_uri,
            centroids=centroids,
        )
        self._cache = cached
        return cached

    def get_world_map_data(self, mod: Mod) -> dict[str, Any]:
        """Return WebGL2 State-ID texture + live state owners + country colors."""
        provinces_bmp = mod.resolve_content_path("map/provinces.bmp")
        definition_csv = mod.resolve_content_path("map/definition.csv")
        if (
            provinces_bmp is None
            or not provinces_bmp.is_file()
            or definition_csv is None
            or not definition_csv.is_file()
        ):
            return {
                "available": False,
                "reason": "Could not locate map/provinces.bmp and map/definition.csv. Configure your HOI4 install path in Settings.",
                "width": 0,
                "height": 0,
                "state_id_png_data_uri": None,
                "states": {},
                "country_colors": {},
                "country_names": {},
            }

        base = self._build_base_map(mod, provinces_bmp, definition_csv)

        # Gather base state index from disk, then overlay live in-memory mod states (unsaved edits!)
        raw_index = mod.state_index(include_vanilla=True)
        mod_state_ids = set(mod.list_states(include_vanilla=False))
        states_map: dict[str, dict[str, Any]] = {}
        tags: set[str] = set()
        for entry in raw_index:
            sid = int(entry["id"])
            owner = str(entry.get("owner") or "").upper()
            if owner:
                tags.add(owner)
            cx, cy = base.centroids.get(sid, (0.5, 0.5))
            states_map[str(sid)] = {
                "id": sid,
                "name": str(entry.get("display_name") or entry.get("name") or f"State {sid}"),
                "owner": owner,
                "is_mod_overridden": sid in mod_state_ids or entry.get("source") == "mod",
                "cx": cx,
                "cy": cy,
            }

        for sid in mod_state_ids:
            try:
                live_st = mod.get_state(sid, include_vanilla=False)
            except Exception:  # noqa: BLE001
                continue
            live_owner = str(live_st.owner or "").upper()
            if live_owner:
                tags.add(live_owner)
            cx, cy = base.centroids.get(sid, (0.5, 0.5))
            existing = states_map.get(str(sid))
            display = existing["name"] if existing else (live_st.name or f"State {sid}")
            states_map[str(sid)] = {
                "id": sid,
                "name": display,
                "owner": live_owner,
                "is_mod_overridden": True,
                "cx": cx,
                "cy": cy,
            }

        # Country colors: base file colors + live in-memory mod countries + deterministic fallback
        raw_colors = load_country_colors(mod.mod_root, mod.hoi4_install)
        country_names: dict[str, str] = {}
        for tag in mod.list_countries(include_vanilla=False):
            try:
                c = mod.get_country(tag, include_vanilla=False)
                if c.color:
                    raw_colors[c.tag] = tuple(int(v) for v in c.color)  # type: ignore[assignment]
                if c.name:
                    country_names[c.tag] = c.name
                tags.add(c.tag)
            except Exception:  # noqa: BLE001
                continue

        resolved = resolve_country_colors(raw_colors, tags)
        country_colors_out: dict[str, list[int]] = {
            tag: [int(rgb[0]), int(rgb[1]), int(rgb[2])] for tag, rgb in resolved.items()
        }
        for tag in tags:
            if tag not in country_names:
                loc = (
                    mod.get_loc(f"{tag}_neutrality", default=None)
                    or mod.get_loc(f"{tag}_democratic", default=None)
                    or mod.get_loc(tag, default=None)
                )
                country_names[tag] = loc if isinstance(loc, str) and loc.strip() else tag

        return {
            "available": True,
            "reason": None,
            "width": base.width,
            "height": base.height,
            "state_id_png_data_uri": base.png_data_uri,
            "states": states_map,
            "country_colors": country_colors_out,
            "country_names": country_names,
        }
