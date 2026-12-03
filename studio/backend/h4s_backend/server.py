#!/usr/bin/env python3
"""Newline-delimited JSON-RPC 2.0 stdio server for H4S 2.0 Tauri backend."""

from __future__ import annotations

import json
import sys
import traceback
from pathlib import Path
from typing import Any

# Allow running directly as `python3 studio/backend/h4s_backend/server.py`
_BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(_BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(_BACKEND_ROOT))

from h4s_backend.workspace import StudioWorkspace  # noqa: E402


def serve_stdio() -> int:
    workspace = StudioWorkspace()
    for raw_line in sys.stdin:
        line = raw_line.strip()
        if not line:
            continue
        req_id: Any = None
        try:
            req = json.loads(line)
            req_id = req.get("id")
            method = str(req["method"])
            params = req.get("params") or {}
            result = workspace.dispatch(method, params)
            resp: dict[str, Any] = {"jsonrpc": "2.0", "id": req_id, "result": result}
        except Exception as exc:  # noqa: BLE001
            resp = {
                "jsonrpc": "2.0",
                "id": req_id,
                "error": {
                    "code": -32000,
                    "message": f"{type(exc).__name__}: {exc}",
                    "data": traceback.format_exc(),
                },
            }
        sys.stdout.write(json.dumps(resp) + "\n")
        sys.stdout.flush()
    return 0


if __name__ == "__main__":
    raise SystemExit(serve_stdio())
