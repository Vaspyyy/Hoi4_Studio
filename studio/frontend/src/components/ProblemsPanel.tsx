import React, { useMemo, useState } from "react";
import { FileWarning, ShieldCheck, X } from "lucide-react";
import { useStudio } from "../state/studioStore";

export const ProblemsDrawerView: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const {
    issues,
    sdkIssues,
    gameLogIssues,
    activeModPath,
    selectFocus,
    runFullValidation,
    loadGameErrorLog,
  } = useStudio();

  const [filter, setFilter] = useState<"all" | "error" | "warning" | "game_log">("all");

  const combined = useMemo(
    () => [...issues, ...sdkIssues, ...gameLogIssues],
    [issues, sdkIssues, gameLogIssues],
  );

  const visible = useMemo(() => {
    if (filter === "all") return combined;
    if (filter === "game_log") return combined.filter((i) => i.source === "game_log");
    return combined.filter((i) => i.severity === filter);
  }, [combined, filter]);

  const errCount = combined.filter((i) => i.severity === "error").length;
  const warnCount = combined.filter((i) => i.severity === "warning").length;

  return (
    <div className="panel">
      <div className="panel-toolbar">
        <div className="topbar-group">
          <button
            className={`btn ${filter === "all" ? "active" : "ghost-btn"}`}
            onClick={() => setFilter("all")}
          >
            All ({combined.length})
          </button>
          <button
            className={`btn ${filter === "error" ? "active" : "ghost-btn"}`}
            onClick={() => setFilter("error")}
          >
            Errors ({errCount})
          </button>
          <button
            className={`btn ${filter === "warning" ? "active" : "ghost-btn"}`}
            onClick={() => setFilter("warning")}
          >
            Warnings ({warnCount})
          </button>
          <button
            className={`btn ${filter === "game_log" ? "active" : "ghost-btn"}`}
            onClick={() => setFilter("game_log")}
          >
            Game Log ({gameLogIssues.length})
          </button>
        </div>

        <div className="topbar-group">
          <button
            className="btn ghost-btn"
            disabled={!activeModPath}
            onClick={() => void runFullValidation()}
          >
            <ShieldCheck size={13} />
            <span>Validate Mod</span>
          </button>
          <button
            className="btn ghost-btn"
            disabled={!activeModPath}
            onClick={() => void loadGameErrorLog()}
          >
            <FileWarning size={13} />
            <span>Error Log</span>
          </button>
          <button className="btn ghost-btn icon-only" onClick={onClose} title="Close drawer">
            <X size={13} />
          </button>
        </div>
      </div>

      <div className="panel-scroll" style={{ padding: 0 }}>
        {visible.length === 0 ? (
          <div className="dim" style={{ padding: 12 }}>
            No problems detected.
          </div>
        ) : (
          visible.slice(0, 300).map((issue, idx) => (
            <div
              key={`${issue.source}-${issue.code}-${idx}`}
              className="table-row"
              onClick={() => {
                if (issue.focus_id) selectFocus(issue.focus_id, true);
              }}
            >
              <span
                className={`badge ${
                  issue.severity === "error"
                    ? "err"
                    : issue.severity === "warning"
                      ? "warn"
                      : ""
                }`}
              >
                {issue.severity}
              </span>
              <span className="mono dim">{issue.code}</span>
              <span style={{ flex: 1 }}>{issue.message}</span>
              {issue.focus_id && <span className="badge">{issue.focus_id}</span>}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
