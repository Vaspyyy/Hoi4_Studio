import React, { useMemo, useState } from "react";
import { Command, X } from "lucide-react";
import { useStudio } from "../state/studioStore";

interface PaletteItem {
  id: string;
  label: string;
  category: string;
  detail?: string;
  action: () => void;
}

export const CommandPalette: React.FC = () => {
  const {
    paletteOpen,
    setPaletteOpen,
    activeModPath,
    activeTree,
    overview,
    trees,
    mods,
    setActiveDomain,
    openMod,
    openTree,
    openCountry,
    openEvent,
    openIdea,
    openDecision,
    openCharacter,
    openState,
    selectFocus,
    saveMod,
    undo,
    redo,
    launchGame,
    loadGameErrorLog,
    runFullValidation,
    setSettingsOpen,
    setNewModOpen,
    setCompanionOpen,
    setCompanionTab,
  } = useStudio();

  const [query, setQuery] = useState("");

  const items = useMemo<PaletteItem[]>(() => {
    const out: PaletteItem[] = [
      {
        id: "act-companion",
        label: "Open AI Studio: Brainstorm Companion",
        category: "Action",
        detail: "Ctrl+Shift+A",
        action: () => {
          setCompanionTab("brainstorm");
          setCompanionOpen(true);
        },
      },
      {
        id: "act-builder",
        label: "Open AI Studio: Mod Builder (Focuses, Events, Characters, Spirits)",
        category: "Action",
        action: () => {
          setCompanionTab("build");
          setCompanionOpen(true);
        },
      },
      { id: "act-new-mod", label: "New HOI4 Mod", category: "Action", action: () => setNewModOpen(true) },
      { id: "act-save", label: "Save Mod", category: "Action", detail: "Ctrl+S", action: () => void saveMod() },
      { id: "act-undo", label: "Undo", category: "Action", detail: "Ctrl+Z", action: () => void undo() },
      { id: "act-redo", label: "Redo", category: "Action", detail: "Ctrl+Shift+Z", action: () => void redo() },
      { id: "act-run", label: "Launch Hearts of Iron IV (-debug)", category: "Action", action: () => void launchGame() },
      { id: "act-log", label: "Reload HOI4 error.log", category: "Action", action: () => void loadGameErrorLog() },
      { id: "act-val", label: "Run Full SDK Validation", category: "Action", action: () => void runFullValidation() },
      { id: "act-set", label: "Open Studio & BYOK AI Settings", category: "Action", action: () => setSettingsOpen(true) },
    ];

    if (activeModPath) {
      out.push(
        { id: "dom-focus", label: "View: Focus Trees", category: "Workspace", action: () => setActiveDomain("focus_trees") },
        { id: "dom-map", label: "View: Interactive World Map (WebGL2)", category: "Workspace", action: () => setActiveDomain("world_map") },
        { id: "dom-countries", label: "View: Countries", category: "Workspace", action: () => setActiveDomain("countries") },
        { id: "dom-events", label: "View: Events", category: "Workspace", action: () => setActiveDomain("events") },
        { id: "dom-ideas", label: "View: National Spirits", category: "Workspace", action: () => setActiveDomain("ideas") },
        { id: "dom-decisions", label: "View: Decisions", category: "Workspace", action: () => setActiveDomain("decisions") },
        { id: "dom-characters", label: "View: Characters", category: "Workspace", action: () => setActiveDomain("characters") },
      );
    }

    if (activeTree) {
      for (const f of activeTree.focuses) {
        out.push({
          id: `focus-${f.id}`,
          label: f.title,
          category: "Focus",
          detail: f.id,
          action: () => {
            setActiveDomain("focus_trees");
            selectFocus(f.id, true);
          },
        });
      }
    }
    for (const t of trees) {
      out.push({
        id: `tree-${t.id}`,
        label: t.id,
        category: "Focus Tree",
        detail: `${t.focus_count} focuses`,
        action: () => void openTree(t.id),
      });
    }
    if (overview) {
      for (const c of overview.countries) {
        out.push({
          id: `country-${c.tag}`,
          label: c.name,
          category: "Country",
          detail: c.tag,
          action: () => void openCountry(c.tag),
        });
      }
      for (const ev of overview.events) {
        out.push({
          id: `event-${ev.id}`,
          label: ev.title,
          category: "Event",
          detail: ev.id,
          action: () => void openEvent(ev.id),
        });
      }
      for (const idea of overview.ideas) {
        out.push({
          id: `idea-${idea.id}`,
          label: idea.name,
          category: "Spirit",
          detail: idea.id,
          action: () => void openIdea(idea.id),
        });
      }
      for (const dec of overview.decisions) {
        out.push({
          id: `dec-${dec.id}`,
          label: dec.name,
          category: "Decision",
          detail: dec.category,
          action: () => void openDecision(dec.id),
        });
      }
      for (const ch of overview.characters) {
        out.push({
          id: `char-${ch.id}`,
          label: ch.name,
          category: "Character",
          detail: ch.country_tag,
          action: () => void openCharacter(ch.id),
        });
      }
      for (const st of overview.states) {
        out.push({
          id: `state-${st.id}`,
          label: st.name,
          category: "State",
          detail: `#${st.id} · ${st.owner}`,
          action: () => void openState(st.id, true),
        });
      }
    }
    for (const m of mods.filter((x) => x.source === "local")) {
      out.push({
        id: `mod-${m.path}`,
        label: m.name,
        category: "Local Mod",
        action: () => void openMod(m.path),
      });
    }
    return out;
  }, [
    activeModPath,
    activeTree,
    launchGame,
    loadGameErrorLog,
    mods,
    openCharacter,
    openCountry,
    openDecision,
    openEvent,
    openIdea,
    openMod,
    openState,
    openTree,
    overview,
    redo,
    runFullValidation,
    saveMod,
    selectFocus,
    setActiveDomain,
    setCompanionOpen,
    setCompanionTab,
    setNewModOpen,
    setSettingsOpen,
    trees,
    undo,
  ]);

  if (!paletteOpen) return null;

  const q = query.trim().toLowerCase();
  const filtered = items
    .filter(
      (i) =>
        !q ||
        i.label.toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q) ||
        (i.detail ?? "").toLowerCase().includes(q),
    )
    .slice(0, 40);

  return (
    <div className="modal-backdrop" onClick={() => setPaletteOpen(false)}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <Command size={14} />
            <span>Command Palette</span>
          </div>
          <button className="btn icon-only" onClick={() => setPaletteOpen(false)}>
            <X size={14} />
          </button>
        </div>
        <div className="modal-body" style={{ padding: 10 }}>
          <input
            className="input"
            placeholder="Jump to focus, country, event, spirit, decision, state, or command..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
          />
          <div style={{ maxHeight: 360, overflow: "auto", display: "flex", flexDirection: "column", gap: 2 }}>
            {filtered.map((item) => (
              <button
                key={item.id}
                className="list-row"
                onClick={() => {
                  item.action();
                  setPaletteOpen(false);
                  setQuery("");
                }}
              >
                <span>{item.label}</span>
                <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  {item.detail && <span className="mono dim">{item.detail}</span>}
                  <span className="badge">{item.category}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
