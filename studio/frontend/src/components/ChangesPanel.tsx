import React from "react";
import { RotateCcw, Save, X } from "lucide-react";
import { useStudio } from "../state/studioStore";

export const ChangesDrawerView: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { meta, saveMod, discardChanges } = useStudio();
  const lines = meta.semantic_summary
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && l !== "Changed:");

  return (
    <div className="panel">
      <div className="panel-toolbar">
        <span className="muted" style={{ fontWeight: 550 }}>Changes &amp; History</span>
        <div className="topbar-group">
          <button
            className={`btn ${meta.has_unsaved_changes ? "primary" : "ghost-btn"}`}
            disabled={!meta.has_unsaved_changes}
            onClick={() => void saveMod()}
          >
            <Save size={12} />
            <span>Save</span>
          </button>
          <button
            className="btn danger"
            disabled={!meta.has_unsaved_changes}
            onClick={() => void discardChanges()}
          >
            <RotateCcw size={12} />
            <span>Discard</span>
          </button>
          <button className="btn ghost-btn icon-only" onClick={onClose} title="Close drawer">
            <X size={13} />
          </button>
        </div>
      </div>

      <div
        className="panel-scroll"
        style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr", gap: 16 }}
      >
        <div>
          <div className="section-header">Pending Changes</div>
          {!meta.has_unsaved_changes ? (
            <div className="dim">All changes are saved.</div>
          ) : (
            lines.map((line, i) => (
              <div
                key={i}
                style={{
                  padding: "4px 6px",
                  borderBottom: "1px solid var(--border-subtle)",
                }}
              >
                {line.replace(/^-\s*/, "")}
              </div>
            ))
          )}
        </div>

        <div>
          <div className="section-header">
            Undo Stack ({meta.journal.undo_count})
          </div>
          {meta.journal.history.length === 0 ? (
            <div className="dim">No edits yet.</div>
          ) : (
            meta.journal.history.map((label, i) => (
              <div
                key={i}
                className="mono muted"
                style={{
                  padding: "3px 6px",
                  borderBottom: "1px solid var(--border-subtle)",
                }}
              >
                {meta.journal.undo_count - i}. {label}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
