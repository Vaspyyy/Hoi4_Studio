import React from "react";
import {
  FileWarning,
  FolderPlus,
  Play,
  Redo2,
  RotateCcw,
  Save,
  Search,
  Settings,
  Sparkles,
  Undo2,
} from "lucide-react";
import { useStudio } from "../state/studioStore";
import { StudioEmblem } from "./StudioEmblem";

export const TopBar: React.FC = () => {
  const {
    mods,
    activeModPath,
    activeTree,
    meta,
    busyText,
    openMod,
    undo,
    redo,
    saveMod,
    discardChanges,
    launchGame,
    loadGameErrorLog,
    setPaletteOpen,
    setSettingsOpen,
    setNewModOpen,
    proposal,
    companionOpen,
    setCompanionOpen,
  } = useStudio();

  const { journal, has_unsaved_changes } = meta;
  const localMods = mods.filter((m) => m.source === "local");

  const handleModSelect = (value: string) => {
    if (value === "__new__") {
      setNewModOpen(true);
      return;
    }
    if (value) void openMod(value);
  };

  return (
    <header className="topbar">
      <div className="topbar-group">
        <div className="brand-mark">
          <StudioEmblem size={20} />
          <span>HOI4 Studio 2.0</span>
        </div>

        <div className="sep" />

        <div className="mod-select-wrap">
          <span className="dim" style={{ fontSize: 11.5 }}>Mod:</span>
          {activeTree?.flag_data_uri && (
            <img
              className="flag-thumb"
              src={activeTree.flag_data_uri}
              alt={activeTree.country_tag ?? ""}
            />
          )}
          <select
            className="mod-select"
            value={activeModPath ?? ""}
            onChange={(e) => handleModSelect(e.target.value)}
            aria-label="Active mod project"
          >
            <option value="" disabled>
              Select a mod...
            </option>
            {localMods.map((m) => (
              <option key={m.path} value={m.path}>
                {m.name}
              </option>
            ))}
            <option value="__new__">+ New Mod...</option>
          </select>
        </div>

        <button
          className="btn ghost-btn icon-only"
          onClick={() => setNewModOpen(true)}
          title="New HOI4 Mod"
        >
          <FolderPlus size={14} />
        </button>

        <div className="sep" />

        <button
          className="btn ghost-btn icon-only"
          disabled={!journal.can_undo}
          title={journal.undo_label ? `Undo: ${journal.undo_label} (Ctrl+Z)` : "Undo (Ctrl+Z)"}
          onClick={() => void undo()}
        >
          <Undo2 size={14} />
        </button>
        <button
          className="btn ghost-btn icon-only"
          disabled={!journal.can_redo}
          title={journal.redo_label ? `Redo: ${journal.redo_label} (Ctrl+Shift+Z)` : "Redo (Ctrl+Shift+Z)"}
          onClick={() => void redo()}
        >
          <Redo2 size={14} />
        </button>

        <div className="sep" />

        <button
          className={`btn ${has_unsaved_changes ? "primary" : "ghost-btn"}`}
          disabled={!has_unsaved_changes}
          onClick={() => void saveMod()}
          title="Save mod (Ctrl+S)"
        >
          <Save size={13} />
          <span>{has_unsaved_changes ? `Save (${journal.undo_count})` : "Save"}</span>
        </button>

        {has_unsaved_changes && (
          <button
            className="btn danger icon-only"
            title="Discard unsaved changes"
            onClick={() => void discardChanges()}
          >
            <RotateCcw size={13} />
          </button>
        )}

        <div className="sep" />

        <button
          className="btn ghost-btn"
          onClick={() => void launchGame()}
          title="Launch Hearts of Iron IV (-debug)"
        >
          <Play size={12} />
          <span>Run</span>
        </button>

        <button
          className="btn ghost-btn icon-only"
          disabled={!activeModPath}
          onClick={() => void loadGameErrorLog()}
          title="Load HOI4 error.log"
        >
          <FileWarning size={13} />
        </button>
      </div>

      <div className="topbar-group">
        {busyText && <span className="dim mono" style={{ paddingRight: 6 }}>{busyText}</span>}

        <button
          className={`btn ${companionOpen ? "active" : "ghost-btn"}`}
          onClick={() => setCompanionOpen(!companionOpen)}
          title="Open AI Studio — Brainstorm & Mod Builder (Ctrl+Shift+A)"
        >
          <Sparkles size={13} style={{ color: "var(--ghost-tint)" }} />
          <span>AI Studio</span>
          {proposal && <span className="badge ok">1</span>}
        </button>

        <button
          className="search-trigger"
          onClick={() => setPaletteOpen(true)}
          title="Quick Jump & Commands (Ctrl+K)"
        >
          <Search size={13} />
          <span style={{ flex: 1, textAlign: "left" }}>Search</span>
          <span className="mono dim" style={{ fontSize: 10 }}>Ctrl+K</span>
        </button>

        <button
          className="btn ghost-btn icon-only"
          onClick={() => setSettingsOpen(true)}
          title="Studio & AI Settings"
        >
          <Settings size={14} />
        </button>
      </div>
    </header>
  );
};
