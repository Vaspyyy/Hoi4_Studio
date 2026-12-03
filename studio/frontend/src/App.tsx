import React, { useCallback, useState } from "react";
import { DockviewReact, DockviewReadyEvent } from "dockview";
import { AlertTriangle, GitCommitHorizontal } from "lucide-react";
import { ChangesDrawerView } from "./components/ChangesPanel";
import { CommandPalette } from "./components/CommandPalette";
import { CompanionDrawer } from "./components/CompanionDrawer";
import { DeleteModModal } from "./components/DeleteModModal";
import { ExplorerPanel } from "./components/ExplorerPanel";
import { InspectorPanel } from "./components/InspectorPanel";
import { NewModModal } from "./components/NewModModal";
import { ProblemsDrawerView } from "./components/ProblemsPanel";
import { SettingsModal } from "./components/SettingsModal";
import { TopBar } from "./components/TopBar";
import { WorkspacePanel } from "./components/WorkspacePanel";
import { StudioProvider, useStudio } from "./state/studioStore";

const COMPONENTS = {
  explorer: ExplorerPanel,
  canvas: WorkspacePanel,
  inspector: InspectorPanel,
};

const WorkspaceShell: React.FC = () => {
  const { ping, activeTree, issues, sdkIssues, gameLogIssues, meta, toast } =
    useStudio();

  const [drawerTab, setDrawerTab] = useState<"problems" | "changes" | null>(null);

  const onReady = useCallback((event: DockviewReadyEvent) => {
    const api = event.api;
    const explorer = api.addPanel({
      id: "explorer",
      component: "explorer",
      title: "Explorer",
    });
    const canvas = api.addPanel({
      id: "canvas",
      component: "canvas",
      title: "Workspace",
      position: { referencePanel: explorer, direction: "right" },
    });
    const inspector = api.addPanel({
      id: "inspector",
      component: "inspector",
      title: "Properties",
      position: { referencePanel: canvas, direction: "right" },
    });

    explorer.group.api.setSize({ width: 245 });
    inspector.group.api.setSize({ width: 324 });
  }, []);

  const totalProblems = issues.length + sdkIssues.length + gameLogIssues.length;
  const totalErrors = [...issues, ...sdkIssues, ...gameLogIssues].filter(
    (i) => i.severity === "error",
  ).length;

  const toggleDrawer = (tab: "problems" | "changes") => {
    setDrawerTab((cur) => (cur === tab ? null : tab));
  };

  return (
    <div className="app-shell">
      <TopBar />

      <div className="workspace-body">
        <div className="dock-host dockview-theme-abyss">
          <DockviewReact components={COMPONENTS} onReady={onReady} />
        </div>

        {drawerTab && (
          <div className="bottom-drawer">
            {drawerTab === "problems" ? (
              <ProblemsDrawerView onClose={() => setDrawerTab(null)} />
            ) : (
              <ChangesDrawerView onClose={() => setDrawerTab(null)} />
            )}
          </div>
        )}
      </div>

      {/* Sleek Bottom Status Bar with Collapsible Problems & Changes Tabs (matches Image 1!) */}
      <footer className="statusbar">
        <div className="topbar-group">
          <button
            className={`status-tab ${drawerTab === "problems" ? "active" : ""}`}
            onClick={() => toggleDrawer("problems")}
          >
            <AlertTriangle
              size={12}
              style={{ color: totalErrors > 0 ? "var(--err)" : undefined }}
            />
            <span>Problems ({totalProblems})</span>
          </button>

          <button
            className={`status-tab ${drawerTab === "changes" ? "active" : ""}`}
            onClick={() => toggleDrawer("changes")}
          >
            <GitCommitHorizontal size={12} />
            <span>Changes ({meta.has_unsaved_changes ? meta.journal.undo_count : 0})</span>
          </button>

          {toast && (
            <span
              className={`badge ${
                toast.kind === "ok"
                  ? "ok"
                  : toast.kind === "err"
                    ? "err"
                    : ""
              }`}
              style={{ marginLeft: 6 }}
            >
              {toast.text}
            </span>
          )}
        </div>

        <div className="topbar-group mono dim">
          {activeTree && <span>{activeTree.id}</span>}
          {activeTree && <span>·</span>}
          <span>{meta.has_unsaved_changes ? "Modified" : "Saved"}</span>
          {ping && (
            <>
              <span>·</span>
              <span>SDK {ping.sdk_version}</span>
            </>
          )}
        </div>
      </footer>

      <CommandPalette />
      <SettingsModal />
      <NewModModal />
      <DeleteModModal />
      <CompanionDrawer />
    </div>
  );
};

export const App: React.FC = () => (
  <StudioProvider>
    <WorkspaceShell />
  </StudioProvider>
);
