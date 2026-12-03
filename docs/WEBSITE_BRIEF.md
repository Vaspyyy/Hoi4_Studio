# HOI4 Modding Studio 2.0 — Google Stitch Website Design Brief

Ready-to-feed design system, copy blueprint, and prompts for **[Google Stitch](https://stitch.google.com/)**.

---

## 1. Visual References to Upload into Stitch

Attach these files in Stitch alongside the prompt below so it anchors directly to the real brand and UI:

1. **App Icon (Primary Logo):** `assets/logo_1024.png` *(1024×1024 transparent RGBA, macOS `rx=14/64` squircle — deep pine-teal folded atlas + satin-brass drafting Zirkel + coral pin + 4-point compass star)*
2. **Hero UI Overview Reference:** `concept_ide_overview.png` *(saved in session scratch folder — dark graphite Dockview workspace with Explorer, Focus Tree canvas with vintage emblems, Properties inspector, and bottom status bar)*
3. **Close-Up Canvas & AI Proposal Reference:** `concept_canvas_inspector.png` *(saved in session scratch folder — translucent AI ghost-node proposals, structured visual effect pills, and pinned AI Assistant composer)*

*(Tip: Also capture 2–3 real screenshots of `hoi4-studio` showing the Focus Tree canvas, the WebGL2 World Map, and the AI Studio `Brainstorm | Build` drawer to swap into the final exported HTML/React site!)*

---

## 2. Quick Copy-Paste Prompt for Google Stitch (Desktop Web — Main Landing Page)

Copy everything inside the fenced block below straight into Stitch's prompt box:

```text
Design a sleek, high-craft dark-mode desktop product landing page for "HOI4 Modding Studio 2.0" — a free, open-source, zero-code visual and AI-assisted desktop IDE for creating Hearts of Iron IV mods (Linux, Windows, macOS).

AESTHETIC & TONE:
- Pro desktop studio software craft — think Linear, Raycast, Panic Nova, and Zed crossed with subtle cartographic horology (matching the attached pine-teal folded map & brushed-brass drafting compass app icon).
- True neutral matte charcoal-graphite surfaces (#161719 page canvas, #131416 deep recessed strips, #1b1c1f cards, #222428 elevated inputs/pills) separated by crisp 1px hairlines (#2d3036, subtle #24262a).
- Restrained accents ONLY: warm satin brass (#d5ae6f / #d4aa5a), deep pine-teal (#2b514f / #173534) echoed softly from the app icon, muted emerald (#6cc27a) for accepted/live checks, and dusty slate-lavender (#9499c8) solely for AI ghost-node proposal previews.
- STRICTLY AVOID generic AI startup tropes: NO purple/cyan gradients, NO neon glowing blobs, NO glassmorphism spam, NO bouncy floating 3D widgets, NO gritty WWII/military propaganda imagery, NO fake testimonials or pricing tiers (it is 100% free and open-source).
- Typography: Inter for crisp neutral UI copy (tight negative tracking on headlines, generous muted secondary text #9b9fa8) paired with JetBrains Mono for version tags, IDs, shortcuts, and filenames.
- High signal density, generous whitespace, calm editorial restraint, quiet hairline borders, crisp macOS-style window mockups.

SECTIONS (TOP TO BOTTOM):
1. Sticky Minimal Top Navigation (56px, translucent matte #161719 with 1px bottom border #24262a):
   - Left: Attached macOS app icon (24px) + "HOI4 Studio" + subtle mono badge "v2.0"
   - Center links: Features · AI Studio · World Map · How It Works · Docs
   - Right: Subtle GitHub button (with star/repo icon) + crisp solid light button "Download" (#e6e8ec bg, #131416 text)

2. Hero Section (centered, authoritative, generous vertical breathing room):
   - Eyebrow pill: subtle hairline badge "Open Source · Tauri 2 · v2.0.0 Released"
   - Headline (56–64px Inter, weight 600, tracking -0.03em):
     "Build Hearts of Iron IV mods without touching raw script."
   - Subheadline (18px, #9b9fa8, max-width 620px):
     "A visual, AI-assisted desktop studio for focus trees, events, countries, spirits, characters, and a WebGL2 world map — backed by lossless source-preserving transactions and instant Ctrl+Z undo."
   - CTA row: Primary "Download for Linux / Windows / macOS" + Secondary "View on GitHub" + subtle mono metadata line below: "Standalone archives · Python bundled · Zero raw .txt editing required"
   - Hero Product Showcase: Wide framed desktop application window (16:10, 1px #3d4048 hairline border, deep subtle shadow, tiny top-left pine-teal/brass ambient glow capped at ~8% opacity) showing the 3-pane neutral-graphite IDE: Explorer left, Focus Tree node canvas center with real circular focus emblems & translucent dashed AI ghost-node branch, structured Properties Inspector right with visual effect pills.

3. Compact 4-Column Metric / Architecture Strip (separated by 1px vertical hairlines):
   - "7 Domains" — Focus trees, countries, events, spirits, decisions, characters & map
   - "1,000+ States" — WebGL2 16-bit State-ID atlas with live owner painting
   - "0 Raw Script" — 26 visual effect pills + byte-exact custom logic preservation
   - "1× Ctrl+Z" — Dry-run transaction previews with single-step batch undo

4. Multi-Domain Studio Showcase ("Everything in your mod. Visually connected."):
   - Interactive-looking horizontal pill tab bar (Focus Trees [active] | World Map | Events | Countries | National Spirits | Decisions | Characters).
   - Clean 2-column split panel below: Left (62%) crisp dark IDE viewport frame showing the active domain editor; Right (38%) concise feature explanation + 3 crisp bullet callouts with monospace technical accents (e.g., "DDS / TGA icon gallery", "shared_focus expansion", "In-game tooltip plaque preview").

5. Signature Feature: AI Studio — Two-Stage Workflow ("Think freely. Build safely."):
   - Show a clean side-by-side split / connected flow representing the dual-tab AI Studio drawer (Ctrl+Shift+A, accessible anywhere — no focus click required):
     - Left card: "01 · Brainstorm" (Read-only badge) — A clean chat bubble UI discussing alternate-history lore, crisis chains, and realistic political trade-offs. At the bottom of the assistant reply, highlight the crisp button "Send to Build →".
     - Center subtle connector arrow →
     - Right card: "02 · Build" (Dry-run transaction badge) — Staged Proposal Preview card with green hairline border showing batched multi-domain additions (`+ Country`, `+ Focus Tree`, `+ Focus`, `+ Event with full lore & choices`, `+ National Spirit`, `+ Character`) with `[ Accept All ]` and `[ Reject ]` controls and caption "Reverts cleanly in one Ctrl+Z."
   - Below the split: Horizontal "Bring Your Own Subscription or API" strip with restrained monochrome chips showing supported engines: T3 Code CLI (Antigravity, Claude, Codex, OpenCode) · Claude Code CLI · OpenAI Codex CLI · OpenCode CLI · Gemini CLI · OpenAI-Compatible API · Anthropic API · Gemini API · Offline Fallback.

6. Split Feature Rows (clean asymmetrical bento grid, 1px borders, no drop-shadow soup):
   - Wide Card A (7 cols): **Hardware-Accelerated WebGL2 World Map** — Dark map preview showing clean painted territories across Europe/world, owner color swatches, and an inspector strip with state owner/core assignment chips ("16-bit State-ID PNG atlas · Live unsaved overlay").
   - Narrow Card B (5 cols): **Lossless Visual Effect Pills** — Stack of sleek dark effect cards (`Political Power +50`, `Fire Country Event lux.1 · 1d`, `Add Offsite Civilian Factory +2`) plus a distinct subtle bronze-bordered `Custom Logic (Preserved)` card showing how complex opaque Clausewitz blocks round-trip untouched byte-for-byte.
   - Narrow Card C (5 cols): **Live Validation & -debug Launch** — Clean miniature Problems drawer mockup listing instant overlap/cycle detection (<50 ms), SDK validator diagnostics, and parsed HOI4 `error.log` entries alongside a `▷ Run (-debug)` button.
   - Wide Card D (7 cols): **Built on hoi4-agent-sdk** — Crisp left-to-right minimal block diagram (`Dockview UI` → `stdio JSON-RPC 2.0` → `Command Journal & Undo Stack` → `mod.transaction()` → `Clean Mod Files`) explaining how human edits and AI actions share one validated command engine.

7. Honest Comparison Table ("Right tool for how you build"):
   - Clean 3-column hairline table comparing `Workflow`, `VS Code + CWTools`, and `HOI4 Modding Studio 2.0`:
     - Best for (Hand-writing complex custom Paradox code vs. Visual design, lore, layout & AI-assisted building)
     - Focus tree layout (Manual x/y coordinates vs. Drag-and-drop canvas & connectors)
     - Effects & rewards (Raw script syntax vs. 26 structured visual pills + lossless opaque cards)
     - Map state ownership (Editing history/states/*.txt vs. Click-to-paint WebGL2 world map)
     - AI workflows (Copy-paste chat into .txt files vs. Mod-wide dry-run transactions + 1× Ctrl+Z undo)
     - Multi-file coherence (Manual loc/event/focus wiring vs. Automatic cross-domain ID & .yml loc sync)
   - Keep tone respectful and honest (no dunking on CWTools — state clearly that CWTools wins for hand-authoring bespoke script!).

8. Cross-Platform Download Section (centered dark recessed band #131416 with top/bottom hairlines):
   - Heading: "Download v2.0.0" · Subtitle: "Standalone builds with the Python runtime and hoi4-agent-sdk bundled inside."
   - 3 sleek equal cards side-by-side:
     - Linux (x86_64) — `.tar.gz` + `install.sh` desktop launcher helper
     - Windows (x86_64) — `.zip` (`h4s-studio.exe`)
     - macOS (Apple Silicon arm64) — `.tar.gz` (`.app` bundle)
   - Subtle collapsible/muted unsigned binary notice below + "Or build from source" sleek monospace command bar (`pip install -r studio/backend/requirements.txt && pnpm --dir studio install && pnpm --dir studio run tauri:build`) with a copy icon.

9. Compact FAQ Accordion (4–5 concise questions, clean single column max-width 760px, 1px dividers):
   - "Does it touch or corrupt my existing hand-written mod scripts?"
   - "Do I need to pay for API keys to use AI Studio?"
   - "Does it support Steam Workshop mods?"
   - "What happened to the old PySide6 v1 app and Map Generator?"
   - "Does it work without an internet connection?"

10. Minimal Footer (1px top border):
    - Left: App icon (20px) + "HOI4 Modding Studio" + "v2.0.0"
    - Links: GitHub · Releases · hoi4-agent-sdk · Architecture · Contributing · Report a Bug
    - Bottom micro-disclaimer (#686c75, 11.5px): "Independent open-source community tool. Not affiliated with or endorsed by Paradox Interactive. Hearts of Iron IV is a trademark of Paradox Interactive AB."
```

---

## 3. Exact Design System (`DESIGN.md` Spec for Stitch)

If Stitch offers a **Design System / `DESIGN.md`** editor or token upload, feed this section verbatim:

### Color Palette

| Role | Token | Hex | Usage |
| :--- | :--- | :--- | :--- |
| Deep Surface | `--bg-0` | `#131416` | Recessed bands, download section, code bars, input wells |
| Page Canvas | `--bg-canvas` | `#161719` | Primary page & IDE viewport background |
| Card / Panel | `--bg-1` | `#1b1c1f` | Feature cards, nav bar, sidebars, table surface |
| Elevated Surface | `--bg-2` | `#222428` | Effect pills, secondary buttons, tabs, badges |
| Hover / Active | `--bg-3` | `#2a2c31` | Active tab fill, hovered rows |
| Border (Subtle) | `--border-subtle` | `#24262a` | Row dividers, internal panel separators |
| Border (Default) | `--border` | `#2d3036` | Card outlines, pill outlines, buttons |
| Border (Strong) | `--border-strong` | `#3d4048` | Focused window frames, primary showcase bezel |
| Border (Brass/Custom) | `--border-bronze` | `rgba(186, 166, 126, 0.32)` | Custom opaque logic cards, subtle warm editorial highlight |
| Primary Text | `--text-0` | `#e6e8ec` | Headlines, primary labels, primary solid CTA background |
| Secondary Text | `--text-1` | `#9b9fa8` | Body copy, subheadlines, descriptions |
| Muted / Meta Text | `--text-2` | `#686c75` | Mono metadata, shortcuts, footer disclaimer |
| Brand Teal (Dark) | `--brand-teal-0` | `#173534` | Subtle radial glow under hero mockup (max 8–12% opacity) |
| Brand Teal (Mid) | `--brand-teal-1` | `#2b514f` | Pulled from the app icon tile; restrained accent only |
| Brand Brass | `--brand-brass` | `#d5ae6f` | Pulled from the Zirkel; eyebrows, hairline glints, compass details |
| Brand Coral | `--brand-coral` | `#c16e4d` | Pulled from the map pin; sparing highlight dot |
| Semantic OK | `--ok` | `#6cc27a` | Accepted proposals, staged badge, passing validation |
| Semantic AI Ghost | `--ghost-tint` | `#9499c8` | Dashed ghost-node AI previews & sparkle icon |
| Semantic Warn | `--warn` | `#d4aa5a` | Validation warnings |
| Semantic Error | `--err` | `#d16863` | Validation errors |

### Typography
- **Display & UI Sans:** `Inter Variable` / `Inter` (fallbacks: `system-ui, -apple-system, sans-serif`)
  - OpenType stylistic sets enabled: `font-feature-settings: "cv02", "cv03", "cv04", "cv11";`
  - Hero H1: `56px–64px`, weight `600`, line-height `1.06`, letter-spacing `-0.03em`
  - Section H2: `32px–40px`, weight `600`, line-height `1.14`, letter-spacing `-0.025em`
  - Card H3: `17px–19px`, weight `580`, line-height `1.3`, letter-spacing `-0.01em`
  - Body: `15px–16px`, weight `400`, line-height `1.6`, color `#9b9fa8`
- **Monospace:** `JetBrains Mono Variable` / `JetBrains Mono`
  - Badges, version tags, keyboard shortcuts (`Ctrl+Shift+A`, `Ctrl+Z`, `Ctrl+K`), HOI4 IDs (`lux.1`, `LXR_investigate_manifesto`), CLI snippets, file names.

### Geometry, Borders & Elevation
- **Max content width:** `1160px` (`1280px` for hero IDE frame).
- **Corner radii:** Sharp-precision modern desktop geometry — `6px` small controls/pills, `8px` cards, `10px–12px` window mockups, `21.875%` (`14/64`) macOS squircle on the app icon.
- **Borders over shadows:** Separate surfaces with crisp `1px solid #2d3036` hairlines instead of heavy drop shadows. Reserve shadows (`0 14px 36px rgba(0, 0, 0, 0.6)`) for the floating hero app window and command-palette/modal mockups.
- **Background grid:** Very faint dot matrix (`1px` dots, `#26282e`, `24px` spacing) behind the hero window only — echoing the real Focus Tree canvas.

---

## 4. Real Links & Verified Facts (For Exporting Real HTML/React)

Use these exact verified URLs when wiring buttons after Stitch export:

- **GitHub Repository:** `https://github.com/Vaspyyy/Hoi4_Studio`
- **Latest Release Page:** `https://github.com/Vaspyyy/Hoi4_Studio/releases/latest`
- **v2.0.0 Tag Release:** `https://github.com/Vaspyyy/Hoi4_Studio/releases/tag/v2.0.0`
- **Direct Download Asset Names (published on `v2.0.0` release):**
  - Linux (`x86_64`): `https://github.com/Vaspyyy/Hoi4_Studio/releases/latest/download/HOI4-Modding-Studio-Linux-x86_64.tar.gz`
  - Windows (`x86_64`): `https://github.com/Vaspyyy/Hoi4_Studio/releases/latest/download/HOI4-Modding-Studio-Windows-x86_64.zip`
  - macOS (`arm64`): `https://github.com/Vaspyyy/Hoi4_Studio/releases/latest/download/HOI4-Modding-Studio-macOS-arm64.tar.gz`
- **Underlying SDK:** `https://github.com/Vaspyyy/hoi4-agent-sdk` (`>= 0.7.0`, MIT)
- **Architecture Doc:** `https://github.com/Vaspyyy/Hoi4_Studio/blob/main/docs/H4S_2_0_ARCHITECTURE.md`
- **Contributing Guide:** `https://github.com/Vaspyyy/Hoi4_Studio/blob/main/CONTRIBUTING.md`
- **Bug Reports:** `https://github.com/Vaspyyy/Hoi4_Studio/issues/new/choose`

### Verified FAQ Copy

1. **Does it touch or corrupt my existing hand-written mod scripts?**
   No. Studio 2.0 is backed by `hoi4-agent-sdk`, a source-preserving parser and transaction engine. Known rewards and effects render as structured visual pills, while nested `if`/`limit` or bespoke Clausewitz blocks stay intact as lossless **Custom Logic** cards that round-trip byte-for-byte on save.
2. **Do I need API keys to use AI Studio?**
   No. You can route through **T3 Code CLI** (`Antigravity`, `Claude`, `Codex`, `OpenCode`) or your existing logged-in subscription CLIs (`claude`, `codex`, `opencode`, `gemini`). Standard BYOK HTTP APIs (`OpenAI-compatible`, `Anthropic`, `Gemini`) and a deterministic offline fallback are also supported.
3. **Can it safely inspect or delete mods?**
   Local mods are discovered alongside Steam Workshop mods for read-only reference. Built-in mod deletion removes a local mod folder and its matching Paradox Launcher `.mod` descriptor while strictly blocking Steam Workshop items and directories outside your mod roots.
4. **What happened to the old PySide6 v1 app and Map Generator?**
   The legacy PySide6 app (including the procedural map generator in `src/mapgen/`) remains in the repository under `src/` and can still be launched with `python run.py`.
5. **Does it require an internet connection?**
   No. All visual editors, the WebGL2 world map, DDS/TGA icon loading, live validation, and `-debug` launching run 100% locally. An internet connection is only needed when querying an online AI provider.

---

## 5. Follow-Up Stitch Prompts (Optional Extra Screens)

Once the main landing page looks right in Stitch, use these in the same project to generate matching companion screens:

- **Mobile Responsive Pass:**
  > *"Create the mobile (390px) responsive version of the HOI4 Modding Studio 2.0 landing page using the exact same neutral-graphite palette (#161719 / #1b1c1f), 1px hairlines (#2d3036), Inter + JetBrains Mono typography, and pine-teal/brass accents. Collapse top nav into icon + brand + compact Download pill + menu icon, stack the Brainstorm → Build workflow vertically, make domain tabs horizontally scrollable, and stack the 3 OS download cards cleanly."*

- **Documentation / Quick Start Page:**
  > *"Create a matching Docs & Quick Start page for HOI4 Modding Studio 2.0 in the same matte neutral-graphite design system. Left sticky sidebar (240px) with groups: Getting Started, Workspaces, AI Studio, Validation & Launching, Building from Source. Center prose column (max-width 720px) featuring OS installation tabs (Linux / Windows / macOS), AI Subscription CLI setup cards (T3 Code, Claude, Codex, OpenCode, Gemini, BYOK), keyboard shortcut reference table (Ctrl+K, Ctrl+Shift+A, Ctrl+Z, Ctrl+S), and clean copyable JetBrains Mono code blocks. Right compact 'On this page' outline."*

- **v2.0.0 Release Notes / Changelog Page:**
  > *"Create a matching minimal Changelog page highlighting v2.0.0 (major rewrite from PySide6 to Tauri 2 + React 19 + WebGL2 + AI Studio + new macOS-style Atlas & Zirkel icon) with a crisp timeline rail, subtle monochrome tags (Added, Improved, Architecture), visual before/after icon card, and older v0.5.1–v0.4.2 entries collapsed cleanly below."*
