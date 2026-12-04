"""HOI4 launcher helpers (launch game with mod, resolve install & logs)."""

from __future__ import annotations

import os
import platform
import re
import shutil
import subprocess
import sys
import threading
from pathlib import Path
from typing import Any

# A game that is still running after this many seconds counts as launched. HOI4 that
# cannot start at all (broken GPU driver, Steam not running) quits within about a second.
EARLY_EXIT_WAIT_SECONDS = 4.0

# After an NVIDIA driver update the new user-space libraries are live at once, but the
# old kernel module stays loaded until a reboot. Every new OpenGL program then quits
# at start ("NVRM: API mismatch" in the kernel log).
NVIDIA_MODULE_VERSION_FILE = Path("/sys/module/nvidia/version")
NVIDIA_LIB_DIRS = (Path("/usr/lib"), Path("/usr/lib64"), Path("/usr/lib/x86_64-linux-gnu"))
_NVIDIA_LIB_RE = re.compile(r"^libnvidia-glcore\.so\.(\d+(?:\.\d+)+)$")


def _version_key(version: str) -> tuple[int, ...]:
    return tuple(int(part) for part in version.split("."))


def nvidia_driver_mismatch(
    module_version_file: Path | None = None,
    lib_dirs: tuple[Path, ...] | None = None,
) -> tuple[str, str] | None:
    """Return `(installed_driver, loaded_kernel_module)` when they differ, else None."""
    module_version_file = module_version_file or NVIDIA_MODULE_VERSION_FILE
    lib_dirs = lib_dirs if lib_dirs is not None else NVIDIA_LIB_DIRS
    try:
        loaded = module_version_file.read_text(encoding="utf-8").strip()
    except OSError:
        return None
    if not loaded:
        return None
    installed: set[str] = set()
    for lib_dir in lib_dirs:
        try:
            names = [p.name for p in lib_dir.iterdir()]
        except OSError:
            continue
        for name in names:
            if match := _NVIDIA_LIB_RE.match(name):
                installed.add(match.group(1))
    if not installed or loaded in installed:
        return None
    return max(installed, key=_version_key), loaded


def _child_env() -> dict[str, str]:
    """Environment for the game, minus the library path a frozen backend adds."""
    env = dict(os.environ)
    if getattr(sys, "frozen", False):
        # PyInstaller points LD_LIBRARY_PATH at its own bundled libraries; the game
        # must not load those. The bootloader keeps the user's value in *_ORIG.
        original = env.pop("LD_LIBRARY_PATH_ORIG", None)
        if original is not None:
            env["LD_LIBRARY_PATH"] = original
        else:
            env.pop("LD_LIBRARY_PATH", None)
    return env


def _last_output_line(log_path: Path | None, limit: int = 200) -> str:
    if log_path is None:
        return ""
    try:
        text = log_path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return ""
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    if not lines:
        return ""
    last = lines[-1]
    return last if len(last) <= limit else last[: limit - 3] + "..."


def _early_exit_error(returncode: int, log_path: Path | None) -> str:
    if mismatch := nvidia_driver_mismatch():
        installed, loaded = mismatch
        return (
            "HOI4 closed right after starting. The NVIDIA driver was updated to "
            f"{installed}, but the running system still uses driver {loaded}. "
            "Restart your PC, then launch again."
        )
    reason = f"exit code {returncode}" if returncode > 0 else f"killed by signal {-returncode}"
    message = f"HOI4 closed right after starting ({reason})."
    if last := _last_output_line(log_path):
        message += f" Last output: {last}"
    if log_path is not None:
        message += f" Full output: {log_path}"
    return message


def spawn_game(
    cmd: list[str],
    cwd: Path,
    *,
    log_path: Path | None = None,
    wait_seconds: float = EARLY_EXIT_WAIT_SECONDS,
) -> dict[str, Any]:
    """Start the game and report a failure when it quits within `wait_seconds`."""
    command = " ".join(cmd)
    log_file = None
    if log_path is not None:
        try:
            log_path.parent.mkdir(parents=True, exist_ok=True)
            log_file = log_path.open("wb")
        except OSError:
            log_file = None
            log_path = None
    try:
        proc = subprocess.Popen(  # noqa: S603
            cmd,
            cwd=str(cwd),
            env=_child_env(),
            # stdin is the backend's RPC pipe: the game must not inherit it.
            stdin=subprocess.DEVNULL,
            stdout=log_file if log_file is not None else subprocess.DEVNULL,
            stderr=subprocess.STDOUT if log_file is not None else subprocess.DEVNULL,
            start_new_session=True,
        )
    except OSError as exc:
        return {
            "launched": False,
            "method": "binary",
            "pid": None,
            "command": command,
            "error": f"Could not start HOI4: {exc}",
        }
    finally:
        if log_file is not None:
            log_file.close()  # the game keeps its own handle

    result: dict[str, Any] = {
        "launched": True,
        "method": "binary",
        "pid": proc.pid,
        "command": command,
        "log_path": str(log_path) if log_path is not None else None,
    }
    try:
        returncode = proc.wait(timeout=wait_seconds)
    except subprocess.TimeoutExpired:
        # Still running: collect its exit status later so it never lingers as a zombie.
        threading.Thread(target=proc.wait, name="hoi4-reaper", daemon=True).start()
        return result
    if returncode == 0:
        # Quit at once without an error, e.g. after handing off to Steam.
        return result
    result.update(
        launched=False,
        pid=None,
        exit_code=returncode,
        error=_early_exit_error(returncode, log_path),
    )
    return result


def launch_hoi4(
    hoi4_install: Path | None,
    *,
    debug_mode: bool = True,
    log_path: Path | None = None,
    wait_seconds: float = EARLY_EXIT_WAIT_SECONDS,
) -> dict[str, Any]:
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
            return spawn_game(cmd, hoi4_install, log_path=log_path, wait_seconds=wait_seconds)

    # Fallback: launch via Steam URL
    opener = shutil.which("xdg-open") if system == "linux" else None
    if opener:
        subprocess.Popen(  # noqa: S603
            [opener, "steam://rungameid/394360"],
            stdin=subprocess.DEVNULL,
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
