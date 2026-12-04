import React from "react";
import { IDockviewPanelProps } from "dockview";
import {
  Award,
  Check,
  Flag,
  Gavel,
  GitBranch,
  Globe,
  Newspaper,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { WorkspaceDomain } from "../api/types";
import { useStudio } from "../state/studioStore";
import {
  CharactersWorkspace,
  CountriesWorkspace,
  DecisionsWorkspace,
  EventsWorkspace,
  SpiritsWorkspace,
} from "./DomainWorkspaces";
import { FocusCanvasPanel } from "./FocusCanvasPanel";
import { WorldMapPanel } from "./WorldMapPanel";

export const WorkspacePanel: React.FC<IDockviewPanelProps> = (props) => {
  const {
    activeModPath,
    activeDomain,
    activeTree,
    proposal,
    setActiveDomain,
    setCompanionOpen,
    setCompanionTab,
    acceptProposal,
    rejectProposal,
    trees,
    overview,
    overviewPendingDomains,
  } = useStudio();

  if (!activeModPath) {
    return <FocusCanvasPanel {...props} />;
  }

  const isPending = (domainKey: string) => overviewPendingDomains.includes(domainKey);

  const tabs: {
    id: WorkspaceDomain;
    label: string;
    icon: React.ReactNode;
    count?: number | string;
  }[] = [
    {
      id: "focus_trees",
      label: "Focus Trees",
      icon: <GitBranch size={12} />,
      count: trees.length,
    },
    {
      id: "world_map",
      label: "World Map",
      icon: <Globe size={12} />,
      count: isPending("states") ? "…" : overview?.states.length || undefined,
    },
    {
      id: "countries",
      label: "Countries",
      icon: <Flag size={12} />,
      count: isPending("countries") ? "…" : overview?.countries.length,
    },
    {
      id: "events",
      label: "Events",
      icon: <Newspaper size={12} />,
      count: isPending("events") ? "…" : overview?.events.length,
    },
    {
      id: "ideas",
      label: "Spirits",
      icon: <Award size={12} />,
      count: isPending("ideas") ? "…" : overview?.ideas.length,
    },
    {
      id: "decisions",
      label: "Decisions",
      icon: <Gavel size={12} />,
      count: isPending("decisions") ? "…" : overview?.decisions.length,
    },
    {
      id: "characters",
      label: "Characters",
      icon: <Users size={12} />,
      count: isPending("characters") ? "…" : overview?.characters.length,
    },
  ];

  return (
    <div className="panel">
      <div className="domain-tab-bar" role="tablist" aria-label="Mod domains">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeDomain === tab.id}
            className={`domain-tab ${activeDomain === tab.id ? "active" : ""}`}
            onClick={() => setActiveDomain(tab.id)}
          >
            {tab.icon}
            <span>{tab.label}</span>
            {tab.count !== undefined && (
              <span className="domain-tab-count">{tab.count}</span>
            )}
          </button>
        ))}
      </div>

      <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", position: "relative" }}>
        {activeDomain === "focus_trees" && <FocusCanvasPanel {...props} />}
        {activeDomain === "world_map" && <WorldMapPanel />}
        {activeDomain === "countries" && <CountriesWorkspace />}
        {activeDomain === "events" && <EventsWorkspace />}
        {activeDomain === "ideas" && <SpiritsWorkspace />}
        {activeDomain === "decisions" && <DecisionsWorkspace />}
        {activeDomain === "characters" && <CharactersWorkspace />}

        {proposal && !(activeDomain === "focus_trees" && activeTree && proposal.tree_id === activeTree.id) && (
          <div className="proposal-capsule">
            <Sparkles size={13} style={{ color: "var(--ghost-tint)" }} />
            <span style={{ fontSize: 12, color: "var(--text-0)", maxWidth: 320, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {proposal.explanation}
            </span>
            <button
              className="btn ghost-btn"
              style={{ height: 24, padding: "0 8px", fontSize: 11 }}
              onClick={() => {
                setCompanionTab("build");
                setCompanionOpen(true);
              }}
            >
              Review
            </button>
            <div className="sep" style={{ height: 14 }} />
            <button
              className="btn ghost-btn"
              style={{ height: 24, padding: "0 10px", color: "var(--text-0)" }}
              onClick={() => void acceptProposal()}
            >
              <Check size={12} style={{ color: "var(--ok)" }} />
              <span>Accept</span>
            </button>
            <button
              className="btn ghost-btn"
              style={{ height: 24, padding: "0 9px" }}
              onClick={() => void rejectProposal()}
            >
              <X size={12} />
              <span>Reject</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
