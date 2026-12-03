"""H4S 2.0 Studio Backend — Zero-Code Visual + Agentic command daemon over hoi4-agent-sdk."""

from __future__ import annotations

import os
import sys
from pathlib import Path


def ensure_sdk_on_path() -> None:
    """Ensure `hoi4` (hoi4-agent-sdk >= 0.7.0) is importable."""
    try:
        import hoi4  # noqa: F401
        return
    except ImportError:
        pass

    candidates: list[Path] = []
    if env_src := os.environ.get("HOI4_SDK_SRC"):
        candidates.append(Path(env_src).expanduser().resolve())
    candidates.append(Path(__file__).resolve().parents[1] / "sdk")
    candidates.append(Path.home() / "Projekte/hoi4-agent-sdk/src")

    for cand in candidates:
        if (cand / "hoi4").is_dir() and str(cand) not in sys.path:
            sys.path.insert(0, str(cand))
            return


ensure_sdk_on_path()
