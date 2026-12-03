"""HOI4 launcher helpers (launch game with mod, resolve install & logs)."""

from __future__ import annotations

import platform
import shutil
import subprocess
from pathlib import Path
from typing import Any


def launch_hoi4(hoi4_install: Path | None, *, debug_mode: bool = True) -> dict[str, Any]:
    """Launch Hearts of Iron IV (preferring native binary with `-debug`, falling back to Steam URI)."""
    system = platform.system().lower()
    if hoi4_install is not None:
        if system == "linux":
            binary = hoi4_install / "hoi4"
        elif system == "windows":
            binary = hoi4_install / "hoi4.exe"
        else:
            binary = hoi4_install / "hoi4.app"
        if binary.is_file():
            cmd = [str(binary)]
            if debug_mode:
                cmd.append("-debug")
            proc = subprocess.Popen(  # noqa: S603
                cmd,
                cwd=str(hoi4_install),
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                start_new_session=True,
            )
            return {
                "launched": True,
                "method": "binary",
                "pid": proc.pid,
                "command": " ".join(cmd),
            }

    # Fallback: launch via Steam URL
    opener = shutil.which("xdg-open") if system == "linux" else None
    if opener:
        subprocess.Popen(  # noqa: S603
            [opener, "steam://rungameid/394360"],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            start_new_session=True,
        )
        return {
            "launched": True,
            "method": "steam_uri",
            "pid": None,
            "command": "steam://rungameid/394360",
        }

    return {
        "launched": False,
        "method": "none",
        "pid": None,
        "error": "HOI4 executable not found; set HOI4 install path in Studio Settings.",
    }
