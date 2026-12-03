import React, { useEffect, useMemo, useState } from "react";
import {
  Award,
  ChevronDown,
  ChevronRight,
  Image as ImageIcon,
  Plus,
  Search,
  Trash2,
  User,
  X,
} from "lucide-react";
import { rpc } from "../api/tauriBridge";
import { EffectPill, EffectTemplate, IconEntry } from "../api/types";
import { useStudio } from "../state/studioStore";

function rgbToHex(rgb: [number, number, number]): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    "#" +
    [clamp(rgb[0]), clamp(rgb[1]), clamp(rgb[2])]
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
  );
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return [128, 128, 128];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

/* ── Reusable Visual Effect Pills Editor (for Events & Decisions) ── */

const VisualEffectsSection: React.FC<{
  title: string;
  pills: EffectPill[];
  onChange: (next: EffectPill[]) => void;
}> = ({ title, pills, onChange }) => {
  const { effectCatalog } = useStudio();
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [query, setQuery] = useState("");

  const templateByToken = useMemo(() => {
    const m = new Map<string, EffectTemplate>();
    for (const t of effectCatalog) m.set(t.token, t);
    return m;
  }, [effectCatalog]);

  const filtered = effectCatalog.filter((t) => {
    const q = query.trim().toLowerCase();
    return (
      !q ||
      t.label.toLowerCase().includes(q) ||
      t.category.toLowerCase().includes(q) ||
      t.token.toLowerCase().includes(q)
    );
  });

  const addEffect = (tmpl: EffectTemplate) => {
    const params: Record<string, unknown> = {};
    for (const f of tmpl.fields) params[f.name] = f.default;
    const next: EffectPill[] = [
      ...pills,
      {
        kind: tmpl.kind,
        token: tmpl.token,
        label: tmpl.label,
        category: tmpl.category,
        summary: "",
        params,
        line_count: 1,
      },
    ];
    onChange(next);
    setExpandedIdx(next.length - 1);
    setShowAdd(false);
    setQuery("");
  };

  const updateField = (idx: number, fieldName: string, value: unknown) => {
    onChange(
      pills.map((p, i) =>
        i === idx ? { ...p, params: { ...p.params, [fieldName]: value } } : p,
      ),
    );
  };

  const removePill = (idx: number) => {
    setExpandedIdx(null);
    onChange(pills.filter((_, i) => i !== idx));
  };

  return (
    <div className="insp-section" style={{ borderBottom: "none" }}>
      <div className="insp-section-toggle" style={{ cursor: "default" }}>
        <span>{title}</span>
        <span className="dim mono" style={{ fontSize: 10, fontWeight: 400 }}>
          {pills.length}
        </span>
      </div>

      {pills.map((pill, idx) => {
        const tmpl = templateByToken.get(pill.token);
        const isCustom = pill.kind === "custom_logic" || !tmpl;
        const isOpen = expandedIdx === idx;
        const tone = pill.tooltip_line?.tone ?? "info";
        return (
          <div
            key={`${pill.token}-${idx}`}
            className={`effect-row-card ${isCustom ? "custom" : ""}`}
          >
            <button
              type="button"
              className="effect-row-summary"
              onClick={() => setExpandedIdx(isOpen ? null : idx)}
            >
              <span style={{ fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {pill.label}
              </span>
              <span style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                <span className={`mono val-${tone}`}>{pill.summary}</span>
                {isOpen ? <ChevronDown size={12} className="dim" /> : <ChevronRight size={12} className="dim" />}
              </span>
            </button>

            {isOpen && (
              <div className="effect-row-editor">
                {isCustom ? (
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span className="dim mono">{pill.line_count} lines · lossless</span>
                    <button
                      type="button"
                      className="btn danger"
                      style={{ height: 22, padding: "0 7px", fontSize: 11 }}
                      onClick={() => removePill(idx)}
                    >
                      Remove
                    </button>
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
                                value={String(curVal ?? "")}
                                onChange={(e) => updateField(idx, field.name, e.target.value)}
                              >
                                {field.options.map((opt) => (
                                  <option key={opt} value={opt}>{opt}</option>
                                ))}
                              </select>
                            ) : field.field_type === "bool" ? (
                              <select
                                className="select"
                                value={curVal ? "true" : "false"}
                                onChange={(e) => updateField(idx, field.name, e.target.value === "true")}
                              >
                                <option value="true">Yes</option>
                                <option value="false">No</option>
                              </select>
                            ) : (
                              <input
                                className="input mono"
                                type={field.field_type === "int" || field.field_type === "float" ? "number" : "text"}
                                step={field.step ?? undefined}
                                defaultValue={String(curVal ?? "")}
                                onBlur={(e) => {
                                  const raw = e.target.value;
                                  const coerced =
                                    field.field_type === "int"
                                      ? parseInt(raw || "0", 10)
                                      : field.field_type === "float"
                                        ? parseFloat(raw || "0")
                                        : raw;
                                  if (coerced !== curVal) updateField(idx, field.name, coerced);
                                }}
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>
                    <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 7 }}>
                      <button
                        type="button"
                        className="btn danger"
                        style={{ height: 22, padding: "0 7px", fontSize: 11 }}
                        onClick={() => removePill(idx)}
                      >
                        Remove effect
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        );
      })}

      <button
        type="button"
        className="btn ghost-btn"
        style={{ width: "100%", justifyContent: "flex-start", border: "1px solid var(--border)", marginTop: 2 }}
        onClick={() => setShowAdd((v) => !v)}
      >
        <Plus size={12} />
        <span>Add effect...</span>
      </button>

      {showAdd && (
        <div className="effect-row-card" style={{ marginTop: 6, padding: 7 }}>
          <input
            className="input"
            style={{ marginBottom: 6 }}
            placeholder="Search effects..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
          />
          <div style={{ maxHeight: 160, overflow: "auto", display: "flex", flexDirection: "column", gap: 2 }}>
            {filtered.map((t) => (
              <button key={t.token} type="button" className="list-row" onClick={() => addEffect(t)}>
                <span>{t.label}</span>
                <span className="dim mono">{t.category}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

/* ── Country Inspector ──────────────────────────────────────────── */

const CountryInspector: React.FC = () => {
  const { activeCountry, updateCountry } = useStudio();
  const [name, setName] = useState("");
  const [adj, setAdj] = useState("");
  const [leaderName, setLeaderName] = useState("");
  const [capital, setCapital] = useState("");
  const [slots, setSlots] = useState("3");
  const [stab, setStab] = useState("");
  const [ws, setWs] = useState("");

  useEffect(() => {
    if (!activeCountry) return;
    setName(activeCountry.name);
    setAdj(activeCountry.adjective);
    setLeaderName(activeCountry.leader_name);
    setCapital(String(activeCountry.capital));
    setSlots(String(activeCountry.research_slots));
    setStab(activeCountry.stability != null ? String(Math.round(activeCountry.stability * 100)) : "");
    setWs(activeCountry.war_support != null ? String(Math.round(activeCountry.war_support * 100)) : "");
  }, [activeCountry]);

  if (!activeCountry) {
    return (
      <div className="panel">
        <div className="panel-scroll dim">Select a country to edit its politics, color, and stats.</div>
      </div>
    );
  }

  return (
    <div className="panel">
      <div className="panel-toolbar">
        <span className="mono dim">Country · {activeCountry.tag}</span>
      </div>
      <div className="panel-scroll" style={{ padding: 0 }}>
        <div className="insp-section">
          <div className="insp-section-toggle" style={{ cursor: "default" }}>
            <span>Identity & Map Color</span>
          </div>

          <div className="insp-row">
            <label>Name</label>
            <input
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => {
                if (name !== activeCountry.name) void updateCountry(activeCountry.tag, { name });
              }}
            />
          </div>

          <div className="insp-row">
            <label>Adjective</label>
            <input
              className="input"
              value={adj}
              onChange={(e) => setAdj(e.target.value)}
              onBlur={() => {
                if (adj !== activeCountry.adjective) void updateCountry(activeCountry.tag, { adjective: adj });
              }}
            />
          </div>

          <div className="insp-row">
            <label>Map Color</label>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <input
                type="color"
                value={rgbToHex(activeCountry.color)}
                onChange={(e) =>
                  void updateCountry(activeCountry.tag, { color: hexToRgb(e.target.value) })
                }
                style={{
                  width: 32,
                  height: 26,
                  padding: 0,
                  border: "1px solid var(--border)",
                  background: "transparent",
                  borderRadius: 4,
                  cursor: "pointer",
                }}
              />
              <span className="mono dim">
                rgb({activeCountry.color.join(", ")})
              </span>
            </div>
          </div>

          <div className="insp-row">
            <label>Capital ID</label>
            <input
              className="input mono"
              type="number"
              value={capital}
              onChange={(e) => setCapital(e.target.value)}
              onBlur={() => {
                const n = parseInt(capital, 10);
                if (!Number.isNaN(n) && n !== activeCountry.capital) {
                  void updateCountry(activeCountry.tag, { capital: n });
                }
              }}
            />
          </div>

          <div className="insp-row" style={{ marginBottom: 0 }}>
            <label>Leader</label>
            <input
              className="input"
              value={leaderName}
              onChange={(e) => setLeaderName(e.target.value)}
              onBlur={() => {
                if (leaderName.trim() && leaderName !== activeCountry.leader_name) {
                  void updateCountry(activeCountry.tag, { leader_name: leaderName });
                }
              }}
              placeholder="Country leader name"
            />
          </div>
        </div>

        <div className="insp-section">
          <div className="insp-section-toggle" style={{ cursor: "default" }}>
            <span>Politics & Starting Stats</span>
          </div>

          <div className="insp-row">
            <label>Ruling</label>
            <select
              className="select"
              value={activeCountry.ruling_party}
              onChange={(e) =>
                void updateCountry(activeCountry.tag, { ruling_party: e.target.value })
              }
            >
              {activeCountry.available_ruling_parties.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>

          <div className="insp-row">
            <label>Elections</label>
            <select
              className="select"
              value={activeCountry.elections_allowed ? "yes" : "no"}
              onChange={(e) =>
                void updateCountry(activeCountry.tag, {
                  elections_allowed: e.target.value === "yes",
                })
              }
            >
              <option value="yes">Allowed</option>
              <option value="no">Suspended</option>
            </select>
          </div>

          <div className="insp-row">
            <label>Research</label>
            <input
              className="input mono"
              type="number"
              min={1}
              max={10}
              value={slots}
              onChange={(e) => setSlots(e.target.value)}
              onBlur={() => {
                const n = parseInt(slots, 10);
                if (!Number.isNaN(n) && n !== activeCountry.research_slots) {
                  void updateCountry(activeCountry.tag, { research_slots: n });
                }
              }}
            />
          </div>

          <div className="insp-row">
            <label>Stability %</label>
            <input
              className="input mono"
              type="number"
              min={0}
              max={100}
              placeholder="50"
              value={stab}
              onChange={(e) => setStab(e.target.value)}
              onBlur={() => {
                const n = parseFloat(stab);
                if (!Number.isNaN(n)) {
                  void updateCountry(activeCountry.tag, { stability: Number((n / 100).toFixed(2)) });
                }
              }}
            />
          </div>

          <div className="insp-row" style={{ marginBottom: 0 }}>
            <label>War Supp. %</label>
            <input
              className="input mono"
              type="number"
              min={0}
              max={100}
              placeholder="50"
              value={ws}
              onChange={(e) => setWs(e.target.value)}
              onBlur={() => {
                const n = parseFloat(ws);
                if (!Number.isNaN(n)) {
                  void updateCountry(activeCountry.tag, { war_support: Number((n / 100).toFixed(2)) });
                }
              }}
            />
          </div>
        </div>

        <div className="insp-section" style={{ borderBottom: "none" }}>
          <div className="insp-section-toggle" style={{ cursor: "default" }}>
            <span>Party Popularities (%)</span>
          </div>
          {Object.entries(activeCountry.popularities).map(([party, pct]) => (
            <div key={party} className="insp-row">
              <label style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {party}
              </label>
              <input
                className="input mono"
                type="number"
                min={0}
                max={100}
                defaultValue={String(pct)}
                key={`${activeCountry.tag}-${party}-${pct}`}
                onBlur={(e) => {
                  const n = Math.max(0, Math.min(100, parseInt(e.target.value || "0", 10)));
                  if (!Number.isNaN(n) && n !== pct) {
                    void updateCountry(activeCountry.tag, {
                      popularities: { ...activeCountry.popularities, [party]: n },
                    });
                  }
                }}
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

/* ── Event Inspector ────────────────────────────────────────────── */

const EventInspector: React.FC = () => {
  const {
    activeEvent,
    selectedEventOptionIndex,
    updateEvent,
    updateEventOption,
  } = useStudio();

  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [optLabel, setOptLabel] = useState("");

  const activeOpt = activeEvent?.options[selectedEventOptionIndex] ?? null;

  useEffect(() => {
    if (!activeEvent) return;
    setTitle(activeEvent.title_text);
    setDesc(activeEvent.desc_text);
  }, [activeEvent?.id, activeEvent?.title_text, activeEvent?.desc_text]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setOptLabel(activeOpt?.name_text ?? "");
  }, [activeEvent?.id, activeOpt?.index, activeOpt?.name_text]);

  if (!activeEvent) {
    return (
      <div className="panel">
        <div className="panel-scroll dim">Select an event to edit its headline, text, and option effects.</div>
      </div>
    );
  }

  return (
    <div className="panel">
      <div className="panel-toolbar">
        <span className="mono dim">{activeEvent.id}</span>
      </div>
      <div className="panel-scroll" style={{ padding: 0 }}>
        <div className="insp-section">
          <div className="insp-section-toggle" style={{ cursor: "default" }}>
            <span>Event</span>
          </div>

          <div className="insp-row">
            <label>Headline</label>
            <input
              className="input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={() => {
                if (title !== activeEvent.title_text) {
                  void updateEvent(activeEvent.id, { title_text: title });
                }
              }}
            />
          </div>

          <div className="insp-row top">
            <label style={{ paddingTop: 5 }}>Story</label>
            <textarea
              className="textarea"
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              onBlur={() => {
                if (desc !== activeEvent.desc_text) {
                  void updateEvent(activeEvent.id, { desc_text: desc });
                }
              }}
            />
          </div>

          <div className="insp-row">
            <label>Kind</label>
            <select
              className="select"
              value={activeEvent.event_type}
              onChange={(e) =>
                void updateEvent(activeEvent.id, { event_type: e.target.value })
              }
            >
              <option value="country_event">Country Event</option>
              <option value="news_event">World News Event</option>
            </select>
          </div>

          <div className="insp-row">
            <label>Trigger</label>
            <select
              className="select"
              value={activeEvent.is_triggered_only ? "triggered" : "mtth"}
              onChange={(e) =>
                void updateEvent(activeEvent.id, {
                  is_triggered_only: e.target.value === "triggered",
                })
              }
            >
              <option value="triggered">Triggered Only (Focus/Event)</option>
              <option value="mtth">Automatic (MTTH)</option>
            </select>
          </div>

          <div className="insp-row" style={{ marginBottom: 0 }}>
            <label>Fire Once</label>
            <select
              className="select"
              value={activeEvent.fire_only_once ? "yes" : "no"}
              onChange={(e) =>
                void updateEvent(activeEvent.id, {
                  fire_only_once: e.target.value === "yes",
                })
              }
            >
              <option value="no">Repeatable</option>
              <option value="yes">Fire Only Once</option>
            </select>
          </div>
        </div>

        {activeOpt && (
          <>
            <div className="insp-section">
              <div className="insp-section-toggle" style={{ cursor: "default" }}>
                <span>Option {activeOpt.index + 1}</span>
              </div>
              <div className="insp-row" style={{ marginBottom: 0 }}>
                <label>Button Text</label>
                <input
                  className="input"
                  value={optLabel}
                  onChange={(e) => setOptLabel(e.target.value)}
                  onBlur={() => {
                    if (optLabel !== activeOpt.name_text) {
                      void updateEventOption(activeEvent.id, activeOpt.index, {
                        name_text: optLabel,
                      });
                    }
                  }}
                />
              </div>
            </div>

            <VisualEffectsSection
              title={`Option ${activeOpt.index + 1} Effects`}
              pills={activeOpt.effect_pills}
              onChange={(nextPills) =>
                void updateEventOption(activeEvent.id, activeOpt.index, {
                  effect_pills: nextPills,
                })
              }
            />
          </>
        )}
      </div>
    </div>
  );
};

/* ── National Spirit / Idea Inspector ───────────────────────────── */

const IdeaInspector: React.FC = () => {
  const { activeIdea, overview, updateIdea, deleteIdea } = useStudio();
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [showAddMod, setShowAddMod] = useState(false);
  const [modQuery, setModQuery] = useState("");
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [iconQuery, setIconQuery] = useState("");
  const [iconResults, setIconResults] = useState<IconEntry[]>([]);

  useEffect(() => {
    if (!activeIdea) return;
    setName(activeIdea.name);
    setDesc(activeIdea.description);
    setShowAddMod(false);
  }, [activeIdea]);

  useEffect(() => {
    if (!iconPickerOpen) return;
    const h = window.setTimeout(() => {
      void rpc<IconEntry[]>("search_idea_icons", { query: iconQuery, limit: 60 })
        .then(setIconResults)
        .catch(() => setIconResults([]));
    }, 100);
    return () => window.clearTimeout(h);
  }, [iconPickerOpen, iconQuery]);

  if (!activeIdea) {
    return (
      <div className="panel">
        <div className="panel-scroll dim">Select a National Spirit to edit its icon and modifiers.</div>
      </div>
    );
  }

  const catalog = overview?.modifier_catalog ?? [];
  const existingKeys = new Set(activeIdea.modifiers.map((m) => m.key));
  const filteredCatalog = catalog.filter((m) => {
    if (existingKeys.has(m.key)) return false;
    const q = modQuery.trim().toLowerCase();
    return !q || m.label.toLowerCase().includes(q) || m.category.toLowerCase().includes(q);
  });

  const commitModifiers = (next: { key: string; value: number | string | boolean }[]) => {
    void updateIdea(activeIdea.id, { modifiers: next });
  };

  return (
    <div className="panel">
      <div className="panel-toolbar">
        <span className="mono dim" style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
          {activeIdea.id}
        </span>
        <button
          className="btn danger icon-only"
          style={{ height: 22 }}
          title="Delete spirit"
          onClick={() => void deleteIdea(activeIdea.id)}
        >
          <Trash2 size={12} />
        </button>
      </div>
      <div className="panel-scroll" style={{ padding: 0 }}>
        <div className="insp-section">
          <div className="insp-section-toggle" style={{ cursor: "default" }}>
            <span>National Spirit</span>
          </div>

          <div className="insp-row">
            <label>Name</label>
            <input
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => {
                if (name !== activeIdea.name) void updateIdea(activeIdea.id, { name });
              }}
            />
          </div>

          <div className="insp-row top">
            <label style={{ paddingTop: 5 }}>Description</label>
            <textarea
              className="textarea"
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              onBlur={() => {
                if (desc !== activeIdea.description) {
                  void updateIdea(activeIdea.id, { description: desc });
                }
              }}
            />
          </div>

          <div className="insp-row" style={{ marginBottom: 0 }}>
            <label>Icon</label>
            <button
              type="button"
              className="btn"
              style={{
                height: 40,
                padding: "3px 8px",
                justifyContent: "space-between",
                width: "100%",
                minWidth: 0,
                overflow: "hidden",
              }}
              onClick={() => setIconPickerOpen(true)}
            >
              <span style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, flex: 1 }}>
                <span className="focus-emblem-ring" style={{ width: 28, height: 28, marginBottom: 0, flexShrink: 0 }}>
                  {activeIdea.icon_data_uri ? (
                    <img src={activeIdea.icon_data_uri} alt={activeIdea.icon} style={{ width: 22, height: 22 }} />
                  ) : (
                    <Award size={13} className="dim" />
                  )}
                </span>
                <span
                  className="mono muted"
                  style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                >
                  {activeIdea.icon || "Choose icon..."}
                </span>
              </span>
              <ChevronDown size={12} className="dim" style={{ flexShrink: 0 }} />
            </button>
          </div>
        </div>

        <div className="insp-section" style={{ borderBottom: "none" }}>
          <div className="insp-section-toggle" style={{ cursor: "default" }}>
            <span>Modifiers</span>
            <span className="dim mono" style={{ fontSize: 10, fontWeight: 400 }}>
              {activeIdea.modifiers.length}
            </span>
          </div>

          {activeIdea.modifiers.map((m) => (
            <div key={m.key} className="insp-list-row">
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 11.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {m.label}
                </div>
                <div className={`mono val-${m.tone}`} style={{ fontSize: 10.5 }}>
                  {m.display}
                </div>
              </div>
              <input
                className="input mono"
                style={{ width: 72, height: 24, padding: "2px 6px" }}
                type="number"
                step="0.01"
                defaultValue={String(m.value)}
                key={`${activeIdea.id}-${m.key}-${m.value}`}
                onBlur={(e) => {
                  const n = parseFloat(e.target.value);
                  if (!Number.isNaN(n) && n !== m.value) {
                    commitModifiers(
                      activeIdea.modifiers.map((item) =>
                        item.key === m.key ? { key: item.key, value: n } : { key: item.key, value: item.value },
                      ),
                    );
                  }
                }}
              />
              <button
                type="button"
                className="btn danger icon-only"
                style={{ height: 22 }}
                onClick={() =>
                  commitModifiers(
                    activeIdea.modifiers
                      .filter((item) => item.key !== m.key)
                      .map((item) => ({ key: item.key, value: item.value })),
                  )
                }
              >
                <X size={12} />
              </button>
            </div>
          ))}

          <button
            type="button"
            className="btn ghost-btn"
            style={{ width: "100%", justifyContent: "flex-start", border: "1px solid var(--border)", marginTop: 2 }}
            onClick={() => setShowAddMod((v) => !v)}
          >
            <Plus size={12} />
            <span>Add modifier...</span>
          </button>

          {showAddMod && (
            <div className="effect-row-card" style={{ marginTop: 6, padding: 7 }}>
              <input
                className="input"
                style={{ marginBottom: 6 }}
                placeholder="Search modifiers (stability, factory, army)..."
                value={modQuery}
                onChange={(e) => setModQuery(e.target.value)}
                autoFocus
              />
              <div style={{ maxHeight: 170, overflow: "auto", display: "flex", flexDirection: "column", gap: 2 }}>
                {filteredCatalog.map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    className="list-row"
                    onClick={() => {
                      commitModifiers([
                        ...activeIdea.modifiers.map((item) => ({ key: item.key, value: item.value })),
                        { key: t.key, value: t.default },
                      ]);
                      setShowAddMod(false);
                      setModQuery("");
                    }}
                  >
                    <span>{t.label}</span>
                    <span className="dim mono">{t.category}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {iconPickerOpen && (
        <div className="modal-backdrop" onClick={() => setIconPickerOpen(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <span>National Spirit Icons</span>
              <button className="btn ghost-btn icon-only" onClick={() => setIconPickerOpen(false)}>
                <X size={14} />
              </button>
            </div>
            <div className="modal-body">
              <div style={{ position: "relative" }}>
                <Search size={13} style={{ position: "absolute", left: 9, top: 8.5, color: "var(--text-2)" }} />
                <input
                  className="input"
                  style={{ paddingLeft: 28 }}
                  placeholder="Search spirit icons..."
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
                      void updateIdea(activeIdea.id, { icon: entry.name });
                      setIconPickerOpen(false);
                    }}
                  >
                    <div className="focus-emblem-ring" style={{ width: 48, height: 48, marginBottom: 0 }}>
                      {entry.data_uri ? (
                        <img src={entry.data_uri} alt={entry.name} style={{ width: 40, height: 40 }} />
                      ) : (
                        <ImageIcon size={18} className="dim" />
                      )}
                    </div>
                    <span className="mono" style={{ fontSize: 9.5, wordBreak: "break-all", color: "var(--text-1)" }}>
                      {entry.name}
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

/* ── Decision Inspector ─────────────────────────────────────────── */

const DecisionInspector: React.FC = () => {
  const { activeDecision, updateDecision } = useStudio();
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [cost, setCost] = useState("");
  const [daysRemove, setDaysRemove] = useState("");

  useEffect(() => {
    if (!activeDecision) return;
    setName(activeDecision.name);
    setDesc(activeDecision.description);
    setCost(activeDecision.cost != null ? String(activeDecision.cost) : "");
    setDaysRemove(activeDecision.days_remove != null ? String(activeDecision.days_remove) : "");
  }, [activeDecision]);

  if (!activeDecision) {
    return (
      <div className="panel">
        <div className="panel-scroll dim">Select a decision to edit its cost, duration, and effects.</div>
      </div>
    );
  }

  return (
    <div className="panel">
      <div className="panel-toolbar">
        <span className="mono dim">{activeDecision.id}</span>
      </div>
      <div className="panel-scroll" style={{ padding: 0 }}>
        <div className="insp-section">
          <div className="insp-section-toggle" style={{ cursor: "default" }}>
            <span>Decision</span>
            <span className="dim mono" style={{ fontSize: 10, fontWeight: 400 }}>
              {activeDecision.category}
            </span>
          </div>

          <div className="insp-row">
            <label>Name</label>
            <input
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => {
                if (name !== activeDecision.name) void updateDecision(activeDecision.id, { name });
              }}
            />
          </div>

          <div className="insp-row top">
            <label style={{ paddingTop: 5 }}>Description</label>
            <textarea
              className="textarea"
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              onBlur={() => {
                if (desc !== activeDecision.description) {
                  void updateDecision(activeDecision.id, { description: desc });
                }
              }}
            />
          </div>

          <div className="insp-row">
            <label>Cost (PP)</label>
            <input
              className="input mono"
              type="number"
              value={cost}
              onChange={(e) => setCost(e.target.value)}
              onBlur={() => {
                const n = cost.trim() === "" ? null : parseInt(cost, 10);
                if (n !== activeDecision.cost) void updateDecision(activeDecision.id, { cost: n });
              }}
            />
          </div>

          <div className="insp-row">
            <label>Duration</label>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <input
                className="input mono"
                style={{ width: 84 }}
                type="number"
                placeholder="Instant"
                value={daysRemove}
                onChange={(e) => setDaysRemove(e.target.value)}
                onBlur={() => {
                  const n = daysRemove.trim() === "" ? null : parseInt(daysRemove, 10);
                  if (n !== activeDecision.days_remove) {
                    void updateDecision(activeDecision.id, { days_remove: n });
                  }
                }}
              />
              <span className="muted" style={{ fontSize: 11.5 }}>days</span>
            </div>
          </div>

          <div className="insp-row" style={{ marginBottom: 0 }}>
            <label>Repeatable</label>
            <select
              className="select"
              value={activeDecision.fire_only_once ? "once" : "repeat"}
              onChange={(e) =>
                void updateDecision(activeDecision.id, {
                  fire_only_once: e.target.value === "once",
                })
              }
            >
              <option value="repeat">Repeatable</option>
              <option value="once">Fire Only Once</option>
            </select>
          </div>
        </div>

        <VisualEffectsSection
          title="Effects on Click"
          pills={activeDecision.complete_effect_pills}
          onChange={(nextPills) =>
            void updateDecision(activeDecision.id, { complete_effect_pills: nextPills })
          }
        />
      </div>
    </div>
  );
};

/* ── Character Inspector ────────────────────────────────────────── */

const CharacterInspector: React.FC = () => {
  const { activeCharacter, updateCharacter } = useStudio();
  const [name, setName] = useState("");

  useEffect(() => {
    if (!activeCharacter) return;
    setName(activeCharacter.name);
  }, [activeCharacter]);

  if (!activeCharacter) {
    return (
      <div className="panel">
        <div className="panel-scroll dim">Select a character to view portrait and roles.</div>
      </div>
    );
  }

  return (
    <div className="panel">
      <div className="panel-toolbar">
        <span className="mono dim">{activeCharacter.id}</span>
      </div>
      <div className="panel-scroll" style={{ padding: 0 }}>
        <div className="insp-section">
          <div style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 12 }}>
            {activeCharacter.portrait_data_uri ? (
              <img
                src={activeCharacter.portrait_data_uri}
                alt={activeCharacter.name}
                style={{
                  width: 64,
                  height: 84,
                  objectFit: "cover",
                  borderRadius: 5,
                  border: "1px solid var(--border-strong)",
                }}
              />
            ) : (
              <div
                style={{
                  width: 64,
                  height: 84,
                  borderRadius: 5,
                  background: "var(--bg-2)",
                  border: "1px solid var(--border)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <User size={22} className="dim" />
              </div>
            )}
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontWeight: 600, fontSize: 13.5 }}>{activeCharacter.name}</div>
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4 }}>
                {activeCharacter.flag_data_uri && (
                  <img className="flag-thumb" src={activeCharacter.flag_data_uri} alt={activeCharacter.country_tag} />
                )}
                <span className="badge">{activeCharacter.country_tag || "None"}</span>
              </div>
            </div>
          </div>

          <div className="insp-row" style={{ marginBottom: 0 }}>
            <label>Name</label>
            <input
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => {
                if (name.trim() && name !== activeCharacter.name) {
                  void updateCharacter(activeCharacter.id, { name });
                }
              }}
            />
          </div>
        </div>

        <div className="insp-section" style={{ borderBottom: "none" }}>
          <div className="insp-section-toggle" style={{ cursor: "default" }}>
            <span>Roles ({activeCharacter.roles.length})</span>
          </div>
          {activeCharacter.roles.length === 0 ? (
            <div className="dim" style={{ fontSize: 11.5 }}>No roles assigned yet.</div>
          ) : (
            activeCharacter.roles.map((r, i) => (
              <div key={i} className="effect-row-card" style={{ padding: "8px 10px" }}>
                <div style={{ fontWeight: 600, fontSize: 12 }}>{r.label}</div>
                {r.ideology && <div className="muted" style={{ fontSize: 11.5 }}>Ideology: {r.ideology}</div>}
                {r.slot && <div className="muted" style={{ fontSize: 11.5 }}>Slot: {r.slot} · Cost: {r.cost ?? 150} PP</div>}
                {r.skill != null && (
                  <div className="mono dim" style={{ fontSize: 11, marginTop: 3 }}>
                    Skill {r.skill} · Atk {r.attack ?? 1} · Def {r.defense ?? 1}
                    {r.planning != null ? ` · Plan ${r.planning}` : ""}
                    {r.logistics != null ? ` · Log ${r.logistics}` : ""}
                  </div>
                )}
                {r.traits.length > 0 && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 5 }}>
                    {r.traits.map((tr) => (
                      <span key={tr} className="badge">{tr}</span>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

/* ── State / Map Inspector ──────────────────────────────────────── */

const StateInspector: React.FC = () => {
  const { activeState, overview, updateState, paintStateOwner } = useStudio();
  const [owner, setOwner] = useState("");
  const [manpower, setManpower] = useState("0");
  const [newCore, setNewCore] = useState("");

  useEffect(() => {
    if (!activeState) return;
    setOwner(activeState.owner);
    setManpower(String(activeState.manpower));
    setNewCore("");
  }, [activeState]);

  if (!activeState) {
    return (
      <div className="panel">
        <div className="panel-scroll dim">Click any state on the World Map to edit its owner, cores, and population.</div>
      </div>
    );
  }

  const categories = overview?.state_categories ?? [
    "wasteland",
    "pastoral",
    "rural",
    "town",
    "large_town",
    "city",
    "large_city",
    "metropolis",
    "megalopolis",
  ];

  return (
    <div className="panel">
      <div className="panel-toolbar">
        <span className="mono dim">State #{activeState.id}</span>
        {activeState.is_mod_overridden && <span className="badge warn">Mod Override</span>}
      </div>
      <div className="panel-scroll" style={{ padding: 0 }}>
        <div className="insp-section">
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
            {activeState.owner_flag_uri && (
              <img className="flag-thumb" src={activeState.owner_flag_uri} alt={activeState.owner} />
            )}
            <div>
              <div style={{ fontWeight: 620, fontSize: 13.5 }}>{activeState.name}</div>
              <div className="dim mono" style={{ fontSize: 10.5 }}>
                {activeState.province_count} provinces
              </div>
            </div>
          </div>

          <div className="insp-row">
            <label>Owner</label>
            <div style={{ display: "flex", gap: 5 }}>
              <input
                className="input mono"
                maxLength={3}
                value={owner}
                onChange={(e) => setOwner(e.target.value.toUpperCase())}
              />
              <button
                type="button"
                className="btn"
                disabled={owner.trim().length !== 3 || owner.trim() === activeState.owner}
                onClick={() => void paintStateOwner(activeState.id, owner.trim().toUpperCase(), true)}
              >
                Transfer
              </button>
            </div>
          </div>

          <div className="insp-row">
            <label>Category</label>
            <select
              className="select"
              value={activeState.state_category}
              onChange={(e) =>
                void updateState(activeState.id, { state_category: e.target.value })
              }
            >
              {categories.map((cat) => (
                <option key={cat} value={cat}>{cat.replace(/_/g, " ")}</option>
              ))}
            </select>
          </div>

          <div className="insp-row">
            <label>Population</label>
            <input
              className="input mono"
              type="number"
              min={0}
              value={manpower}
              onChange={(e) => setManpower(e.target.value)}
              onBlur={() => {
                const n = parseInt(manpower, 10);
                if (!Number.isNaN(n) && n !== activeState.manpower) {
                  void updateState(activeState.id, { manpower: n });
                }
              }}
            />
          </div>

          <div className="insp-row" style={{ marginBottom: 0 }}>
            <label>DMZ</label>
            <select
              className="select"
              value={activeState.is_demilitarized_zone ? "yes" : "no"}
              onChange={(e) =>
                void updateState(activeState.id, {
                  is_demilitarized_zone: e.target.value === "yes",
                })
              }
            >
              <option value="no">Normal</option>
              <option value="yes">Demilitarized Zone</option>
            </select>
          </div>
        </div>

        <div className="insp-section">
          <div className="insp-section-toggle" style={{ cursor: "default" }}>
            <span>Core Claims ({activeState.cores.length})</span>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginBottom: 8 }}>
            {activeState.cores.map((c) => (
              <span key={c} className="badge" style={{ gap: 4, padding: "2px 6px" }}>
                <span>{c}</span>
                <button
                  type="button"
                  style={{ background: "none", border: "none", padding: 0, cursor: "pointer", display: "flex" }}
                  title={`Remove ${c} core`}
                  onClick={() => void updateState(activeState.id, { remove_cores: [c] })}
                >
                  <X size={10} />
                </button>
              </span>
            ))}
          </div>
          <form
            style={{ display: "flex", gap: 5 }}
            onSubmit={(e) => {
              e.preventDefault();
              if (newCore.trim().length !== 3) return;
              void updateState(activeState.id, { add_cores: [newCore.trim().toUpperCase()] });
              setNewCore("");
            }}
          >
            <input
              className="input mono"
              placeholder="Add core TAG"
              maxLength={3}
              value={newCore}
              onChange={(e) => setNewCore(e.target.value.toUpperCase())}
            />
            <button type="submit" className="btn" disabled={newCore.trim().length !== 3}>
              Add
            </button>
          </form>
        </div>

        {Object.keys(activeState.resources).length > 0 && (
          <div className="insp-section" style={{ borderBottom: "none" }}>
            <div className="insp-section-toggle" style={{ cursor: "default" }}>
              <span>Resources</span>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {Object.entries(activeState.resources).map(([res, amt]) => (
                <span key={res} className="badge" style={{ padding: "3px 7px" }}>
                  {res}: {amt}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

/* ── Domain Inspector Router ────────────────────────────────────── */

export const DomainInspector: React.FC = () => {
  const { activeDomain } = useStudio();
  if (activeDomain === "countries") return <CountryInspector />;
  if (activeDomain === "events") return <EventInspector />;
  if (activeDomain === "ideas") return <IdeaInspector />;
  if (activeDomain === "decisions") return <DecisionInspector />;
  if (activeDomain === "characters") return <CharacterInspector />;
  if (activeDomain === "world_map") return <StateInspector />;
  return null;
};
