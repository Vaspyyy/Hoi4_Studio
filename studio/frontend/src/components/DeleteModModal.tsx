import React, { useState } from "react";
import { AlertTriangle, Trash2, X } from "lucide-react";
import { useStudio } from "../state/studioStore";

export const DeleteModModal: React.FC = () => {
  const { modPendingDelete, setModPendingDelete, deleteMod } = useStudio();
  const [deleting, setDeleting] = useState(false);

  if (!modPendingDelete) return null;

  const handleConfirm = async () => {
    setDeleting(true);
    try {
      await deleteMod(modPendingDelete.path);
      setModPendingDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      onClick={() => {
        if (!deleting) setModPendingDelete(null);
      }}
    >
      <div
        className="modal-box"
        style={{ width: 460 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
            <AlertTriangle size={14} style={{ color: "var(--err)" }} />
            <span>Delete Local Mod</span>
          </div>
          <button
            className="btn ghost-btn icon-only"
            disabled={deleting}
            onClick={() => setModPendingDelete(null)}
          >
            <X size={14} />
          </button>
        </div>

        <div className="modal-body">
          <div style={{ color: "var(--text-0)", fontSize: 13 }}>
            Permanently delete <strong>{modPendingDelete.name}</strong>?
          </div>

          <div
            className="mono dim"
            style={{
              background: "var(--bg-0)",
              border: "1px solid var(--border)",
              borderRadius: 4,
              padding: "7px 9px",
              fontSize: 11,
              wordBreak: "break-all",
            }}
          >
            {modPendingDelete.path}
          </div>

          <div className="muted" style={{ fontSize: 12 }}>
            This removes the mod folder and its matching Paradox Launcher{" "}
            <span className="mono">.mod</span> descriptor file from disk. This action cannot be undone.
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
            <button
              type="button"
              className="btn"
              disabled={deleting}
              onClick={() => setModPendingDelete(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn danger-solid"
              disabled={deleting}
              onClick={() => void handleConfirm()}
            >
              <Trash2 size={13} />
              <span>{deleting ? "Deleting..." : "Delete Mod"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
