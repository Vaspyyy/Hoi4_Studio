# HOI4 Modding Studio 2.0 — Architecture & Roadmap

> **Status:** Active Implementation — v2.0 Alpha (Zero-Code Visual + Agentic)
> **Desktop Shell:** **Tauri 2** (decided after side-by-side Wayland + WebGL2 eval against Electron)
> **Backend:** `hoi4-agent-sdk` (>= 0.7.0) · **Workspace:** [`studio/`](../studio/) · **SDK Audit Harness:** [`scripts/bench_sdk.py`](../scripts/bench_sdk.py)

---

## 1. Product Vision & Core Principle

**H4S 1.0** was a collection of PySide6 form tabs backed by hand-rolled parsers and writers that duplicated HOI4 domain rules.

**H4S 2.0** is a **zero-code, visual + agentic creation studio for Hearts of Iron IV** inspired by Unreal Engine and Blender:

- **Users never write or edit raw Clausewitz script.** Paradox script is treated like an engine representation / compiled output managed losslessly by `hoi4-agent-sdk`.
- **Direct visual manipulation** handles structure and layout (Focus Tree canvas, Event Chain graph, WebGL2 World Map, Asset Browser, Context Inspector).
- **Visual logic pills + contextual AI** replace raw text editing for triggers, effects, and nested scopes.
- **One command engine for humans and agents.** Every UI action and every AI proposal flows through the same validated `hoi4-agent-sdk` command layer, with semantic diffs and unified undo/redo.

### What H4S 2.0 explicitly is *not*

VS Code + CWTools already serves modders who want to hand-write Paradox script. H4S 2.0 intentionally **cuts** the entire raw-code IDE track (Clausewitz text editor, syntax folding, LSP, code snippets, bidirectional text↔visual sync) so 100% of engineering effort goes into making visual + agentic HOI4 authoring best-in-class.

---

## 2. System Architecture

```mermaid
flowchart LR
    subgraph Desktop["Desktop Shell (Electron or Tauri 2)"]
        UI["React + TypeScript + Dockview\n(Graphite-Dark Workspace)"]
        Map["WebGL2 World Map\n(Province-ID + 1D Palette Shader)"]
        Canvas["Visual Node Canvases\n(Focus Trees / Event Graphs)"]
        UI --- Map
        UI --- Canvas
    end

    subgraph Sidecar["Studio Backend Daemon (Python · stdio JSON-RPC 2.0)"]
        Router["Typed Command Router\n& Undo/Redo Journal"]
        Agent["Scoped Contextual Agent\n(BYOK LLM -> SDK Transactions)"]
        Watch["File Watcher & Optional MCP Bridge\n(External Agents / Git Sync)"]
        Runner["HOI4 Launcher & Live error.log Tailer"]
    end

    subgraph SDK["hoi4-agent-sdk (>= 0.7.0)"]
        Mod["Mod Facade (Lazy Sections, Layers,\nLossless Patching, Atomic Save)"]
        Val["Validation Engine\n(progress + cancellation)"]
        Vocab["Script Vocabulary & Scopes\n+ Effects Builders + Syntax AST"]
        Assets["Assets, Focus Layout, Map Topology,\nGame Log Parser, Release Gate"]
    end

    Desktop <-->|"Newline-Delimited\nJSON-RPC over stdio"| Router
    Router --> Mod
    Router --> Val
    Router --> Vocab
    Router --> Assets
    Agent --> Router
    Watch --> Router
    Runner --> Assets
```

### Key architectural decisions

1. **Single-owner out-of-process Python sidecar (stdio JSON-RPC 2.0):**
   - Keeps heavy parsing, validation, and Python's GIL completely off the UI thread (critical for mega-mods that take 200–500 MB RSS to load and tens of seconds to fully validate).
   - Zero open TCP ports, zero auth/port conflicts, deterministic lifecycle (stdin EOF cleanly terminates the worker).
   - Allows the exact same backend to serve the desktop UI, the in-app agent, and an optional local MCP server for external coding agents.
2. **Command-pattern Undo/Redo (never `Mod._snapshot()` per click):**
   - `hoi4-agent-sdk`'s `Mod._snapshot()` uses `copy.deepcopy()` across every loaded section. That is ideal for an isolated agent dry-run `transaction()`, and far too heavy for interactive canvas dragging on a 300–500 MB mod.
   - Instead, the Studio Command Router records lightweight inverse operations (`MoveFocus`, `UpdateFocusField`, `AddEffectPill`, `PaintStateOwner`, `ApplyAgentBatch`) so undo/redo is O(1) in time and memory.
3. **Semantic Changes & Lossless Disk Writes:**
   - Users see human-readable semantic changes (*"Focus `GER_autobahn`: position (2,0) → (3,0), +2 Infrastructure in Brandenburg"*) powered by `Mod.preview_summary()`, while `Mod.save()` performs byte-exact, encoding-preserving atomic patching on disk via `hoi4.patching` and `hoi4.textio`.
4. **Drop legacy `src/` cleanly on v2.0:**
   - `hoi4-agent-sdk` 0.7.0 already supersedes 1.0's parser, validator, writers, localisation, and `mapgen/`.
   - Preserve domain lessons from 1.0's [`world_map_tab.py`](../src/tabs/world_map_tab.py) (curved country spine labels, river masks) and [`test_map_launchability.py`](../tests/test_map_launchability.py) before deleting `src/` once v2.0 Alpha is daily-drivable.

---

## 3. Desktop Shell Evaluation: Electron vs. Tauri 2

Both shells were implemented and verified end-to-end in [`spikes/shell-eval/`](../spikes/shell-eval/README.md) on **Linux KDE Plasma Wayland + NVIDIA RTX 3070**, sharing the exact same React 19 + TypeScript + `dockview` frontend and Python `hoi4-agent-sdk` 0.7.0 sidecar.

| Criterion | Electron 44.10.2 | Tauri 2.13.0 |
| :--- | :--- | :--- |
| **Rendering Engine (Linux)** | Bundled Chromium 152 | System WebKitGTK 2.54.3 |
| **Rendering Parity (Win + Linux)** | **Identical Chromium on both OSes** | WebView2 (Chromium) on Windows vs. WebKitGTK (Safari) on Linux |
| **Native Shell Binary Size** | 219 MB binary (~350 MB unpacked dist) | **12 MB single binary** (UI embedded) |
| **Wayland + NVIDIA RTX 3070** | Works natively (`--ozone-platform-hint=auto`; logs 1 Vulkan/Wayland fallback warning, uses OpenGL ES 3.2 ANGLE) | Works natively out of the box (no `WEBKIT_DISABLE_DMABUF_RENDERER` workaround needed on 2.54.3) |
| **WebGL2 + `MAX_TEXTURE_SIZE`** | **PASS** — `32768` (6× HOI4's `5632×2048` map) | **PASS** — `32768` (6× HOI4's `5632×2048` map) |
| **2-Texture Province + Palette Shader** | **PASS** (`rgba=[42, 168, 210, 255]`) | **PASS** (`rgba=[42, 168, 210, 255]`) |
| **Python Sidecar Stdio RPC** | **PASS** (45 mods discovered, `AUH_focus` 53 focuses loaded) | **PASS** (45 mods discovered, `AUH_focus` 53 focuses loaded) |
| **Multi-Monitor / Popout Panels** | Mature Chromium multi-window + `dockview` popouts | Supported via Tauri multi-window, requires extra Wayland/WebKitGTK testing |
| **Repo Languages & Build Chain** | TypeScript + Python (fast JS iteration, no Cargo) | TypeScript + Rust + Python (cold Cargo release build ~61s, incremental ~9s) |
| **Observed Gotchas** | Must unset `ELECTRON_RUN_AS_NODE` when launched from Electron-hosted terminals | Must enable `custom-protocol` Cargo feature to serve embedded `frontendDist` |

### Decision: **Tauri 2**

Tauri 2 was chosen for H4S 2.0:
- **12 MB native shell** vs. 219 MB Electron binary.
- Passed native KDE Wayland + WebGL2 (`32768px` max texture, 2-texture province+palette shader) with zero DMABUF workarounds on WebKitGTK 2.54.3.
- Clean Rust async `spawn_blocking` bridge over stdio JSON-RPC keeps `hoi4-agent-sdk` completely isolated from the UI thread.
- The throwaway `spikes/shell-eval/` comparison has been promoted into the permanent [`studio/`](../studio/) workspace (`studio/frontend`, `studio/src-tauri`, `studio/backend`).

---

## 4. SDK Scale & Memory Audit (`hoi4-agent-sdk` 0.7.0)

> Audited via [`scripts/bench_sdk.py`](../scripts/bench_sdk.py) against real local and Steam Workshop mods on Python 3.14.10.
> *(Wall-clock timing runs are guarded by `pulse load`; re-run `python3 scripts/bench_sdk.py --discover-presets` when the machine is quiet to capture exact millisecond timings.)*

<!-- SDK_AUDIT_RESULTS_START -->
### Verified Structural & Memory Profile (7 real mods, Python 3.14.10, `hoi4-agent-sdk` 0.7.0)

*Game install vocabulary detected from Steam HOI4:* **2,126 effects · 1,631 triggers · 5,379 modifiers** (ready to drive scope-aware visual pills).

| Mod | Focus Trees | Focuses (Unresolved) | Countries | States | Events | Ideas | Decisions | Chars | OOBs | Load Diags | Focus-Only RSS | All-Sections RSS | Full `validate(build)` |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :--- |
| **Danzig** (local) | 1 | 34 (0) | 1 | 1 | 16 | 11 | 5 | 7 | 1 | 0 | 37 MB | 49 MB | 1 finding (0 err) · peak 192 MB |
| **Malta** (local) | 0 | 0 (0) | 3 | 550 | 160 | 0 | 5 | 3 | 0 | 0 | 43 MB | 57 MB | 1,283 findings · peak 214 MB |
| **Roma Invicta** (local) | 2 | 102 (0) | 397 | 2,986 | 2 | 19 | 2,197 | 2,132 | 698 | 0 | 53 MB | 258 MB | 5,024 findings · peak 408 MB |
| **Road to 56 : Expanded** (863 MB) | 46 | 8,667 (0) | 135 | 20 | 1,712 | 3,125 | 1,401 | 1,135 | 16 | 20 | 157 MB | 219 MB | >75s timeout |
| **Equestria at War** (3.1 GB) | 600 | 24,559 (26) | 273 | 1,209 | 14,854 | 12,148 | 5,925 | 4,820 | 929 | 3 | 183 MB | 512 MB | >75s timeout (2.12 GB RSS uncapped) |
| **The New Order** (5.2 GB) | 578 | 15,069 (0) | 513 | 2,525 | 32,392 | 7,652 | 8,709 | 5,926 | 822 | 3 | 142 MB | 689 MB | >75s timeout |
| **Millennium Dawn** (7.3 GB) | 122 | 26,245 (74) | 503 | 1,250 | 12,606 | 12,057 | 6,969 | 2,791 | 848 | 0 | 273 MB | 563 MB | >75s timeout |

**Key empirical takeaways:**
- **Zero crashes across all 7 mods** — including 7.3 GB Millennium Dawn (26,245 focuses, 0 load diagnostics) and 5.2 GB TNO (32,392 events, 3 load diagnostics).
- **Lazy section loading is already viable for mega-mods:** loading only Focus Trees uses **37–53 MB** on normal mods and **142–273 MB** even on 3–7 GB total conversions.
- **Full-mod `validate(stage="build")` is the sole heavy hotspot:** it timed out past 75s on all four mega-mods (and climbed to 2.12 GB RSS on Equestria at War). Interactive editing *must* use targeted single-entity validation, reserving full-mod validation for an explicit background job with `progress=` + `cancelled=`.
- **Real-world mega-mod authoring patterns observed on TNO:** 381 of TNO's 578 focus trees are `shared_focus` wrapper trees (0 inline focuses), and rewards rely heavily on mod-defined `scripted_effects`. H4S 2.0's Focus Canvas must expand `shared_focus` references, and the Visual Pill Builder should index mod-defined `scripted_effects` / `scripted_triggers` as first-class named pills.
<!-- SDK_AUDIT_RESULTS_END -->

### Required `hoi4-agent-sdk` improvements for IDE-grade responsiveness

1. **Targeted single-entity validation (`validate_focus_tree`, `validate_event_file`, `validate_state`):**
   - Full-mod `validate(stage="build")` on multi-gigabyte overhauls (Road to 56, Equestria at War, TNO, Millennium Dawn) is too heavy to run on every click. Interactive editing needs <50 ms local validation on the active entity, while full-mod validation runs asynchronously in the background with `progress=` and `cancelled=` callbacks.
2. **Per-file reload (`reload_file(relative_path)`):**
   - Currently `Mod.discard()` drops *all* unsaved edits. Supporting single-file reload lets external git changes or external agents update untouched files cleanly while preserving the user's unsaved work elsewhere.
3. **Structured Script AST ↔ Visual Pill projection:**
   - Built cleanly on `hoi4.syntax` + `hoi4.script_vocabulary` + `hoi4.script_scopes` so the UI renders scope-valid effect/trigger pills without inventing a second parser.
4. **Avoid `Mod._snapshot()` on interactive edits:**
   - Keep `Mod.transaction()` strictly for dry-run agent batches and explicit "Test Proposal" previews; drive interactive Studio undo/redo via lightweight command objects.

---

## 5. Zero-Code Logic Authoring & Scoped Agentic Loop

Pure forms fail on HOI4's deeply nested scopes (`every_owned_state` → `limit` → `if`). H4S 2.0 solves this with a **4-tier visual + agentic model**:

| Tier | Mechanism | Handles |
| :--- | :--- | :--- |
| **1. Direct Controls** | Canvas drag/snap, prerequisite wires, mutual-exclusion links, icon picker, inline localisation | Position, cost, icons, names, descriptions, tree topology |
| **2. Visual Logic Pills** | Scope-aware block/pill builder fed by `mod.game_script_vocabulary()` and `hoi4.effects` | ~80% of rewards, triggers, modifiers, spirit grants, factories, events, war goals |
| **3. Contextual AI Escape Hatch** | Inline *"Ask AI"* bar on the selected Focus / Event / State / Decision | Complex nested logic, multi-focus branches, entire event chains, auto-fixing validation issues |
| **4. Custom Logic Block Card** | Graceful opaque pill (*"Custom Logic · 12 lines — Explain / Edit with AI"*) | Unrecognized exotic script in imported third-party mods, preserved losslessly |

### How every Agentic Action executes safely

1. User enters a plain-English request scoped to the current selection (e.g., *"Add a 4-focus industrial branch below `GER_four_year_plan` that builds civs in Brandenburg and fires an event"*).
2. The Studio Agent calls **structured `hoi4-agent-sdk` tools only** (no raw shell/filesystem access) inside `mod.transaction(save=False)`.
3. The backend runs `mod.validate_effect()` / targeted validation + `assert_no_visual_overlap()`.
4. The UI previews the result **directly inside the visual editor**:
   - **Ghost focus nodes** on the Focus Canvas,
   - **Highlighted added/modified pills** in the Inspector,
   - **Semantic change list** in the Changes bar.
5. Clicking **Accept** commits the batch as a single undoable command; **Reject** discards the dry run cleanly.

---

## 6. Hardware-Accelerated World Map (WebGL2)

Instead of re-rendering 5632×2048 bitmaps on the CPU in Python:

- Upload `provinces.bmp` once as a GPU integer/RGBA province-ID texture (`5632×2048` fits comfortably inside the verified `32768px` `MAX_TEXTURE_SIZE`).
- Upload a tiny **1D lookup palette texture** mapping each province ID → active overlay color (Political owner, State ID, Terrain, Strategic Region, Supply, Validation heat).
- **Result:** Switching map modes or painting a province/state updates a few bytes of the 1D palette texture and renders in **<1 ms** at 60–120 FPS, with crisp HTML tooltips, victory point markers, and curved country labels layered cleanly on top.

---

## 7. Scope Triage (What's In vs. Deferred vs. Cut)

| Bucket | Features |
| :--- | :--- |
| **v2.0 Alpha ("Focus Studio + Agentic Loop")** | Dockable graphite-dark shell (`dockview`), Content Explorer (Mod + Vanilla layer badge), Focus Tree Canvas (resolved layout, prereqs, mutual exclusion, icons/DDS preview, inline loc, error badges), Visual Effect Pills + Custom Logic Block fallback, Contextual Ghost-Node AI (BYOK), Semantic Changes + Atomic Save, Command Undo/Redo, Clickable Problems panel, Launch HOI4 + Live `error.log` → Problems |
| **v2.1 ("Narrative, Nations & Assets")** | Event Chain Graph, National Spirits / Ideas, Countries, Characters, Decisions, Ideologies, Localisation browser, Unreal-style Asset Browser (DDS/TGA flags, portraits, icons + SDK Gemini/Commons image import) |
| **v2.2 ("World Editor")** | WebGL2 Map Viewport (Political, State, Terrain, Strategic Region, Supply, Validation overlays), interactive province/state/VP/resource/railway editing, Mapgen workspace |
| **v2.3+ ("Deep Domain & Ecosystem")** | OOB / Division / Equipment editors, Bookmarks, Mod Packaging & `hoi4.release_gate`, Git change history, External Agent MCP bridge, Plugin API (designed *only after* 3+ editors exist) |
| **Explicitly Cut** | Native Clausewitz code editor, Clausewitz LSP (belongs in `hoi4-agent-sdk` for VS Code users, not inside H4S), syntax folding/snippets, bidirectional raw-text↔visual sync, `.gui` visual editor, static unreachable-event solver, multi-project single-window complexity (use one project per window) |

---

## 8. Immediate Next Steps

1. **Re-run `python3 scripts/bench_sdk.py --discover-presets`** when the machine is idle (`pulse load` = `quiet`) to capture exact wall-clock timing baselines alongside the structural/memory audit.
2. **Pick the shell wrapper** (Electron vs. Tauri 2) after interactively opening both spikes in [`spikes/shell-eval/`](../spikes/shell-eval/README.md) on KDE Wayland.
3. **Add targeted single-tree validation + per-file reload** to `hoi4-agent-sdk`.
4. **Start Phase 1 (v2.0 Alpha)** on a clean package layout (`studio/frontend` + `studio/backend`) and retire legacy `src/` once Focus Studio + Agentic Loop + Launch HOI4 is daily-drivable.
