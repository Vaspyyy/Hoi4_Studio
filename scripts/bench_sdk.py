#!/usr/bin/env python3
"""Benchmark & structural audit harness for hoi4-agent-sdk on real HOI4 mods.

Usage:
    # Full timing + memory benchmark (automatically checks `pulse load` first):
    python3 scripts/bench_sdk.py --discover-presets

    # Structural, compatibility & memory audit only (safe when GPU/machine is busy):
    python3 scripts/bench_sdk.py --discover-presets --structural-only

    # Benchmark a specific mod against origin/main of a local SDK repo:
    python3 scripts/bench_sdk.py --sdk-repo ~/Projekte/hoi4-agent-sdk --sdk-ref origin/main \
        --mod ~/.local/share/Steam/steamapps/workshop/content/394360/2438003901
"""

from __future__ import annotations

import argparse
import json
import os
import resource
import shutil
import subprocess
import sys
import tarfile
import tempfile
import time
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any


STEAM_INSTALL_CANDIDATES = (
    Path.home() / ".local/share/Steam/steamapps/common/Hearts of Iron IV",
    Path.home() / ".steam/steam/steamapps/common/Hearts of Iron IV",
    Path.home()
    / ".var/app/com.valvesoftware.Steam/.local/share/Steam/steamapps/common/Hearts of Iron IV",
)

WORKSHOP_CANDIDATES = (
    Path.home() / ".local/share/Steam/steamapps/workshop/content/394360",
    Path.home() / ".steam/steam/steamapps/workshop/content/394360",
)

USER_MOD_CANDIDATES = (
    Path.home() / ".local/share/Paradox Interactive/Hearts of Iron IV/mod",
    Path.home() / "Documents/Paradox Interactive/Hearts of Iron IV/mod",
)


@dataclass
class ModAuditResult:
    name: str
    path: str
    sdk_version: str
    python_version: str
    structural_only: bool
    counts: dict[str, int] = field(default_factory=dict)
    diagnostics: dict[str, int] = field(default_factory=dict)
    validation: dict[str, int] = field(default_factory=dict)
    timings_ms: dict[str, float] = field(default_factory=dict)
    validation_phases_ms: dict[str, float] = field(default_factory=dict)
    peak_rss_mb: float = 0.0
    snapshot_rss_delta_mb: float = 0.0
    errors: list[str] = field(default_factory=list)


def check_pulse_load() -> tuple[bool, str]:
    """Return (is_quiet, message) using `pulse load` if installed."""
    pulse_bin = shutil.which("pulse")
    if not pulse_bin:
        return True, "pulse not installed (proceeding)"
    proc = subprocess.run(
        [pulse_bin, "load"],
        capture_output=True,
        text=True,
        check=False,
    )
    output = (proc.stdout or proc.stderr or "").strip()
    is_busy = output.lower().startswith("busy:")
    return (not is_busy), output or "quiet"


def detect_hoi4_install(explicit: str | None) -> Path | None:
    if explicit:
        p = Path(explicit).expanduser().resolve()
        return p if p.is_dir() else None
    env = os.environ.get("HOI4_INSTALL")
    if env:
        p = Path(env).expanduser().resolve()
        if p.is_dir():
            return p
    settings_file = Path.home() / ".config/hoi4-modding-studio/settings.json"
    if settings_file.is_file():
        try:
            data = json.loads(settings_file.read_text(encoding="utf-8"))
            cand = data.get("hoi4_install")
            if cand and Path(cand).is_dir():
                return Path(cand).resolve()
        except (OSError, json.JSONDecodeError):
            pass
    for cand in STEAM_INSTALL_CANDIDATES:
        if cand.is_dir():
            return cand.resolve()
    return None


def resolve_sdk_src(
    sdk_src: str | None,
    sdk_repo: str | None,
    sdk_ref: str | None,
) -> tuple[Path | None, Path | None]:
    """Return (pythonpath_src_dir, temp_dir_to_cleanup)."""
    if sdk_src:
        p = Path(sdk_src).expanduser().resolve()
        return p, None
    env_src = os.environ.get("HOI4_SDK_SRC")
    if env_src:
        p = Path(env_src).expanduser().resolve()
        if p.is_dir():
            return p, None
    repo = Path(sdk_repo).expanduser().resolve() if sdk_repo else Path.home() / "Projekte/hoi4-agent-sdk"
    if repo.is_dir():
        if sdk_ref:
            tmp = Path(tempfile.mkdtemp(prefix="h4s-sdk-bench-"))
            archive_proc = subprocess.run(
                ["git", "-C", str(repo), "archive", sdk_ref],
                capture_output=True,
                check=True,
            )
            with tempfile.NamedTemporaryFile(suffix=".tar") as tf:
                tf.write(archive_proc.stdout)
                tf.flush()
                with tarfile.open(tf.name, "r:") as tar:
                    tar.extractall(tmp, filter="data")
            return tmp / "src", tmp
        if (repo / "src" / "hoi4").is_dir():
            return repo / "src", None
    return None, None


def _mod_display_name(mod_dir: Path) -> str:
    desc = mod_dir / "descriptor.mod"
    if desc.is_file():
        try:
            for line in desc.read_text(encoding="utf-8", errors="replace").splitlines():
                stripped = line.strip()
                if stripped.startswith("name="):
                    return stripped.split("=", 1)[1].strip().strip('"')
        except OSError:
            pass
    return mod_dir.name


def discover_preset_mods() -> list[tuple[str, Path]]:
    """Pick a spread of small, medium, and huge real mods installed on disk."""
    found: list[tuple[str, Path]] = []
    seen_real: set[Path] = set()

    def add_if_exists(label: str, path: Path) -> None:
        if path.is_dir():
            real = path.resolve()
            if real not in seen_real:
                seen_real.add(real)
                found.append((label, real))

    # Small / medium local user mods
    for user_dir in USER_MOD_CANDIDATES:
        if not user_dir.is_dir():
            continue
        for candidate in ("malta", "Roma_Invicta", "danzig-opus"):
            p = user_dir / candidate
            if p.is_dir():
                add_if_exists(f"local:{_mod_display_name(p)}", p)

    # Large / huge Steam Workshop overhaul mods
    workshop_targets = (
        ("3506850939", "workshop:Road to 56 Expanded"),
        ("1826643372", "workshop:Equestria at War"),
        ("2438003901", "workshop:The New Order"),
        ("2777392649", "workshop:Millennium Dawn"),
    )
    for ws_root in WORKSHOP_CANDIDATES:
        if not ws_root.is_dir():
            continue
        for item_id, label in workshop_targets:
            p = ws_root / item_id
            if p.is_dir():
                add_if_exists(label, p)
        break

    return found


def _peak_rss_mb() -> float:
    # Linux ru_maxrss is in KiB.
    return round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024.0, 1)


def _current_rss_mb() -> float:
    try:
        for line in Path("/proc/self/status").read_text(encoding="utf-8").splitlines():
            if line.startswith("VmRSS:"):
                kb = int(line.split()[1])
                return round(kb / 1024.0, 1)
    except OSError:
        pass
    return _peak_rss_mb()


def run_single_worker(
    mod_path: Path,
    mod_name: str,
    hoi4_install: Path | None,
    structural_only: bool,
    run_validate: bool,
    run_vocab: bool,
    run_snapshot: bool,
) -> ModAuditResult:
    """Run inside an isolated subprocess so memory and caches are cold."""
    import hoi4
    from hoi4 import Mod
    from hoi4.focus_layout import resolve_focus_positions

    sdk_version = getattr(hoi4, "__version__", "unknown")
    if sdk_version == "unknown":
        # Read from pyproject if loaded straight from archived source tree.
        pyproject = Path(hoi4.__file__).resolve().parents[2] / "pyproject.toml"
        if pyproject.is_file():
            for line in pyproject.read_text(encoding="utf-8").splitlines():
                if line.strip().startswith("version ="):
                    sdk_version = line.split("=", 1)[1].strip().strip('"')
                    break

    res = ModAuditResult(
        name=mod_name,
        path=str(mod_path),
        sdk_version=sdk_version,
        python_version=f"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}",
        structural_only=structural_only,
    )

    def timed(key: str, fn: Any) -> Any:
        print(f"  [{mod_name}] -> {key} (rss={_current_rss_mb():.1f}MB)", file=sys.stderr, flush=True)
        t0 = time.perf_counter()
        val = fn()
        dt_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        if not structural_only:
            res.timings_ms[key] = dt_ms
        print(f"  [{mod_name}] <- {key} done (rss={_current_rss_mb():.1f}MB)", file=sys.stderr, flush=True)
        return val

    try:
        mod = timed(
            "mod_init",
            lambda: Mod(mod_path, hoi4_install=hoi4_install),
        )
    except Exception as exc:  # noqa: BLE001
        res.errors.append(f"Mod.__init__ failed: {type(exc).__name__}: {exc}")
        res.peak_rss_mb = _peak_rss_mb()
        return res

    # Lazy section loads
    section_calls: list[tuple[str, Any]] = [
        ("focus_trees", lambda: mod.list_focus_trees(include_vanilla=False)),
        ("countries", lambda: mod.list_countries(include_vanilla=False)),
        ("states", lambda: mod.list_states(include_vanilla=False)),
        ("events", lambda: mod.list_events(include_vanilla=False)),
        ("ideas", lambda: mod.list_ideas(include_vanilla=False)),
        ("decisions", lambda: mod.list_decisions(include_vanilla=False)),
        ("characters", lambda: mod.list_characters(include_vanilla=False)),
        ("oobs", lambda: mod.list_oobs(include_vanilla=False)),
    ]

    tree_ids: list[str] = []
    for name, fn in section_calls:
        try:
            items = timed(f"load_{name}", fn)
            res.counts[name] = len(items)
            if name == "focus_trees":
                tree_ids = list(items)
        except Exception as exc:  # noqa: BLE001
            res.errors.append(f"{name}: {type(exc).__name__}: {exc}")

    # Resolve focus layout positions across all mod focus trees
    try:
        def _resolve_all_focuses() -> tuple[int, int]:
            total_focuses = 0
            unresolved = 0
            for tid in tree_ids:
                tree = mod.get_focus_tree(tid, include_vanilla=False)
                total_focuses += len(tree.focuses)
                pos = resolve_focus_positions(tree)
                unresolved += len(pos.unresolved)
            return total_focuses, unresolved

        total_focuses, unresolved = timed("focus_layout_all", _resolve_all_focuses)
        res.counts["focuses_total"] = total_focuses
        res.counts["focuses_unresolved_pos"] = unresolved
    except Exception as exc:  # noqa: BLE001
        res.errors.append(f"focus_layout: {type(exc).__name__}: {exc}")

    # Load diagnostics (triggers remaining unloaded sections)
    try:
        diags = timed("load_diagnostics", lambda: list(mod.load_diagnostics))
        res.diagnostics["total"] = len(diags)
        by_sec: dict[str, int] = {}
        for d in diags:
            sec = getattr(d, "section", None) or getattr(d, "code", None) or "other"
            by_sec[sec] = by_sec.get(sec, 0) + 1
        for k, v in sorted(by_sec.items(), key=lambda kv: -kv[1])[:5]:
            res.diagnostics[f"top:{k}"] = v
    except Exception as exc:  # noqa: BLE001
        res.errors.append(f"load_diagnostics: {type(exc).__name__}: {exc}")

    # Game script vocabulary
    if run_vocab and hoi4_install is not None:
        try:
            vocab = timed("game_script_vocabulary", lambda: mod.game_script_vocabulary())
            res.counts["vocab_effects"] = len(vocab.effects)
            res.counts["vocab_triggers"] = len(vocab.triggers)
            res.counts["vocab_modifiers"] = len(vocab.modifiers)
        except Exception as exc:  # noqa: BLE001
            res.errors.append(f"game_script_vocabulary: {type(exc).__name__}: {exc}")

    # Validation (stage="build")
    if run_validate:
        phase_starts: dict[str, float] = {}
        last_phase: list[str | None] = [None]

        def _on_progress(event: Any) -> None:
            now = time.perf_counter()
            prev = last_phase[0]
            if prev is not None and prev in phase_starts and not structural_only:
                res.validation_phases_ms[prev] = round(
                    res.validation_phases_ms.get(prev, 0.0) + (now - phase_starts[prev]) * 1000.0,
                    2,
                )
            phase = str(getattr(event, "phase", "unknown"))
            phase_starts[phase] = now
            last_phase[0] = phase

        try:
            issues = timed(
                "validate_build",
                lambda: mod.validate(stage="build", progress=_on_progress),
            )
            if last_phase[0] and last_phase[0] in phase_starts and not structural_only:
                now = time.perf_counter()
                prev = last_phase[0]
                res.validation_phases_ms[prev] = round(
                    res.validation_phases_ms.get(prev, 0.0) + (now - phase_starts[prev]) * 1000.0,
                    2,
                )
            res.validation["total"] = len(issues)
            res.validation["error"] = sum(1 for i in issues if i.severity == "error")
            res.validation["warning"] = sum(1 for i in issues if i.severity == "warning")
            res.validation["info"] = sum(1 for i in issues if i.severity == "info")
        except Exception as exc:  # noqa: BLE001
            res.errors.append(f"validate_build: {type(exc).__name__}: {exc}")

    # Measure Mod._snapshot() + _restore() memory & speed (undo feasibility test)
    if run_snapshot:
        try:
            rss_before = _current_rss_mb()

            def _snapshot_roundtrip() -> None:
                snap = mod._snapshot()  # noqa: SLF001
                mod._restore(snap)  # noqa: SLF001

            timed("snapshot_restore", _snapshot_roundtrip)
            rss_after = _current_rss_mb()
            res.snapshot_rss_delta_mb = round(max(0.0, rss_after - rss_before), 1)
        except Exception as exc:  # noqa: BLE001
            res.errors.append(f"snapshot_restore: {type(exc).__name__}: {exc}")

    res.peak_rss_mb = _peak_rss_mb()
    return res


def format_report(results: list[ModAuditResult], pulse_msg: str) -> str:
    lines: list[str] = []
    mode = "STRUCTURAL & MEMORY AUDIT (timings skipped)" if all(r.structural_only for r in results) else "FULL BENCHMARK"
    lines.append(f"=== hoi4-agent-sdk Audit — {mode} ===")
    lines.append(f"pulse load: {pulse_msg}")
    if results:
        lines.append(f"SDK: {results[0].sdk_version} | Python: {results[0].python_version}")
    lines.append("")

    for r in results:
        lines.append(f"## {r.name}")
        lines.append(f"   Path: {r.path}")
        c = r.counts
        lines.append(
            "   Entities: "
            f"focus_trees={c.get('focus_trees', 0)} (focuses={c.get('focuses_total', 0)}, "
            f"unresolved_pos={c.get('focuses_unresolved_pos', 0)}), "
            f"countries={c.get('countries', 0)}, states={c.get('states', 0)}, "
            f"events={c.get('events', 0)}, ideas={c.get('ideas', 0)}, "
            f"decisions={c.get('decisions', 0)}, characters={c.get('characters', 0)}, "
            f"oobs={c.get('oobs', 0)}"
        )
        if "vocab_effects" in c:
            lines.append(
                f"   Game Vocabulary: effects={c['vocab_effects']}, "
                f"triggers={c['vocab_triggers']}, modifiers={c['vocab_modifiers']}"
            )
        lines.append(
            f"   Diagnostics: load={r.diagnostics.get('total', 0)} | "
            f"validate(build): total={r.validation.get('total', 0)} "
            f"(err={r.validation.get('error', 0)}, warn={r.validation.get('warning', 0)})"
        )
        lines.append(
            f"   Memory: peak_rss={r.peak_rss_mb:.1f} MB | "
            f"snapshot_delta={r.snapshot_rss_delta_mb:.1f} MB"
        )
        if r.timings_ms:
            timing_parts = [f"{k}={v:.1f}ms" for k, v in r.timings_ms.items()]
            lines.append("   Timings: " + ", ".join(timing_parts))
        if r.errors:
            lines.append("   Errors:")
            for err in r.errors:
                lines.append(f"     - {err}")
        lines.append("")
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Benchmark and audit hoi4-agent-sdk on real HOI4 mods.")
    parser.add_argument("--mod", action="append", default=[], help="Mod directory to audit (repeatable)")
    parser.add_argument("--discover-presets", action="store_true", help="Auto-pick local + Workshop mods")
    parser.add_argument("--hoi4-install", default=None, help="Path to Hearts of Iron IV install")
    parser.add_argument("--sdk-src", default=None, help="Path to hoi4-agent-sdk/src")
    parser.add_argument("--sdk-repo", default=None, help="Path to hoi4-agent-sdk git repo")
    parser.add_argument("--sdk-ref", default="origin/main", help="Git ref to archive from --sdk-repo (default: origin/main)")
    parser.add_argument("--structural-only", action="store_true", help="Skip timing numbers; report entity/diagnostic/memory audit only")
    parser.add_argument("--skip-validate", action="store_true", help="Skip mod.validate(stage='build')")
    parser.add_argument("--skip-vocab", action="store_true", help="Skip game_script_vocabulary() check")
    parser.add_argument("--skip-snapshot", action="store_true", help="Skip Mod._snapshot() memory/speed check")
    parser.add_argument("--per-mod-timeout", type=int, default=120, help="Seconds before aborting a single mod worker (default: 120)")
    parser.add_argument("--ignore-busy", action="store_true", help="Run timing mode even if `pulse load` reports busy")
    parser.add_argument("--json", dest="json_out", default=None, help="Write machine-readable JSON report to path")
    parser.add_argument("--worker", action="store_true", help=argparse.SUPPRESS)
    parser.add_argument("--worker-name", default="", help=argparse.SUPPRESS)
    args = parser.parse_args(argv)

    hoi4_install = detect_hoi4_install(args.hoi4_install)

    if args.worker:
        mod_path = Path(args.mod[0]).resolve()
        res = run_single_worker(
            mod_path=mod_path,
            mod_name=args.worker_name or _mod_display_name(mod_path),
            hoi4_install=hoi4_install,
            structural_only=args.structural_only,
            run_validate=not args.skip_validate,
            run_vocab=not args.skip_vocab,
            run_snapshot=not args.skip_snapshot,
        )
        print(json.dumps(asdict(res)))
        return 0

    is_quiet, pulse_msg = check_pulse_load()
    if not args.structural_only and not is_quiet and not args.ignore_busy:
        print(
            f"Skipping timing benchmark because `pulse load` reported busy:\n  {pulse_msg}\n"
            "Re-run when quiet, pass --structural-only for a non-timing compatibility/memory audit, "
            "or pass --ignore-busy to override.",
            file=sys.stderr,
        )
        return 2

    targets: list[tuple[str, Path]] = []
    for raw in args.mod:
        p = Path(raw).expanduser().resolve()
        targets.append((_mod_display_name(p), p))
    if args.discover_presets or not targets:
        targets.extend(discover_preset_mods())

    if not targets:
        print("No mods found to audit. Pass --mod /path/to/mod.", file=sys.stderr)
        return 1

    sdk_src, tmp_cleanup = resolve_sdk_src(args.sdk_src, args.sdk_repo, args.sdk_ref)
    results: list[ModAuditResult] = []
    try:
        env = os.environ.copy()
        if sdk_src is not None:
            prev = env.get("PYTHONPATH", "")
            env["PYTHONPATH"] = f"{sdk_src}{os.pathsep}{prev}" if prev else str(sdk_src)

        for idx, (label, mod_path) in enumerate(targets):
            cmd = [
                sys.executable,
                str(Path(__file__).resolve()),
                "--worker",
                "--worker-name",
                label,
                "--mod",
                str(mod_path),
            ]
            if hoi4_install is not None:
                cmd.extend(["--hoi4-install", str(hoi4_install)])
            if args.structural_only:
                cmd.append("--structural-only")
            if args.skip_validate:
                cmd.append("--skip-validate")
            if args.skip_snapshot:
                cmd.append("--skip-snapshot")
            # Only measure game_script_vocabulary once (on first mod) unless needed
            if args.skip_vocab or idx > 0:
                cmd.append("--skip-vocab")

            try:
                proc = subprocess.run(
                    cmd,
                    env=env,
                    stdout=subprocess.PIPE,
                    stderr=None,
                    text=True,
                    check=False,
                    timeout=args.per_mod_timeout,
                )
            except subprocess.TimeoutExpired:
                results.append(
                    ModAuditResult(
                        name=label,
                        path=str(mod_path),
                        sdk_version="timeout",
                        python_version="unknown",
                        structural_only=args.structural_only,
                        errors=[f"worker timed out after {args.per_mod_timeout}s"],
                    )
                )
                continue
            if proc.returncode != 0 or not proc.stdout.strip():
                results.append(
                    ModAuditResult(
                        name=label,
                        path=str(mod_path),
                        sdk_version="unknown",
                        python_version="unknown",
                        structural_only=args.structural_only,
                        errors=[f"worker exited {proc.returncode}"],
                    )
                )
                continue
            payload = json.loads(proc.stdout.strip().splitlines()[-1])
            results.append(ModAuditResult(**payload))
    finally:
        if tmp_cleanup is not None:
            shutil.rmtree(tmp_cleanup, ignore_errors=True)

    print(format_report(results, pulse_msg))
    if args.json_out:
        out_path = Path(args.json_out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(
            json.dumps(
                {"pulse_load": pulse_msg, "results": [asdict(r) for r in results]},
                indent=2,
            ),
            encoding="utf-8",
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
