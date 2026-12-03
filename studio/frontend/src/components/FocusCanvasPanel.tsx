import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IDockviewPanelProps } from "dockview";
import {
  Check,
  ChevronRight,
  FolderOpen,
  FolderPlus,
  GitBranch,
  GitFork,
  Grid3X3,
  Link2,
  Map as MapIcon,
  Maximize2,
  Minus,
  MousePointer2,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { FocusNodeData, GhostFocus } from "../api/types";
import { useStudio } from "../state/studioStore";
import { StudioEmblem } from "./StudioEmblem";

// Spacious grid spacing tuned for vertical floating-emblem HOI4 focus nodes
const GRID_X = 214;
const GRID_Y = 148;
const NODE_W = 184;
const NODE_H = 112;
const WIRE_OUT_Y = 104; // bottom rim of plaque / duration chip
const WIRE_IN_Y = 2; // top rim of floating emblem medallion

interface DragState {
  focusId: string;
  startClientX: number;
  startClientY: number;
  origGridX: number;
  origGridY: number;
  previewGridX: number;
  previewGridY: number;
  moved: boolean;
}

function buildSteppedPath(x1: number, y1: number, x2: number, y2: number): string {
  if (Math.abs(x1 - x2) < 2) {
    return `M ${x1} ${y1} L ${x2} ${y2}`;
  }
  const midY = y1 + (y2 - y1) * 0.5;
  const r = Math.min(8, Math.abs(x2 - x1) / 2, Math.abs(y2 - y1) / 4);
  const dirX = x2 > x1 ? 1 : -1;
  const dirY = y2 >= y1 ? 1 : -1;

  return [
    `M ${x1} ${y1}`,
    `L ${x1} ${midY - r * dirY}`,
    `Q ${x1} ${midY} ${x1 + r * dirX} ${midY}`,
    `L ${x2 - r * dirX} ${midY}`,
    `Q ${x2} ${midY} ${x2} ${midY + r * dirY}`,
    `L ${x2} ${y2}`,
  ].join(" ");
}

export const FocusCanvasPanel: React.FC<IDockviewPanelProps> = () => {
  const {
    mods,
    activeModName,
    activeTree,
    selectedFocusId,
    issues,
    proposal,
    tool,
    centerRequest,
    setTool,
    setNewModOpen,
    setModPendingDelete,
    openMod,
    selectFocus,
    createFocus,
    moveFocus,
    deleteFocus,
    togglePrerequisite,
    toggleMutuallyExclusive,
    acceptProposal,
    rejectProposal,
  } = useStudio();

  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageSize, setStageSize] = useState({ w: 900, h: 600 });
  const [pan, setPan] = useState({ x: 80, y: 50 });
  const [zoom, setZoom] = useState(1);
  const [showGrid, setShowGrid] = useState(true);
  const [showMinimap, setShowMinimap] = useState(false);
  const [hoveredFocusId, setHoveredFocusId] = useState<string | null>(null);
  const [cursorWorld, setCursorWorld] = useState<{ x: number; y: number } | null>(null);
  const [panning, setPanning] = useState<{
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
  } | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [wireSourceId, setWireSourceId] = useState<string | null>(null);

  useEffect(() => {
    if (!stageRef.current) return;
    const ro = new ResizeObserver((entries) => {
      for (const e of entries) {
        setStageSize({ w: e.contentRect.width, h: e.contentRect.height });
      }
    });
    ro.observe(stageRef.current);
    return () => ro.disconnect();
  }, [activeTree?.id]);

  const diagByFocus = useMemo(() => {
    const map = new Map<string, { errors: number; warnings: number }>();
    for (const issue of issues) {
      if (!issue.focus_id) continue;
      const cur = map.get(issue.focus_id) ?? { errors: 0, warnings: 0 };
      if (issue.severity === "error") cur.errors += 1;
      else if (issue.severity === "warning") cur.warnings += 1;
      map.set(issue.focus_id, cur);
    }
    return map;
  }, [issues]);

  const byId = useMemo(() => {
    const map = new Map<string, FocusNodeData>();
    if (activeTree) {
      for (const f of activeTree.focuses) map.set(f.id, f);
    }
    return map;
  }, [activeTree]);

  const activeFocusRef = hoveredFocusId ?? selectedFocusId;
  const connectedIds = useMemo(() => {
    const set = new Set<string>();
    if (!activeTree || !activeFocusRef) return set;
    set.add(activeFocusRef);
    const current = byId.get(activeFocusRef);
    if (current) {
      for (const grp of current.prerequisites) {
        for (const id of grp) set.add(id);
      }
      for (const mx of current.mutually_exclusive) set.add(mx);
    }
    for (const f of activeTree.focuses) {
      for (const grp of f.prerequisites) {
        if (grp.includes(activeFocusRef)) set.add(f.id);
      }
    }
    return set;
  }, [activeFocusRef, activeTree, byId]);

  const nodePixelPos = useCallback(
    (gridX: number, gridY: number) => ({
      left: gridX * GRID_X,
      top: gridY * GRID_Y,
    }),
    [],
  );

  const fitView = useCallback(() => {
    if (!activeTree || !stageRef.current || activeTree.focuses.length === 0) {
      setPan({ x: 80, y: 50 });
      setZoom(1);
      return;
    }
    const rect = stageRef.current.getBoundingClientRect();
    const xs = activeTree.focuses.map((f) => f.x);
    const ys = activeTree.focuses.map((f) => f.y);
    const minX = Math.min(...xs) * GRID_X;
    const maxX = Math.max(...xs) * GRID_X + NODE_W;
    const minY = Math.min(...ys) * GRID_Y;
    const maxY = Math.max(...ys) * GRID_Y + NODE_H;
    const contentW = Math.max(1, maxX - minX + 120);
    const contentH = Math.max(1, maxY - minY + 120);
    const nextZoom = Math.min(
      0.95,
      Math.max(0.32, Math.min(rect.width / contentW, rect.height / contentH)),
    );
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    setZoom(Number(nextZoom.toFixed(2)));
    setPan({
      x: rect.width / 2 - centerX * nextZoom,
      y: rect.height / 2 - centerY * nextZoom,
    });
  }, [activeTree]);

  useEffect(() => {
    setWireSourceId(null);
    fitView();
  }, [activeTree?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!centerRequest || !stageRef.current) return;
    const f = byId.get(centerRequest.focusId);
    if (!f) return;
    const rect = stageRef.current.getBoundingClientRect();
    const pos = nodePixelPos(f.x, f.y);
    setPan({
      x: rect.width / 2 - (pos.left + NODE_W / 2) * zoom,
      y: rect.height / 2 - (pos.top + NODE_H / 2) * zoom,
    });
  }, [byId, centerRequest, nodePixelPos, zoom]);

  useEffect(() => {
    if (tool === "select") setWireSourceId(null);
  }, [tool]);

  useEffect(() => {
    if (!panning && !drag) return;
    const onMove = (e: MouseEvent) => {
      if (panning) {
        setPan({
          x: panning.origPanX + (e.clientX - panning.startX),
          y: panning.origPanY + (e.clientY - panning.startY),
        });
      } else if (drag) {
        const dxWorld = (e.clientX - drag.startClientX) / zoom;
        const dyWorld = (e.clientY - drag.startClientY) / zoom;
        const moved = Math.abs(dxWorld) > 6 || Math.abs(dyWorld) > 6;
        const nextGx = drag.origGridX + Math.round(dxWorld / GRID_X);
        const nextGy = Math.max(0, drag.origGridY + Math.round(dyWorld / GRID_Y));
        setDrag((prev) =>
          prev
            ? {
                ...prev,
                previewGridX: nextGx,
                previewGridY: nextGy,
                moved: prev.moved || moved,
              }
            : null,
        );
      }
    };
    const onUp = () => {
      if (panning) setPanning(null);
      if (drag) {
        if (
          drag.moved &&
          (drag.previewGridX !== drag.origGridX ||
            drag.previewGridY !== drag.origGridY)
        ) {
          void moveFocus(drag.focusId, drag.previewGridX, drag.previewGridY);
        }
        setDrag(null);
      }
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [drag, moveFocus, panning, zoom]);

  const zoomAt = (factor: number, cx?: number, cy?: number) => {
    const mx = cx ?? stageSize.w / 2;
    const my = cy ?? stageSize.h / 2;
    const nextZoom = Math.min(2.0, Math.max(0.24, zoom * factor));
    const scale = nextZoom / zoom;
    setZoom(nextZoom);
    setPan({
      x: mx - (mx - pan.x) * scale,
      y: my - (my - pan.y) * scale,
    });
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    if (!stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    zoomAt(e.deltaY < 0 ? 1.12 : 0.89, e.clientX - rect.left, e.clientY - rect.top);
  };

  const handleStageMouseDown = (e: React.MouseEvent) => {
    if (e.button === 0 || e.button === 1) {
      setPanning({
        startX: e.clientX,
        startY: e.clientY,
        origPanX: pan.x,
        origPanY: pan.y,
      });
    }
  };

  const handleStageMouseMove = (e: React.MouseEvent) => {
    if (!wireSourceId || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    setCursorWorld({
      x: (e.clientX - rect.left - pan.x) / zoom,
      y: (e.clientY - rect.top - pan.y) / zoom,
    });
  };

  const handleNodeMouseDown = (e: React.MouseEvent, focus: FocusNodeData) => {
    e.stopPropagation();
    if (e.button !== 0) return;

    if (tool === "link_prereq") {
      if (!wireSourceId) {
        setWireSourceId(focus.id);
      } else if (wireSourceId === focus.id) {
        setWireSourceId(null);
      } else {
        void togglePrerequisite(wireSourceId, focus.id, e.shiftKey);
        setWireSourceId(null);
      }
      return;
    }

    if (tool === "link_mx") {
      if (!wireSourceId) {
        setWireSourceId(focus.id);
      } else if (wireSourceId === focus.id) {
        setWireSourceId(null);
      } else {
        void toggleMutuallyExclusive(wireSourceId, focus.id);
        setWireSourceId(null);
      }
      return;
    }

    selectFocus(focus.id);
    if (focus.editable) {
      setDrag({
        focusId: focus.id,
        startClientX: e.clientX,
        startClientY: e.clientY,
        origGridX: focus.x,
        origGridY: focus.y,
        previewGridX: focus.x,
        previewGridY: focus.y,
        moved: false,
      });
    }
  };

  const handleAddFocus = async (asChild: boolean) => {
    if (!activeTree || !activeTree.editable) return;
    const occupied = new Set(activeTree.focuses.map((f) => `${f.x},${f.y}`));
    const anchor = asChild && selectedFocusId ? byId.get(selectedFocusId) : null;
    const baseX = anchor ? anchor.x : 0;
    const baseY = anchor ? anchor.y + 1 : 0;

    let fx = baseX;
    let fy = baseY;
    for (const dx of [0, 2, -2, 4, -4, 1, -1, 3, -3]) {
      if (!occupied.has(`${baseX + dx},${baseY}`)) {
        fx = baseX + dx;
        break;
      }
    }
    while (occupied.has(`${fx},${fy}`)) fy += 1;

    const prefix = (activeTree.country_tag || activeTree.id.split("_")[0] || "MOD").toUpperCase();
    const existingIds = new Set(activeTree.focuses.map((f) => f.id));
    let n = activeTree.focuses.length + 1;
    let fid = `${prefix}_focus_${n}`;
    while (existingIds.has(fid)) {
      n += 1;
      fid = `${prefix}_focus_${n}`;
    }

    await createFocus({
      focusId: fid,
      title: `New Focus ${n}`,
      x: fx,
      y: fy,
      parentFocusId: anchor?.id ?? null,
    });
  };

  if (!activeTree) {
    const localMods = mods.filter((m) => m.source === "local");
    return (
      <div className="panel">
        <div className="project-hub">
          <StudioEmblem size={64} />
          <div style={{ fontSize: 17, fontWeight: 600, marginTop: 12 }}>
            HOI4 Studio 2.0
          </div>
          <div className="dim" style={{ marginTop: 4, textAlign: "center", maxWidth: 400 }}>
            Open a mod project below or create a new one.
          </div>

          <div style={{ marginTop: 14 }}>
            <button className="btn primary" onClick={() => setNewModOpen(true)}>
              <FolderPlus size={13} />
              <span>New Mod</span>
            </button>
          </div>

          <div className="hub-card-grid">
            {localMods.slice(0, 9).map((mod) => (
              <div
                key={mod.path}
                className="hub-mod-card mod-row-wrap"
                style={{ flexDirection: "column", alignItems: "stretch", position: "relative" }}
                onClick={() => void openMod(mod.path)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    void openMod(mod.path);
                  }
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
                    <FolderOpen size={13} className="dim" style={{ flexShrink: 0 }} />
                    <span
                      style={{
                        fontWeight: 550,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {mod.name}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn danger icon-only mod-delete-btn"
                    title={`Delete mod "${mod.name}"`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setModPendingDelete(mod);
                    }}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
                <div
                  className="mono dim"
                  style={{
                    fontSize: 10,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {mod.path.split("/").slice(-2).join("/")}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const ghosts: GhostFocus[] =
    proposal && proposal.tree_id === activeTree.id ? proposal.ghost_focuses : [];
  const ghostById = new Map<string, GhostFocus>();
  for (const g of ghosts) ghostById.set(g.id, g);

  const getVisualPos = (focus: FocusNodeData) => {
    if (drag && drag.focusId === focus.id) {
      return nodePixelPos(drag.previewGridX, drag.previewGridY);
    }
    return nodePixelPos(focus.x, focus.y);
  };

  const dragCollision =
    drag && drag.moved
      ? activeTree.focuses.some(
          (f) =>
            f.id !== drag.focusId &&
            f.x === drag.previewGridX &&
            f.y === drag.previewGridY,
        )
      : false;

  const mxPairs: [FocusNodeData, FocusNodeData][] = [];
  const seenMx = new Set<string>();
  for (const f of activeTree.focuses) {
    for (const mxId of f.mutually_exclusive) {
      const other = byId.get(mxId);
      if (!other) continue;
      const key = f.id < other.id ? `${f.id}|${other.id}` : `${other.id}|${f.id}`;
      if (seenMx.has(key)) continue;
      seenMx.add(key);
      mxPairs.push([f, other]);
    }
  }

  // Minimap coordinate bounds
  const allCoords = [
    ...activeTree.focuses.map((f) => ({ x: f.x * GRID_X, y: f.y * GRID_Y })),
    ...ghosts.map((g) => ({ x: g.x * GRID_X, y: g.y * GRID_Y })),
  ];
  const mmMinX = allCoords.length ? Math.min(...allCoords.map((c) => c.x)) - GRID_X : 0;
  const mmMaxX = allCoords.length ? Math.max(...allCoords.map((c) => c.x)) + NODE_W + GRID_X : 1000;
  const mmMinY = allCoords.length ? Math.min(...allCoords.map((c) => c.y)) - GRID_Y : 0;
  const mmMaxY = allCoords.length ? Math.max(...allCoords.map((c) => c.y)) + NODE_H + GRID_Y : 600;
  const mmSpanX = Math.max(1, mmMaxX - mmMinX);
  const mmSpanY = Math.max(1, mmMaxY - mmMinY);
  const MM_W = 176;
  const MM_H = 112;
  const mmScale = Math.min((MM_W - 14) / mmSpanX, (MM_H - 14) / mmSpanY);
  const mmOffX = (MM_W - mmSpanX * mmScale) / 2;
  const mmOffY = (MM_H - mmSpanY * mmScale) / 2;

  const toMinimap = (wx: number, wy: number) => ({
    x: mmOffX + (wx - mmMinX) * mmScale,
    y: mmOffY + (wy - mmMinY) * mmScale,
  });

  const vpTopLeft = toMinimap(-pan.x / zoom, -pan.y / zoom);
  const vpW = (stageSize.w / zoom) * mmScale;
  const vpH = (stageSize.h / zoom) * mmScale;

  const handleMinimapClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const worldX = mmMinX + (mx - mmOffX) / mmScale;
    const worldY = mmMinY + (my - mmOffY) / mmScale;
    setPan({
      x: stageSize.w / 2 - worldX * zoom,
      y: stageSize.h / 2 - worldY * zoom,
    });
  };

  const wireSrcNode = wireSourceId ? byId.get(wireSourceId) : null;

  return (
    <div className="panel">
      {/* Clean single-row canvas breadcrumb + monochrome tool strip (matches Image 1!) */}
      <div className="panel-toolbar">
        <div className="topbar-group" style={{ gap: 5, minWidth: 0 }}>
          <GitBranch size={13} className="dim" />
          <span className="muted">Focus Tree</span>
          <ChevronRight size={12} className="dim" />
          <span style={{ fontWeight: 550, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {activeTree.country_tag ? `${activeTree.country_tag} — ` : ""}
            {activeModName ?? activeTree.id}
          </span>
          <span className="dim mono" style={{ marginLeft: 4 }}>({activeTree.focuses.length})</span>
          {!activeTree.editable && <span className="badge warn">Read-Only</span>}
        </div>

        <div className="topbar-group">
          <button
            className={`btn icon-only ${tool === "select" ? "active" : "ghost-btn"}`}
            onClick={() => setTool("select")}
            title="Select & Move (Esc)"
          >
            <MousePointer2 size={13} />
          </button>
          <button
            className={`btn icon-only ${tool === "link_prereq" ? "active" : "ghost-btn"}`}
            disabled={!activeTree.editable}
            onClick={() => setTool(tool === "link_prereq" ? "select" : "link_prereq")}
            title="Link Prerequisite (click parent, then child; Shift for OR)"
          >
            <Link2 size={13} />
          </button>
          <button
            className={`btn icon-only ${tool === "link_mx" ? "active" : "ghost-btn"}`}
            disabled={!activeTree.editable}
            onClick={() => setTool(tool === "link_mx" ? "select" : "link_mx")}
            title="Toggle Mutually Exclusive"
          >
            <GitFork size={13} />
          </button>

          <div className="sep" />

          <button
            className="btn ghost-btn"
            disabled={!activeTree.editable}
            onClick={() => void handleAddFocus(false)}
            title="Add new root focus"
          >
            <Plus size={12} />
            <span>Focus</span>
          </button>
          <button
            className="btn ghost-btn"
            disabled={!activeTree.editable || !selectedFocusId}
            onClick={() => void handleAddFocus(true)}
            title="Add child focus"
          >
            <Plus size={12} />
            <span>Child</span>
          </button>
          <button
            className="btn danger icon-only"
            disabled={!activeTree.editable || !selectedFocusId}
            onClick={() => {
              if (selectedFocusId) void deleteFocus(selectedFocusId);
            }}
            title="Delete selected focus"
          >
            <Trash2 size={13} />
          </button>

          <div className="sep" />

          <button className="btn ghost-btn icon-only" title="Zoom out" onClick={() => zoomAt(0.85)}>
            <Minus size={12} />
          </button>
          <span className="mono muted" style={{ minWidth: 36, textAlign: "center" }}>
            {Math.round(zoom * 100)}%
          </span>
          <button className="btn ghost-btn icon-only" title="Zoom in" onClick={() => zoomAt(1.18)}>
            <Plus size={12} />
          </button>
          <button className="btn ghost-btn icon-only" title="Fit to view" onClick={fitView}>
            <Maximize2 size={12} />
          </button>
          <button
            className={`btn icon-only ${showGrid ? "active" : "ghost-btn"}`}
            title="Toggle dot grid"
            onClick={() => setShowGrid((v) => !v)}
          >
            <Grid3X3 size={12} />
          </button>
          <button
            className={`btn icon-only ${showMinimap ? "active" : "ghost-btn"}`}
            title="Toggle minimap"
            onClick={() => setShowMinimap((v) => !v)}
          >
            <MapIcon size={12} />
          </button>
        </div>
      </div>

      {tool !== "select" && (
        <div
          style={{
            padding: "4px 12px",
            background: "var(--bg-2)",
            borderBottom: "1px solid var(--border)",
            fontSize: 11.5,
            color: "var(--text-1)",
            display: "flex",
            justifyContent: "space-between",
          }}
        >
          <span>
            {tool === "link_prereq"
              ? wireSourceId
                ? `Click child focus to connect from ${wireSourceId} (Shift for OR)`
                : "Prerequisite mode: click parent focus first"
              : wireSourceId
                ? `Click second focus to link mutually exclusive with ${wireSourceId}`
                : "Exclusive mode: click first focus"}
          </span>
          <span className="dim mono">Esc to cancel</span>
        </div>
      )}

      <div
        ref={stageRef}
        className="canvas-stage"
        onWheel={handleWheel}
        onMouseDown={handleStageMouseDown}
        onMouseMove={handleStageMouseMove}
      >
        {showGrid && (
          <div
            className="canvas-grid-minor"
            style={{
              backgroundSize: `${Math.max(16, 24 * zoom)}px ${Math.max(16, 24 * zoom)}px`,
              backgroundPosition: `${pan.x}px ${pan.y}px`,
            }}
          />
        )}

        <div
          className="canvas-world"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          }}
        >
          {drag && drag.moved && (
            <div
              className={`drop-target-cell ${dragCollision ? "collision" : ""}`}
              style={{
                left: drag.previewGridX * GRID_X,
                top: drag.previewGridY * GRID_Y,
              }}
            >
              <span className={`badge ${dragCollision ? "err" : ""}`}>
                {dragCollision
                  ? `Overlap (${drag.previewGridX}, ${drag.previewGridY})`
                  : `${drag.previewGridX}, ${drag.previewGridY}`}
              </span>
            </div>
          )}

          {/* Crisp Orthogonal Stepped Wires */}
          <svg
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              overflow: "visible",
              pointerEvents: "none",
            }}
            width={1}
            height={1}
          >
            <defs>
              <marker id="arrow-muted" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5.5" markerHeight="5.5" orient="auto">
                <path d="M 0 1.2 L 7 4 L 0 6.8 z" fill="#6b707a" />
              </marker>
              <marker id="arrow-active" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
                <path d="M 0 1.2 L 7 4 L 0 6.8 z" fill="#d8dce3" />
              </marker>
              <marker id="arrow-or" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5.5" markerHeight="5.5" orient="auto">
                <path d="M 0 1.2 L 7 4 L 0 6.8 z" fill="#c2a05e" />
              </marker>
              <marker id="arrow-ghost" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5.5" markerHeight="5.5" orient="auto">
                <path d="M 0 1.2 L 7 4 L 0 6.8 z" fill="#9499c8" />
              </marker>
            </defs>

            {activeTree.focuses.flatMap((focus) => {
              const dst = getVisualPos(focus);
              const out: React.ReactNode[] = [];

              for (const grp of focus.prerequisites) {
                const isOr = grp.length > 1;
                for (const preId of grp) {
                  const srcFocus = byId.get(preId);
                  if (!srcFocus) continue;
                  const src = getVisualPos(srcFocus);
                  const x1 = src.left + NODE_W / 2;
                  const y1 = src.top + WIRE_OUT_Y;
                  const x2 = dst.left + NODE_W / 2;
                  const y2 = dst.top + WIRE_IN_Y;
                  const isHighlighted =
                    activeFocusRef === focus.id || activeFocusRef === preId;
                  const stroke = isOr
                    ? isHighlighted
                      ? "#dbb872"
                      : "#9e8149"
                    : isHighlighted
                      ? "#d8dce3"
                      : "#5a5e68";
                  const opacity =
                    hoveredFocusId && !isHighlighted ? 0.24 : isHighlighted ? 1 : 0.9;

                  out.push(
                    <path
                      key={`pre-${preId}-${focus.id}`}
                      d={buildSteppedPath(x1, y1, x2, y2)}
                      fill="none"
                      stroke={stroke}
                      strokeWidth={isHighlighted ? 1.9 : 1.4}
                      strokeDasharray={isOr ? "5 4" : undefined}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      opacity={opacity}
                      markerEnd={
                        isOr
                          ? "url(#arrow-or)"
                          : isHighlighted
                            ? "url(#arrow-active)"
                            : "url(#arrow-muted)"
                      }
                    />,
                  );
                }
              }
              return out;
            })}

            {/* Subtle Mutually Exclusive links (nearby pairs <=3 cols, or active selection) */}
            {mxPairs.map(([a, b]) => {
              const distCols = Math.abs(a.x - b.x);
              const isActivePair = activeFocusRef === a.id || activeFocusRef === b.id;
              if (distCols > 3 && !isActivePair) return null;

              const pa = getVisualPos(a);
              const pb = getVisualPos(b);
              const x1 = pa.left + NODE_W / 2;
              const y1 = pa.top + 74;
              const x2 = pb.left + NODE_W / 2;
              const y2 = pb.top + 74;
              const mx = (x1 + x2) / 2;
              const my = (y1 + y2) / 2;

              return (
                <g key={`mx-${a.id}-${b.id}`} opacity={isActivePair ? 0.95 : 0.6}>
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={isActivePair ? "#b57470" : "#6b504f"}
                    strokeWidth={1.3}
                    strokeDasharray="4 4"
                  />
                  <rect
                    x={mx - 10}
                    y={my - 8}
                    width={20}
                    height={16}
                    rx={3}
                    fill="#18191c"
                    stroke={isActivePair ? "#b57470" : "#554241"}
                    strokeWidth={1}
                  />
                  <text
                    x={mx}
                    y={my + 3.5}
                    textAnchor="middle"
                    fill="#c88d89"
                    fontSize="10"
                  >
                    ⇄
                  </text>
                </g>
              );
            })}

            {/* Dashed AI Ghost Wires */}
            {ghosts.flatMap((g) => {
              const dst = nodePixelPos(g.x, g.y);
              const out: React.ReactNode[] = [];
              for (const grp of g.prerequisites) {
                for (const preId of grp) {
                  const realSrc = byId.get(preId);
                  const ghostSrc = ghostById.get(preId);
                  const src = realSrc
                    ? getVisualPos(realSrc)
                    : ghostSrc
                      ? nodePixelPos(ghostSrc.x, ghostSrc.y)
                      : null;
                  if (!src) continue;
                  out.push(
                    <path
                      key={`gpre-${preId}-${g.id}`}
                      d={buildSteppedPath(
                        src.left + NODE_W / 2,
                        src.top + WIRE_OUT_Y,
                        dst.left + NODE_W / 2,
                        dst.top + WIRE_IN_Y,
                      )}
                      fill="none"
                      stroke="#9499c8"
                      strokeWidth={1.6}
                      strokeDasharray="5 4"
                      markerEnd="url(#arrow-ghost)"
                    />,
                  );
                }
              }
              return out;
            })}

            {wireSrcNode && cursorWorld && (
              <path
                d={buildSteppedPath(
                  getVisualPos(wireSrcNode).left + NODE_W / 2,
                  getVisualPos(wireSrcNode).top + (tool === "link_mx" ? 74 : WIRE_OUT_Y),
                  cursorWorld.x,
                  cursorWorld.y,
                )}
                fill="none"
                stroke="#c8ccd4"
                strokeWidth={1.6}
                strokeDasharray="5 4"
              />
            )}
          </svg>

          {/* Iconic Vertical HOI4 Focus Nodes (Floating Emblem ABOVE Centered Title Plaque) */}
          {activeTree.focuses.map((focus) => {
            const pos = getVisualPos(focus);
            const selected = focus.id === selectedFocusId;
            const diag = diagByFocus.get(focus.id);
            const isWireSrc = wireSourceId === focus.id;
            const isDraggingThis = drag?.focusId === focus.id && drag.moved;
            const dimmed = Boolean(hoveredFocusId && !connectedIds.has(focus.id));

            return (
              <div
                key={focus.id}
                className={[
                  "focus-node-wrap",
                  selected ? "selected" : "",
                  isWireSrc ? "wire-source" : "",
                  focus.shared_source_tree ? "shared" : "",
                  diag?.errors ? "has-error" : diag?.warnings ? "has-warn" : "",
                  dimmed ? "dimmed" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                style={{
                  left: pos.left,
                  top: pos.top,
                  opacity: isDraggingThis ? 0.9 : undefined,
                  zIndex: isDraggingThis ? 18 : selected ? 6 : 2,
                }}
                onMouseEnter={() => setHoveredFocusId(focus.id)}
                onMouseLeave={() => setHoveredFocusId((cur) => (cur === focus.id ? null : cur))}
                onMouseDown={(e) => handleNodeMouseDown(e, focus)}
              >
                <div className="focus-emblem-ring">
                  {focus.icon_data_uri ? (
                    <img src={focus.icon_data_uri} alt={focus.icon} draggable={false} />
                  ) : (
                    <span className="dim mono" style={{ fontSize: 10 }}>
                      GFX
                    </span>
                  )}
                </div>

                <div className="focus-plaque">
                  <div className="focus-plaque-title" title={focus.title}>
                    {focus.title}
                  </div>
                  <div className="focus-duration-chip">
                    {Math.round(focus.cost * 7)}d
                  </div>
                </div>

                {diag && (diag.errors > 0 || diag.warnings > 0) && (
                  <div
                    className={`node-diag-dot ${diag.errors > 0 ? "err" : "warn"}`}
                    title={`${diag.errors} error(s), ${diag.warnings} warning(s)`}
                  >
                    {diag.errors > 0 ? diag.errors : diag.warnings}
                  </div>
                )}
              </div>
            );
          })}

          {/* Translucent AI Ghost Focus Nodes */}
          {ghosts.map((g) => {
            const pos = nodePixelPos(g.x, g.y);
            return (
              <div
                key={`ghost-${g.id}`}
                className="focus-node-wrap ghost"
                style={{ left: pos.left, top: pos.top, zIndex: 12 }}
              >
                <div className="focus-emblem-ring">
                  <Sparkles size={22} style={{ color: "var(--ghost-tint)" }} />
                </div>
                <Sparkles size={13} className="ghost-sparkle" />
                <div className="focus-plaque">
                  <div className="focus-plaque-title">{g.title}</div>
                  <div className="focus-duration-chip">{Math.round(g.cost * 7)}d</div>
                </div>
              </div>
            );
          })}
        </div>

        {showMinimap && activeTree.focuses.length > 0 && (
          <div className="canvas-minimap" title="Click to pan">
            <svg width={MM_W} height={MM_H} onMouseDown={handleMinimapClick}>
              {activeTree.focuses.map((f) => {
                const pt = toMinimap(f.x * GRID_X, f.y * GRID_Y);
                const diag = diagByFocus.get(f.id);
                const fill =
                  f.id === selectedFocusId
                    ? "#e2e5ec"
                    : diag?.errors
                      ? "#d16863"
                      : diag?.warnings
                        ? "#d4aa5a"
                        : "#636770";
                return (
                  <rect
                    key={f.id}
                    x={pt.x}
                    y={pt.y}
                    width={Math.max(4, NODE_W * mmScale)}
                    height={Math.max(3, NODE_H * mmScale)}
                    rx={1}
                    fill={fill}
                  />
                );
              })}
              <rect
                x={vpTopLeft.x}
                y={vpTopLeft.y}
                width={Math.max(8, vpW)}
                height={Math.max(8, vpH)}
                fill="rgba(255, 255, 255, 0.05)"
                stroke="#9ca2b0"
                strokeWidth={1}
                rx={2}
              />
            </svg>
          </div>
        )}

        {/* Sleek Floating [ ✓ Accept | × Reject ] Proposal Capsule (matches Image 2!) */}
        {proposal && proposal.tree_id === activeTree.id && (
          <div className="proposal-capsule">
            <Sparkles size={13} style={{ color: "var(--ghost-tint)" }} />
            <span style={{ fontSize: 12, color: "var(--text-0)", maxWidth: 340, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {proposal.explanation}
            </span>
            {(proposal.proposed_events?.length ?? 0) > 0 && (
              <span className="badge ok">+{proposal.proposed_events!.length} event</span>
            )}
            {(proposal.proposed_ideas?.length ?? 0) > 0 && (
              <span className="badge ok">+{proposal.proposed_ideas!.length} spirit</span>
            )}
            {(proposal.proposed_decisions?.length ?? 0) > 0 && (
              <span className="badge ok">+{proposal.proposed_decisions!.length} decision</span>
            )}
            <div className="sep" style={{ height: 14 }} />
            <button
              className="btn ghost-btn"
              style={{ height: 24, padding: "0 10px", color: "var(--text-0)" }}
              onClick={() => void acceptProposal()}
            >
              <Check size={13} />
              <span>Accept</span>
            </button>
            <button
              className="btn ghost-btn"
              style={{ height: 24, padding: "0 10px" }}
              onClick={() => void rejectProposal()}
            >
              <X size={13} />
              <span>Reject</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
