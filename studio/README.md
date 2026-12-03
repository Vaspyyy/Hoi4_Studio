# HOI4 Modding Studio 2.0 (Tauri 2)

Zero-code visual + agentic IDE for *Hearts of Iron IV*, powered by **Tauri 2**, **React 19 + TypeScript + Dockview**, **WebGL2**, and **[`hoi4-agent-sdk`](https://github.com/Vaspyyy/hoi4-agent-sdk)** (`>= 0.7.0`).

## Structure

- `frontend/` — Matte neutral-graphite dockable React UI (`Focus Tree Canvas`, `WebGL2 World Map`, `Multi-Domain Workspaces`, `Inspector`, `Content Explorer`, `AI Studio Drawer [Brainstorm | Build]`, `Problems`, `Changes & History`, `Command Palette`).
- `src-tauri/` — Native Tauri 2 Rust desktop shell managing the Python sidecar over stdio JSON-RPC 2.0 (supports both bundled frozen `h4s-backend` binaries and live Python `server.py`).
- `backend/h4s_backend/` — Single-owner Python command daemon wrapping `hoi4-agent-sdk`:
  - `commands.py` — Command-pattern O(1) Undo/Redo journal
  - `effects_codec.py` — Lossless Visual Effect Pill ↔ Clausewitz codec
  - `focus_service.py` — Focus layout resolution, `shared_focus` expansion & DDS/TGA icon cache
  - `domain_service.py` — Countries, events, national spirits, decisions, characters & state CRUD
  - `map_service.py` — 16-bit State-ID PNG atlas builder + live unsaved owner overlay for WebGL2
  - `validation_service.py` — Sub-50 ms active-tree validator + full SDK validation + HOI4 `error.log` parser
  - `agent_service.py` — Read-only Brainstorm companion & mod-wide dry-run Builder (`T3 Code`, `Claude`, `Codex`, `OpenCode`, `Gemini`, BYOK APIs, offline fallback)
  - `launcher_service.py` — HOI4 `-debug` launcher

## Quick commands

Run from `studio/`:

```bash
# Install Python backend deps
pip install -r backend/requirements.txt

# Install frontend deps
pnpm install

# Build frontend + Tauri 2 release binary
pnpm run tauri:build

# Launch H4S 2.0
./src-tauri/target/release/h4s-studio

# Automated end-to-end smoke test (Tauri + WebKitGTK + WebGL2 + Python SDK + DDS icons)
./src-tauri/target/release/h4s-studio --smoke

# Run Python backend test suite
python3 -m pytest backend/tests/
```
