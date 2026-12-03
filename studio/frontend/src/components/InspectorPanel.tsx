import React, { useEffect, useMemo, useState } from "react";
import { IDockviewPanelProps } from "dockview";
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Plus,
  Search,
  SendHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import { rpc } from "../api/tauriBridge";
import { EffectPill, EffectTemplate, IconEntry } from "../api/types";
import { useStudio } from "../state/studioStore";
import { DomainInspector } from "./DomainInspector";

function providerShortLabel(
  provider: string | undefined,
  model: string | undefined,
  availableModels?: Record<string, { id: string; label: string }[]>,
): string {
  if (provider === "t3_code") {
    const matched = availableModels?.t3_code?.find((m) => m.id === (model ?? ""));
    if (matched) return `T3 · ${matched.label}`;
    if (model?.includes("::")) return `T3 · ${model.split("::", 2)[1]}`;
    return "T3 Code";
  }
  switch (provider) {
    case "claude_cli":
      return model ? `Claude (${model})` : "Claude Code";
    case "codex_cli":
      return model ? `Codex (${model})` : "Codex";
    case "gemini_cli":
      return model ? `Gemini (${model})` : "Gemini CLI";
    case "opencode_cli":
      return model ? `OpenCode (${model})` : "OpenCode";
    case "anthropic":
      return model || "Anthropic API";
    case "gemini":
      return model || "Gemini API";
    case "openai_compatible":
      return model || "API";
    default:
      return "Offline";
  }
}

export const InspectorPanel: React.FC<IDockviewPanelProps> = () => {
  const {
    settings,
    activeModPath,
    activeDomain,
    activeTree,
    overview,
    selectedFocusId,
    effectCatalog,
    proposal,
    builderBusy,
    selectFocus,
    openEvent,
    openIdea,
    setSettingsOpen,
    setCompanionOpen,
    setCompanionTab,
    updateFocusFields,
    updateFocusLoc,
    updateFocusPills,
    togglePrerequisite,
    toggleMutuallyExclusive,
    proposeAgentEdit,
  } = useStudio();

  const focus = useMemo(
    () => activeTree?.focuses.find((f) => f.id === selectedFocusId) ?? null,
    [activeTree, selectedFocusId],
  );

  const focusTitleById = useMemo(() => {
    const map = new Map<string, string>();
    if (activeTree) {
      for (const f of activeTree.focuses) map.set(f.id, f.title);
    }
    return map;
  }, [activeTree]);

  const templateByToken = useMemo(() => {
    const map = new Map<string, EffectTemplate>();
    for (const t of effectCatalog) map.set(t.token, t);
    return map;
  }, [effectCatalog]);

  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [daysInput, setDaysInput] = useState("70");
  const [showPlaque, setShowPlaque] = useState(false);

  const [openFocusSec, setOpenFocusSec] = useState(true);
  const [openPreSec, setOpenPreSec] = useState(true);
  const [openEffSec, setOpenEffSec] = useState(true);
  const [expandedEffectIdx, setExpandedEffectIdx] = useState<number | null>(null);

  const [showAddPre, setShowAddPre] = useState(false);
  const [preQuery, setPreQuery] = useState("");
  const [showAddEffect, setShowAddEffect] = useState(false);
  const [effectQuery, setEffectQuery] = useState("");
  const [aiPrompt, setAiPrompt] = useState("");

  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [iconQuery, setIconQuery] = useState("");
  const [iconResults, setIconResults] = useState<IconEntry[]>([]);

  useEffect(() => {
    if (!focus) return;
    setTitle(focus.title);
    setDesc(focus.description);
    setDaysInput(String(Math.round(focus.cost * 7)));
    setShowAddEffect(false);
    setShowAddPre(false);
    setExpandedEffectIdx(null);
  }, [focus?.id, focus?.title, focus?.description, focus?.cost]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!iconPickerOpen) return;
    const handle = window.setTimeout(() => {
      void rpc<IconEntry[]>("search_icons", { query: iconQuery, limit: 60 })
        .then(setIconResults)
        .catch(() => setIconResults([]));
    }, 100);
    return () => window.clearTimeout(handle);
  }, [iconPickerOpen, iconQuery]);

  const submitAi = (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiPrompt.trim() || builderBusy || !activeModPath) return;
    void proposeAgentEdit(aiPrompt.trim());
    setAiPrompt("");
  };

  const openFullBuilder = () => {
    setCompanionTab("build");
    setCompanionOpen(true);
  };

  const renderAiDock = (showFocusQuickChips: boolean) => {
    if (!activeModPath) return null;
    return (
      <form className="inspector-ai-dock" onSubmit={submitAi}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
          <span style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11.5, fontWeight: 550 }}>
            <Sparkles size={12} style={{ color: "var(--ghost-tint)" }} />
            <span>AI Builder</span>
            <button
              type="button"
              className="badge"
              style={{ cursor: "pointer" }}
              title="Switch AI subscription CLI or API model"
              onClick={() => setSettingsOpen(true)}
            >
              {providerShortLabel(
                settings?.ai.provider,
                settings?.ai.model,
                settings?.ai.available_models,
              )}
            </button>
          </span>
          <div style={{ display: "flex", gap: 4 }}>
            {showFocusQuickChips &&
              [
                ["+ Branch", "Add a 3-focus industrial branch"],
                ["+ Fork", "Add a mutually exclusive fork"],
              ].map(([label, prompt]) => (
                <button
                  key={label}
                  type="button"
                  className="btn ghost-btn"
                  style={{ height: 20, padding: "0 5px", fontSize: 10.5 }}
                  disabled={builderBusy}
                  onClick={() => void proposeAgentEdit(prompt)}
                >
                  {label}
                </button>
              ))}
            <button
              type="button"
              className="btn ghost-btn"
              style={{ height: 20, padding: "0 6px", fontSize: 10.5 }}
              title="Open full multi-line AI Studio (Brainstorm & Build)"
              onClick={openFullBuilder}
            >
              <span>Expand</span>
              <ArrowUpRight size={10} />
            </button>
          </div>
        </div>

        <div className="ai-input-wrap">
          <input
            className="input"
            placeholder={
              showFocusQuickChips
                ? "Suggest an improvement, branch, event, or reward..."
                : "Create focuses, events + lore, spirits, characters, countries..."
            }
            value={aiPrompt}
            disabled={builderBusy}
            onChange={(e) => setAiPrompt(e.target.value)}
          />
          <button
            type="submit"
            className="ai-send-btn"
            disabled={!aiPrompt.trim() || builderBusy}
            title="Preview AI mod proposal"
          >
            <SendHorizontal size={14} />
          </button>
        </div>
      </form>
    );
  };

  if (activeDomain !== "focus_trees") {
    return (
      <div className="panel">
        <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
          <DomainInspector />
        </div>
        {renderAiDock(false)}
      </div>
    );
  }

  if (!activeTree || !focus) {
    return (
      <div className="panel">
        <div className="panel-scroll dim" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div>Select a focus to edit its properties.</div>
          {activeModPath && (
            <div style={{ fontSize: 11.5, lineHeight: 1.5 }}>
              Or use the <strong>AI Builder</strong> below (or <strong>AI Studio</strong> in the top bar) to create focus trees, focuses, events with lore, national spirits, decisions, and characters anywhere in your mod.
            </div>
          )}
        </div>
        {renderAiDock(false)}
      </div>
    );
  }

  const readOnly = !focus.editable;

  const commitLoc = () => {
    if (readOnly) return;
    if (title !== focus.title || desc !== focus.description) {
      void updateFocusLoc(focus.id, title, desc);
    }
  };

  const commitDurationDays = () => {
    if (readOnly) return;
    const days = Number(daysInput);
    if (!Number.isNaN(days) && days > 0) {
      const nextCost = Number((days / 7).toFixed(2));
      if (Math.abs(nextCost - focus.cost) > 0.01) {
        void updateFocusFields(focus.id, { cost: nextCost });
      }
    }
  };

  const handleAddEffect = (tmpl: EffectTemplate) => {
    const params: Record<string, unknown> = {};
    for (const f of tmpl.fields) params[f.name] = f.default;
    const nextPill: EffectPill = {
      kind: tmpl.kind,
      token: tmpl.token,
      label: tmpl.label,
      category: tmpl.category,
      summary: "",
      params,
      line_count: 1,
    };
    const nextList = [...focus.reward_pills, nextPill];
    void updateFocusPills(focus.id, nextList);
    setExpandedEffectIdx(nextList.length - 1);
    setShowAddEffect(false);
    setEffectQuery("");
  };

  const handleUpdatePillField = (
    pillIndex: number,
    fieldName: string,
    value: unknown,
  ) => {
    const next = focus.reward_pills.map((p, idx) =>
      idx === pillIndex ? { ...p, params: { ...p.params, [fieldName]: value } } : p,
    );
    void updateFocusPills(focus.id, next);
  };

  const handleRemovePill = (pillIndex: number) => {
    const next = focus.reward_pills.filter((_, idx) => idx !== pillIndex);
    setExpandedEffectIdx(null);
    void updateFocusPills(focus.id, next);
  };

  const proposedAdditions =
    proposal?.pill_additions.filter((a) => a.focus_id === focus.id) ?? [];

  const filteredCatalog = effectCatalog.filter((t) => {
    const q = effectQuery.trim().toLowerCase();
    return (
      !q ||
      t.label.toLowerCase().includes(q) ||
      t.category.toLowerCase().includes(q) ||
      t.token.toLowerCase().includes(q)
    );
  });

  const existingPreIds = new Set(focus.prerequisites.flat());
  const candidatePrereqs = activeTree.focuses.filter((f) => {
    if (f.id === focus.id || existingPreIds.has(f.id)) return false;
    const q = preQuery.trim().toLowerCase();
    return !q || f.title.toLowerCase().includes(q) || f.id.toLowerCase().includes(q);
  });

  return (
    <div className="panel">
      <div className="panel-toolbar">
        <span className="mono dim" style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
          {focus.id}
        </span>
        <button
          className={`btn ghost-btn ${showPlaque ? "active" : ""}`}
          style={{ height: 22, padding: "0 7px", fontSize: 11 }}
          onClick={() => setShowPlaque((v) => !v)}
          title="Toggle in-game focus tooltip preview"
        >
          {showPlaque ? <EyeOff size={12} /> : <Eye size={12} />}
          <span>Preview</span>
        </button>
      </div>

      <div className="panel-scroll" style={{ padding: 0 }}>
        {showPlaque && (
          <div style={{ padding: "10px 12px 0" }}>
            <div className="hoi4-plaque">
              <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                <div className="focus-emblem-ring" style={{ width: 46, height: 46, marginBottom: 0 }}>
                  {focus.icon_data_uri ? (
                    <img src={focus.icon_data_uri} alt={focus.icon} style={{ width: 38, height: 38 }} />
                  ) : (
                    <ImageIcon size={18} className="dim" />
                  )}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="hoi4-plaque-title">{title || focus.id}</div>
                  <div className="dim mono" style={{ fontSize: 10.5, marginTop: 2 }}>
                    {daysInput} days
                  </div>
                </div>
              </div>
              {desc && <div className="hoi4-plaque-desc">{desc}</div>}
              <div className="hoi4-plaque-rule" />
              {focus.reward_pills.length === 0 ? (
                <div className="dim" style={{ fontSize: 11 }}>No effects.</div>
              ) : (
                focus.reward_pills.map((pill, i) => {
                  const line = pill.tooltip_line ?? {
                    tone: "info",
                    text: `${pill.label}: ${pill.summary}`,
                  };
                  return (
                    <div key={i} className={`val-${line.tone}`} style={{ fontSize: 11.5, padding: "1px 0" }}>
                      {line.text}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Section 1: Focus (2-column aligned Blender/Unreal rows — matches Image 1!) */}
        <div className="insp-section">
          <button
            type="button"
            className="insp-section-toggle"
            onClick={() => setOpenFocusSec((v) => !v)}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 5 }}>
              {openFocusSec ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              <span>Focus</span>
            </span>
            <span className="mono dim" style={{ fontSize: 10, fontWeight: 400 }}>
              {focus.x}, {focus.y}
            </span>
          </button>

          {openFocusSec && (
            <>
              <div className="insp-row">
                <label>Title</label>
                <input
                  className="input"
                  disabled={readOnly}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  onBlur={commitLoc}
                  placeholder="Focus title"
                />
              </div>

              <div className="insp-row top">
                <label style={{ paddingTop: 5 }}>Description</label>
                <textarea
                  className="textarea"
                  disabled={readOnly}
                  value={desc}
                  onChange={(e) => setDesc(e.target.value)}
                  onBlur={commitLoc}
                  placeholder="Focus description..."
                />
              </div>

              <div className="insp-row">
                <label>Duration</label>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <input
                    className="input mono"
                    style={{ width: 84 }}
                    type="number"
                    step="7"
                    min="7"
                    disabled={readOnly}
                    value={daysInput}
                    onChange={(e) => setDaysInput(e.target.value)}
                    onBlur={commitDurationDays}
                  />
                  <span className="muted" style={{ fontSize: 12 }}>days</span>
                </div>
              </div>

              <div className="insp-row" style={{ marginBottom: 0 }}>
                <label>Icon</label>
                <button
                  type="button"
                  className="btn"
                  style={{
                    height: 42,
                    padding: "3px 8px",
                    justifyContent: "space-between",
                    width: "100%",
                    minWidth: 0,
                    overflow: "hidden",
                  }}
                  disabled={readOnly}
                  onClick={() => setIconPickerOpen(true)}
                >
                  <span style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, flex: 1 }}>
                    <span
                      className="focus-emblem-ring"
                      style={{ width: 32, height: 32, marginBottom: 0, flexShrink: 0 }}
                    >
                      {focus.icon_data_uri ? (
                        <img
                          src={focus.icon_data_uri}
                          alt={focus.icon}
                          style={{ width: 26, height: 26 }}
                        />
                      ) : (
                        <ImageIcon size={14} className="dim" />
                      )}
                    </span>
                    <span
                      className="mono muted"
                      style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                    >
                      {focus.icon || "Choose icon..."}
                    </span>
                  </span>
                  <ChevronDown size={12} className="dim" style={{ flexShrink: 0 }} />
                </button>
              </div>
            </>
          )}
        </div>

        {/* Section 2: Prerequisites & Exclusive (Clean full-width rows — matches Image 1 & 2!) */}
        <div className="insp-section">
          <button
            type="button"
            className="insp-section-toggle"
            onClick={() => setOpenPreSec((v) => !v)}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 5 }}>
              {openPreSec ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              <span>Prerequisites</span>
            </span>
            <span className="dim mono" style={{ fontSize: 10, fontWeight: 400 }}>
              {focus.prerequisites.flat().length + focus.mutually_exclusive.length}
            </span>
          </button>

          {openPreSec && (
            <>
              {focus.prerequisites.flatMap((grp, gi) =>
                grp.map((preId) => (
                  <div key={`${gi}-${preId}`} className="insp-list-row">
                    <button
                      type="button"
                      className="btn ghost-btn"
                      style={{ height: 20, padding: 0, flex: 1, justifyContent: "flex-start", minWidth: 0 }}
                      onClick={() => selectFocus(preId, true)}
                    >
                      <Check size={12} style={{ color: "var(--ok)", flexShrink: 0 }} />
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {grp.length > 1 ? "OR: " : ""}
                        {focusTitleById.get(preId) ?? preId}
                      </span>
                    </button>
                    {!readOnly && (
                      <button
                        type="button"
                        className="btn danger icon-only"
                        style={{ height: 20 }}
                        onClick={() => void togglePrerequisite(preId, focus.id)}
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>
                )),
              )}

              {focus.mutually_exclusive.map((mxId) => (
                <div key={`mx-${mxId}`} className="insp-list-row">
                  <button
                    type="button"
                    className="btn ghost-btn"
                    style={{ height: 20, padding: 0, flex: 1, justifyContent: "flex-start", minWidth: 0 }}
                    onClick={() => selectFocus(mxId, true)}
                  >
                    <span className="dim" style={{ fontSize: 11 }}>⇄</span>
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      Not: {focusTitleById.get(mxId) ?? mxId}
                    </span>
                  </button>
                  {!readOnly && (
                    <button
                      type="button"
                      className="btn danger icon-only"
                      style={{ height: 20 }}
                      onClick={() => void toggleMutuallyExclusive(focus.id, mxId)}
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              ))}

              {!readOnly && (
                <>
                  <button
                    type="button"
                    className="btn ghost-btn"
                    style={{ width: "100%", justifyContent: "flex-start", border: "1px solid var(--border)", marginTop: 2 }}
                    onClick={() => setShowAddPre((v) => !v)}
                  >
                    <Plus size={12} />
                    <span>Add prerequisite...</span>
                  </button>

                  {showAddPre && (
                    <div className="effect-row-card" style={{ marginTop: 6, padding: 7 }}>
                      <input
                        className="input"
                        style={{ marginBottom: 6 }}
                        placeholder="Search focus..."
                        value={preQuery}
                        onChange={(e) => setPreQuery(e.target.value)}
                        autoFocus
                      />
                      <div style={{ maxHeight: 150, overflow: "auto", display: "flex", flexDirection: "column", gap: 2 }}>
                        {candidatePrereqs.slice(0, 30).map((cand) => (
                          <button
                            key={cand.id}
                            type="button"
                            className="list-row"
                            onClick={() => {
                              void togglePrerequisite(cand.id, focus.id);
                              setShowAddPre(false);
                              setPreQuery("");
                            }}
                          >
                            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {cand.title}
                            </span>
                            <span className="dim mono">{cand.id}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>

        {/* Section 3: Compact Expandable Effects List (matches Image 2!) */}
        <div className="insp-section" style={{ borderBottom: "none" }}>
          <button
            type="button"
            className="insp-section-toggle"
            onClick={() => setOpenEffSec((v) => !v)}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 5 }}>
              {openEffSec ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              <span>Effects</span>
            </span>
            <span className="dim mono" style={{ fontSize: 10, fontWeight: 400 }}>
              {focus.reward_pills.length}
            </span>
          </button>

          {openEffSec && (
            <>
              {focus.reward_pills.map((pill, idx) => {
                const tmpl = templateByToken.get(pill.token);
                const isCustom = pill.kind === "custom_logic" || !tmpl;
                const isOpen = expandedEffectIdx === idx;
                const tone = pill.tooltip_line?.tone ?? "info";

                return (
                  <div
                    key={`${pill.token}-${idx}`}
                    className={`effect-row-card ${isCustom ? "custom" : ""}`}
                  >
                    <button
                      type="button"
                      className="effect-row-summary"
                      onClick={() => setExpandedEffectIdx(isOpen ? null : idx)}
                    >
                      <span style={{ fontWeight: 500, color: "var(--text-0)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {pill.label}
                      </span>
                      <span style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                        <span className={`mono val-${tone}`}>{pill.summary}</span>
                        {isOpen ? (
                          <ChevronDown size={12} className="dim" />
                        ) : (
                          <ChevronRight size={12} className="dim" />
                        )}
                      </span>
                    </button>

                    {isOpen && (
                      <div className="effect-row-editor">
                        {isCustom ? (
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                            <span className="dim mono">{pill.line_count} lines · lossless</span>
                            <div style={{ display: "flex", gap: 4 }}>
                              <button
                                type="button"
                                className="btn ghost-btn"
                                style={{ height: 22, padding: "0 7px", fontSize: 11 }}
                                onClick={() => setAiPrompt(`Modify "${pill.label}" on ${focus.id}: `)}
                              >
                                <Sparkles size={11} />
                                <span>Ask AI</span>
                              </button>
                              {!readOnly && (
                                <button
                                  type="button"
                                  className="btn danger"
                                  style={{ height: 22, padding: "0 7px", fontSize: 11 }}
                                  onClick={() => handleRemovePill(idx)}
                                >
                                  Remove
                                </button>
                              )}
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="pill-fields">
                              {tmpl.fields.map((field) => {
                                const curVal = pill.params[field.name] ?? field.default;
                                return (
                                  <div key={field.name} className="field-group">
                                    <label>{field.label}</label>
                                    {field.field_type === "enum" ? (
                                      <select
                                        className="select"
                                        disabled={readOnly}
                                        value={String(curVal ?? "")}
                                        onChange={(e) =>
                                          handleUpdatePillField(idx, field.name, e.target.value)
                                        }
                                      >
                                        {field.options.map((opt) => (
                                          <option key={opt} value={opt}>
                                            {opt}
                                          </option>
                                        ))}
                                      </select>
                                    ) : field.field_type === "bool" ? (
                                      <select
                                        className="select"
                                        disabled={readOnly}
                                        value={curVal ? "true" : "false"}
                                        onChange={(e) =>
                                          handleUpdatePillField(
                                            idx,
                                            field.name,
                                            e.target.value === "true",
                                          )
                                        }
                                      >
                                        <option value="true">Yes</option>
                                        <option value="false">No</option>
                                      </select>
                                    ) : (
                                      <input
                                        className="input mono"
                                        type={
                                          field.field_type === "int" || field.field_type === "float"
                                            ? "number"
                                            : "text"
                                        }
                                        step={field.step ?? undefined}
                                        disabled={readOnly}
                                        placeholder={field.placeholder}
                                        defaultValue={String(curVal ?? "")}
                                        onBlur={(e) => {
                                          const raw = e.target.value;
                                          const coerced =
                                            field.field_type === "int"
                                              ? parseInt(raw || "0", 10)
                                              : field.field_type === "float"
                                                ? parseFloat(raw || "0")
                                                : raw;
                                          if (coerced !== curVal) {
                                            handleUpdatePillField(idx, field.name, coerced);
                                          }
                                        }}
                                      />
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                            {!readOnly && (
                              <div
                                style={{
                                  display: "flex",
                                  justifyContent: "space-between",
                                  alignItems: "center",
                                  gap: 6,
                                  marginTop: 7,
                                }}
                              >
                                <div style={{ display: "flex", gap: 4 }}>
                                  {(pill.token === "country_event" || pill.token === "news_event") &&
                                    typeof pill.params.id === "string" &&
                                    overview?.events.some((ev) => ev.id === pill.params.id) && (
                                      <button
                                        type="button"
                                        className="btn ghost-btn"
                                        style={{ height: 22, padding: "0 7px", fontSize: 11 }}
                                        onClick={() => void openEvent(String(pill.params.id))}
                                      >
                                        <span>Open Event</span>
                                        <ArrowUpRight size={11} />
                                      </button>
                                    )}
                                  {pill.token === "add_ideas" &&
                                    typeof pill.params.value === "string" &&
                                    overview?.ideas.some((id) => id.id === pill.params.value) && (
                                      <button
                                        type="button"
                                        className="btn ghost-btn"
                                        style={{ height: 22, padding: "0 7px", fontSize: 11 }}
                                        onClick={() => void openIdea(String(pill.params.value))}
                                      >
                                        <span>Open Spirit</span>
                                        <ArrowUpRight size={11} />
                                      </button>
                                    )}
                                </div>
                                <button
                                  type="button"
                                  className="btn danger"
                                  style={{ height: 22, padding: "0 7px", fontSize: 11 }}
                                  onClick={() => handleRemovePill(idx)}
                                >
                                  Remove effect
                                </button>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {proposedAdditions.flatMap((add, ai) =>
                add.pills.map((p, pi) => (
                  <div key={`prop-${ai}-${pi}`} className="effect-row-card proposed">
                    <div className="effect-row-summary" style={{ cursor: "default" }}>
                      <span>{add.mode === "replace" ? "→ " : "+ "}{p.label}</span>
                      <span className="mono val-pos">{p.summary}</span>
                    </div>
                  </div>
                )),
              )}

              {(proposal?.proposed_events?.length ?? 0) > 0 &&
                proposal!.proposed_events!.map((ev) => (
                  <div
                    key={`prop-ev-${ev.event_id}`}
                    className="effect-row-card proposed"
                    style={{ padding: "8px 9px" }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                      <span style={{ fontWeight: 600, fontSize: 11.5, color: "var(--text-0)" }}>
                        + Event: {ev.title}
                      </span>
                      <span className="mono val-pos" style={{ fontSize: 10 }}>
                        {ev.event_id}
                      </span>
                    </div>
                    {ev.description && (
                      <div
                        className="muted"
                        style={{ fontSize: 11, marginTop: 4, lineHeight: 1.4, fontStyle: "italic" }}
                      >
                        {ev.description}
                      </div>
                    )}
                    {ev.options.length > 0 && (
                      <div style={{ display: "flex", flexDirection: "column", gap: 3, marginTop: 6 }}>
                        {ev.options.map((opt, oi) => (
                          <div key={oi} className="mono dim" style={{ fontSize: 10.5 }}>
                            • {opt.name}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}

              {(proposal?.proposed_ideas?.length ?? 0) > 0 &&
                proposal!.proposed_ideas!.map((idea) => (
                  <div
                    key={`prop-idea-${idea.idea_id}`}
                    className="effect-row-card proposed"
                    style={{ padding: "8px 9px" }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span style={{ fontWeight: 600, fontSize: 11.5 }}>+ Spirit: {idea.name}</span>
                      <span className="mono val-pos" style={{ fontSize: 10 }}>{idea.idea_id}</span>
                    </div>
                    {idea.description && (
                      <div className="muted" style={{ fontSize: 11, marginTop: 3 }}>{idea.description}</div>
                    )}
                  </div>
                ))}

              {!readOnly && (
                <>
                  <button
                    type="button"
                    className="btn ghost-btn"
                    style={{ width: "100%", justifyContent: "flex-start", border: "1px solid var(--border)", marginTop: 2 }}
                    onClick={() => setShowAddEffect((v) => !v)}
                  >
                    <Plus size={12} />
                    <span>Add effect...</span>
                  </button>

                  {showAddEffect && (
                    <div className="effect-row-card" style={{ marginTop: 6, padding: 7 }}>
                      <input
                        className="input"
                        style={{ marginBottom: 6 }}
                        placeholder="Search effects..."
                        value={effectQuery}
                        onChange={(e) => setEffectQuery(e.target.value)}
                        autoFocus
                      />
                      <div style={{ maxHeight: 170, overflow: "auto", display: "flex", flexDirection: "column", gap: 2 }}>
                        {filteredCatalog.map((t) => (
                          <button
                            key={t.token}
                            type="button"
                            className="list-row"
                            onClick={() => handleAddEffect(t)}
                          >
                            <span>{t.label}</span>
                            <span className="dim mono">{t.category}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </div>

      {/* Pinned Bottom AI Builder Dock (always available across all mod views) */}
      {renderAiDock(!readOnly)}

      {/* Icon Gallery Modal */}
      {iconPickerOpen && (
        <div className="modal-backdrop" onClick={() => setIconPickerOpen(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <span>Focus Icons</span>
              <button
                className="btn ghost-btn icon-only"
                onClick={() => setIconPickerOpen(false)}
              >
                <X size={14} />
              </button>
            </div>
            <div className="modal-body">
              <div style={{ position: "relative" }}>
                <Search
                  size={13}
                  style={{ position: "absolute", left: 9, top: 8.5, color: "var(--text-2)" }}
                />
                <input
                  className="input"
                  style={{ paddingLeft: 28 }}
                  placeholder="Search icons (factory, army, tank, democracy, naval)..."
                  value={iconQuery}
                  onChange={(e) => setIconQuery(e.target.value)}
                  autoFocus
                />
              </div>
              <div className="icon-grid">
                {iconResults.map((entry) => (
                  <button
                    key={entry.name}
                    className="icon-tile"
                    onClick={() => {
                      void updateFocusFields(focus.id, { icon: entry.name });
                      setIconPickerOpen(false);
                    }}
                  >
                    <div
                      className="focus-emblem-ring"
                      style={{ width: 52, height: 52, marginBottom: 0 }}
                    >
                      {entry.data_uri ? (
                        <img
                          src={entry.data_uri}
                          alt={entry.name}
                          style={{ width: 44, height: 44 }}
                        />
                      ) : (
                        <ImageIcon size={20} className="dim" />
                      )}
                    </div>
                    <span
                      className="mono"
                      style={{
                        fontSize: 9.5,
                        wordBreak: "break-all",
                        color: "var(--text-1)",
                      }}
                    >
                      {entry.name.replace(/^GFX_/, "")}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
