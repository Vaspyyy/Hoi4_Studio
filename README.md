# HOI4 Modding Studio 2.0

<p align="center">
  <img src="assets/logo.png" alt="HOI4 Modding Studio" width="148">
</p>

A **zero-code, visual + AI-assisted desktop IDE** for creating *Hearts of Iron IV* mods on **Linux, Windows, and macOS** — built with **Tauri 2**, **React 19 + TypeScript + Dockview**, **WebGL2**, and **[`hoi4-agent-sdk`](https://github.com/Vaspyyy/hoi4-agent-sdk)**.

## Highlights in 2.0

- **Visual Multi-Domain Workspace** — Edit **Focus Trees**, **Countries**, **Events**, **National Spirits**, **Decisions**, **Characters**, and **States** in a calm matte-graphite dockable IDE with zero raw Clausewitz script editing required.
- **Interactive Focus Tree Canvas** — Drag-and-drop grid editing, prerequisite & mutually exclusive connectors, real HOI4 DDS/TGA focus icon picker, in-game tooltip preview plaque, and live `shared_focus` resolution.
- **Hardware-Accelerated WebGL2 World Map** — Explore and paint state ownership & cores directly across 1,000+ states using a 16-bit State-ID atlas with live in-memory updates.
- **Lossless Visual Effect Pills** — Edit rewards and event effects as structured forms & pills while preserving any complex opaque Clausewitz logic byte-for-byte on round-trip save.
- **AI Studio (`Brainstorm` | `Build`)** — Always available from the top bar (`Ctrl+Shift+A`) and pinned Inspector dock — no focus selection needed:
  - **Brainstorm** — Read-only creative companion for lore, alternate-history realism, focus paths, and event chains, with one-click **`Send to Build →`** on every reply.
  - **Build** — Mod-wide agentic builder that creates countries, focus trees, focuses, events with full lore & choices, national spirits, decisions, characters, and state transfers in one transaction.
  - **Safe Dry-Run & Instant Undo** — Every AI build previews inside a transaction (`mod.transaction(save=False)`) before you click **Accept All**, and reverts completely with a single `Ctrl+Z`.
  - **Bring Your Own Subscription or API** — Native **T3 Code CLI** integration (`Antigravity`, `Claude`, `Codex`, `OpenCode`), direct subscription CLIs (`claude`, `codex`, `opencode`, `gemini`), or BYOK HTTP APIs (`OpenAI-compatible`, `Anthropic`, `Gemini`), with live model dropdowns.
- **Live Validation & HOI4 Integration** — Sub-50 ms active-tree overlap/cycle checks, full SDK validator, HOI4 `error.log` parser, safe local mod creation/deletion, and one-click `-debug` launch.

## Quick Start

Download the standalone archive for your platform from [Releases](https://github.com/Vaspyyy/Hoi4_Studio/releases) (Python is bundled — no extra setup required):

- **Linux (`x86_64`)**: Extract `HOI4-Modding-Studio-Linux-x86_64.tar.gz` and run `./h4s-studio` (or `./install.sh` to install the desktop launcher & icon to `~/.local`).
- **Windows (`x86_64`)**: Extract `HOI4-Modding-Studio-Windows-x86_64.zip` and run `h4s-studio.exe`.
- **macOS (`arm64`)**: Extract `HOI4-Modding-Studio-macOS-arm64.tar.gz` and open `HOI4 Modding Studio 2.0.app`.

> **Antivirus / Gatekeeper note:** The bundled Python sidecar is packaged with PyInstaller and is currently unsigned. On Windows/macOS you may need to allow the app on first launch or build directly from source below.

## Building from Source

### Requirements

- **Node.js 22+** & **pnpm**
- **Rust** toolchain (`cargo`) + [Tauri 2 system prerequisites](https://v2.tauri.app/start/prerequisites/)
- **Python 3.11+**

### Build & Run (Studio 2.0)

```bash
# Install Python backend dependencies (Pillow, numpy, hoi4-agent-sdk >= 0.7.0)
pip install -r studio/backend/requirements.txt

# Install frontend dependencies and build the release app
cd studio
pnpm install
pnpm run tauri:build

# Launch
./src-tauri/target/release/h4s-studio

# Optional end-to-end smoke check (Tauri + WebGL2 + Python SDK)
./src-tauri/target/release/h4s-studio --smoke
```

### Tests & Checks

```bash
python -m pytest tests/ studio/backend/tests/
python -m mypy studio/backend/h4s_backend/
python -m ruff check studio/backend/
pnpm --dir studio run typecheck
```

## Legacy v1 (PySide6)

The original PySide6 desktop app remains in `src/` (including the procedural map generator in `src/mapgen/`):

```bash
pip install -r requirements.txt
python run.py
```

See [studio/README.md](studio/README.md), [docs/H4S_2_0_ARCHITECTURE.md](docs/H4S_2_0_ARCHITECTURE.md), and [CONTRIBUTING.md](CONTRIBUTING.md) for architecture and contribution guidelines.
