import React, { useMemo, useState } from "react";
import {
  Award,
  Flag,
  Gavel,
  GitBranch,
  MapPin,
  Newspaper,
  Plus,
  User,
} from "lucide-react";
import { useStudio } from "../state/studioStore";

const PARTY_COLORS: Record<string, string> = {
  democratic: "#4e79a7",
  communism: "#b34d4d",
  fascism: "#9c6d42",
  neutrality: "#7b8089",
};

function partyColor(party: string): string {
  return PARTY_COLORS[party.toLowerCase()] ?? "#6b707c";
}

/* ── Countries Workspace ────────────────────────────────────────── */

export const CountriesWorkspace: React.FC = () => {
  const {
    overview,
    trees,
    activeCountry,
    openCountry,
    createCountry,
    openTree,
    openState,
  } = useStudio();

  const [showNew, setShowNew] = useState(false);
  const [tag, setTag] = useState("");
  const [name, setName] = useState("");
  const [ruling, setRuling] = useState("neutrality");

  const countries = overview?.countries ?? [];
  const matchingTree = useMemo(
    () =>
      activeCountry
        ? trees.find((t) => t.country_tag?.toUpperCase() === activeCountry.tag.toUpperCase())
        : null,
    [activeCountry, trees],
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tag.trim() || !name.trim()) return;
    try {
      await createCountry({
        tag: tag.trim().toUpperCase(),
        name: name.trim(),
        ruling_party: ruling,
      });
      setTag("");
      setName("");
      setShowNew(false);
    } catch {
      // notified via toast
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
      <div className="panel-toolbar">
        <span style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 560 }}>
          <Flag size={13} className="dim" />
          <span>Countries</span>
          <span className="dim mono">({countries.length})</span>
        </span>
        <button className="btn ghost-btn" onClick={() => setShowNew((v) => !v)}>
          <Plus size={12} />
          <span>New Country</span>
        </button>
      </div>

      <div className="domain-stage">
        {showNew && (
          <form
            className="detail-banner"
            style={{ maxWidth: 520 }}
            onSubmit={(e) => void handleCreate(e)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setShowNew(false);
            }}
          >
            <div style={{ fontWeight: 600 }}>Create Country</div>
            <div style={{ display: "grid", gridTemplateColumns: "82px 1fr 140px", gap: 8 }}>
              <input
                className="input mono"
                placeholder="TAG"
                maxLength={3}
                value={tag}
                onChange={(e) => setTag(e.target.value.toUpperCase())}
                autoFocus
              />
              <input
                className="input"
                placeholder="Country Name (e.g. Kingdom of Bavaria)"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <select
                className="select"
                value={ruling}
                onChange={(e) => setRuling(e.target.value)}
              >
                <option value="democratic">Democratic</option>
                <option value="neutrality">Non-Aligned</option>
                <option value="fascism">Fascist</option>
                <option value="communism">Communist</option>
              </select>
            </div>
            <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
              <button type="button" className="btn" onClick={() => setShowNew(false)}>
                Cancel
              </button>
              <button type="submit" className="btn primary">
                Create Country
              </button>
            </div>
          </form>
        )}

        {activeCountry && (
          <div className="detail-banner">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                {activeCountry.flag_data_uri ? (
                  <img
                    src={activeCountry.flag_data_uri}
                    alt={activeCountry.tag}
                    style={{
                      width: 56,
                      height: 36,
                      objectFit: "cover",
                      borderRadius: 4,
                      border: "1px solid var(--border-strong)",
                    }}
                  />
                ) : (
                  <div
                    style={{
                      width: 56,
                      height: 36,
                      borderRadius: 4,
                      background: `rgb(${activeCountry.color.join(",")})`,
                      border: "1px solid var(--border-strong)",
                    }}
                  />
                )}
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 15, fontWeight: 620 }}>{activeCountry.name}</span>
                    <span className="badge">{activeCountry.tag}</span>
                    <span
                      className="color-swatch"
                      title={`Map Color: rgb(${activeCountry.color.join(", ")})`}
                      style={{ background: `rgb(${activeCountry.color.join(",")})` }}
                    />
                  </div>
                  <div className="muted" style={{ fontSize: 11.5, marginTop: 2 }}>
                    Ruling: {activeCountry.ruling_party}
                    {activeCountry.leader_name ? ` · Leader: ${activeCountry.leader_name}` : ""}
                    {` · Research Slots: ${activeCountry.research_slots}`}
                  </div>
                </div>
              </div>

              <div style={{ display: "flex", gap: 6 }}>
                {activeCountry.capital > 0 && (
                  <button
                    className="btn"
                    onClick={() => void openState(activeCountry.capital, true)}
                  >
                    <MapPin size={12} />
                    <span>Capital State #{activeCountry.capital}</span>
                  </button>
                )}
                {matchingTree && (
                  <button className="btn" onClick={() => void openTree(matchingTree.id)}>
                    <GitBranch size={12} />
                    <span>Focus Tree</span>
                  </button>
                )}
              </div>
            </div>

            {/* Ideology Popularity Stacked Bar */}
            <div>
              <div className="ideology-bar">
                {Object.entries(activeCountry.popularities)
                  .filter(([, pct]) => pct > 0)
                  .map(([party, pct]) => (
                    <div
                      key={party}
                      title={`${party}: ${pct}%`}
                      style={{
                        width: `${pct}%`,
                        background: partyColor(party),
                      }}
                    />
                  ))}
              </div>
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 5, fontSize: 11 }}>
                {Object.entries(activeCountry.popularities).map(([party, pct]) => (
                  <span key={party} style={{ display: "inline-flex", alignItems: "center", gap: 5 }} className="muted">
                    <span
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: "50%",
                        background: partyColor(party),
                      }}
                    />
                    <span>{party}</span>
                    <span className="mono">{pct}%</span>
                  </span>
                ))}
              </div>
            </div>

            {activeCountry.idea_items.length > 0 && (
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                <span className="dim" style={{ fontSize: 11 }}>Starting Spirits:</span>
                {activeCountry.idea_items.map((item) => (
                  <span key={item.id} className="badge" style={{ gap: 5, padding: "2px 7px" }}>
                    {item.icon_data_uri && (
                      <img src={item.icon_data_uri} alt={item.name} style={{ width: 14, height: 14 }} />
                    )}
                    <span>{item.name}</span>
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {countries.length === 0 ? (
          <div className="domain-empty">
            <Flag size={24} className="dim" />
            <div style={{ fontWeight: 560, color: "var(--text-0)" }}>No custom countries in this mod</div>
            <div className="dim" style={{ fontSize: 12 }}>
              Create a new nation visually — its tag, color, politics, and history files are generated automatically.
            </div>
            <button className="btn primary" onClick={() => setShowNew(true)}>
              <Plus size={13} />
              <span>Create Country</span>
            </button>
          </div>
        ) : (
          <div className="entity-grid">
            {countries.map((c) => (
              <button
                key={c.tag}
                className={`entity-card ${activeCountry?.tag === c.tag ? "selected" : ""}`}
                onClick={() => void openCountry(c.tag)}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <span style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                    {c.flag_data_uri ? (
                      <img className="flag-thumb" src={c.flag_data_uri} alt={c.tag} />
                    ) : (
                      <span
                        className="color-swatch"
                        style={{ background: `rgb(${c.color.join(",")})` }}
                      />
                    )}
                    <span style={{ fontWeight: 580, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {c.name}
                    </span>
                  </span>
                  <span className="badge">{c.tag}</span>
                </div>
                <div className="dim" style={{ fontSize: 11.5, display: "flex", justifyContent: "space-between" }}>
                  <span>{c.ruling_party}</span>
                  <span className="mono">Capital #{c.capital}</span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

/* ── Events Workspace ───────────────────────────────────────────── */

export const EventsWorkspace: React.FC = () => {
  const {
    overview,
    activeEvent,
    selectedEventOptionIndex,
    setSelectedEventOptionIndex,
    openEvent,
    createEvent,
    addEventOption,
  } = useStudio();

  const [showNew, setShowNew] = useState(false);
  const [eventId, setEventId] = useState("");
  const [title, setTitle] = useState("");
  const [evType, setEvType] = useState("country_event");

  const events = overview?.events ?? [];

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventId.trim()) return;
    const cleanId = eventId.includes(".") ? eventId.trim() : `mod_event.${eventId.trim()}`;
    try {
      await createEvent({
        event_id: cleanId,
        title: title.trim() || "New Event",
        event_type: evType,
      });
      setEventId("");
      setTitle("");
      setShowNew(false);
    } catch {
      // toast notified
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
      <div className="panel-toolbar">
        <span style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 560 }}>
          <Newspaper size={13} className="dim" />
          <span>Events</span>
          <span className="dim mono">({events.length})</span>
        </span>
        <button className="btn ghost-btn" onClick={() => setShowNew((v) => !v)}>
          <Plus size={12} />
          <span>New Event</span>
        </button>
      </div>

      <div className="domain-stage">
        {showNew && (
          <form
            className="detail-banner"
            style={{ maxWidth: 520 }}
            onSubmit={(e) => void handleCreate(e)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setShowNew(false);
            }}
          >
            <div style={{ fontWeight: 600 }}>Create Event</div>
            <div style={{ display: "grid", gridTemplateColumns: "150px 1fr", gap: 8 }}>
              <input
                className="input mono"
                placeholder="namespace.1"
                value={eventId}
                onChange={(e) => setEventId(e.target.value)}
                autoFocus
              />
              <input
                className="input"
                placeholder="Event headline"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <select
                className="select"
                style={{ width: 170 }}
                value={evType}
                onChange={(e) => setEvType(e.target.value)}
              >
                <option value="country_event">Country Event</option>
                <option value="news_event">World News Event</option>
              </select>
              <div style={{ display: "flex", gap: 6 }}>
                <button type="button" className="btn" onClick={() => setShowNew(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn primary">
                  Create Event
                </button>
              </div>
            </div>
          </form>
        )}

        {activeEvent && (
          <div style={{ marginBottom: 18 }}>
            <div className="event-preview-card">
              <div className="event-preview-header">
                <div>
                  <div className="hoi4-plaque-title">{activeEvent.title_text}</div>
                  <div className="mono dim" style={{ fontSize: 10.5, marginTop: 2 }}>
                    {activeEvent.id} ·{" "}
                    {activeEvent.event_type === "news_event" ? "World News" : "Country Event"}
                    {activeEvent.is_triggered_only ? " · Triggered Only" : ""}
                  </div>
                </div>
                <button
                  className="btn ghost-btn"
                  style={{ height: 24, fontSize: 11 }}
                  onClick={() =>
                    void addEventOption(
                      activeEvent.id,
                      `Option ${activeEvent.options.length + 1}`,
                    )
                  }
                >
                  <Plus size={12} />
                  <span>Add Option</span>
                </button>
              </div>

              {activeEvent.picture_data_uri && (
                <div style={{ padding: "10px 14px 0" }}>
                  <img
                    src={activeEvent.picture_data_uri}
                    alt={activeEvent.picture}
                    style={{
                      width: "100%",
                      maxHeight: 150,
                      objectFit: "cover",
                      borderRadius: 4,
                      border: "1px solid var(--border)",
                    }}
                  />
                </div>
              )}

              <div style={{ padding: "12px 14px" }}>
                <div className="hoi4-plaque-desc" style={{ marginTop: 0, marginBottom: 12 }}>
                  {activeEvent.desc_text || "No event story description written yet."}
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {activeEvent.options.map((opt) => (
                    <button
                      key={opt.index}
                      type="button"
                      className={`event-option-btn ${
                        selectedEventOptionIndex === opt.index ? "selected" : ""
                      }`}
                      onClick={() => setSelectedEventOptionIndex(opt.index)}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span style={{ fontWeight: 560, color: "var(--text-0)" }}>
                          {opt.name_text}
                        </span>
                        <span className="dim mono" style={{ fontSize: 10 }}>
                          Option {opt.index + 1}
                        </span>
                      </div>
                      {opt.effect_pills.length > 0 && (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                          {opt.effect_pills.map((pill, pi) => (
                            <span
                              key={pi}
                              className={`mono val-${pill.tooltip_line?.tone ?? "info"}`}
                              style={{ fontSize: 10.5 }}
                            >
                              {pill.tooltip_line?.text ?? `${pill.label}: ${pill.summary}`}
                            </span>
                          ))}
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {events.length === 0 ? (
          <div className="domain-empty">
            <Newspaper size={24} className="dim" />
            <div style={{ fontWeight: 560, color: "var(--text-0)" }}>No events in this mod yet</div>
            <div className="dim" style={{ fontSize: 12 }}>
              Build country and world news events visually with branching choices and effect pills.
            </div>
            <button className="btn primary" onClick={() => setShowNew(true)}>
              <Plus size={13} />
              <span>Create Event</span>
            </button>
          </div>
        ) : (
          <div className="entity-grid">
            {events.map((ev) => (
              <button
                key={ev.id}
                className={`entity-card ${activeEvent?.id === ev.id ? "selected" : ""}`}
                onClick={() => void openEvent(ev.id)}
              >
                <div style={{ fontWeight: 580, color: "var(--text-0)" }}>{ev.title}</div>
                <div className="dim mono" style={{ fontSize: 11, display: "flex", justifyContent: "space-between" }}>
                  <span>{ev.id}</span>
                  <span>{ev.option_count} opt</span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

/* ── National Spirits / Ideas Workspace ─────────────────────────── */

export const SpiritsWorkspace: React.FC = () => {
  const { overview, activeIdea, openIdea, createIdea } = useStudio();
  const [showNew, setShowNew] = useState(false);
  const [ideaId, setIdeaId] = useState("");
  const [name, setName] = useState("");

  const ideas = overview?.ideas ?? [];

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ideaId.trim()) return;
    try {
      await createIdea({ idea_id: ideaId.trim(), name: name.trim() || ideaId.trim() });
      setIdeaId("");
      setName("");
      setShowNew(false);
    } catch {
      // toast notified
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
      <div className="panel-toolbar">
        <span style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 560 }}>
          <Award size={13} className="dim" />
          <span>National Spirits</span>
          <span className="dim mono">({ideas.length})</span>
        </span>
        <button className="btn ghost-btn" onClick={() => setShowNew((v) => !v)}>
          <Plus size={12} />
          <span>New Spirit</span>
        </button>
      </div>

      <div className="domain-stage">
        {showNew && (
          <form
            className="detail-banner"
            style={{ maxWidth: 500 }}
            onSubmit={(e) => void handleCreate(e)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setShowNew(false);
            }}
          >
            <div style={{ fontWeight: 600 }}>Create National Spirit</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <input
                className="input mono"
                placeholder="spirit_id (e.g. booming_industry)"
                value={ideaId}
                onChange={(e) => setIdeaId(e.target.value)}
                autoFocus
              />
              <input
                className="input"
                placeholder="Display name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
              <button type="button" className="btn" onClick={() => setShowNew(false)}>
                Cancel
              </button>
              <button type="submit" className="btn primary">
                Create Spirit
              </button>
            </div>
          </form>
        )}

        {activeIdea && (
          <div className="detail-banner" style={{ maxWidth: 620 }}>
            <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
              <div className="focus-emblem-ring" style={{ width: 52, height: 52, marginBottom: 0, flexShrink: 0 }}>
                {activeIdea.icon_data_uri ? (
                  <img src={activeIdea.icon_data_uri} alt={activeIdea.name} style={{ width: 42, height: 42 }} />
                ) : (
                  <Award size={20} className="dim" />
                )}
              </div>
              <div>
                <div className="hoi4-plaque-title">{activeIdea.name}</div>
                <div className="mono dim" style={{ fontSize: 10.5 }}>{activeIdea.id}</div>
                {activeIdea.description && (
                  <div className="muted" style={{ fontSize: 11.5, marginTop: 3 }}>
                    {activeIdea.description}
                  </div>
                )}
              </div>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {activeIdea.modifiers.length === 0 ? (
                <span className="dim" style={{ fontSize: 11.5 }}>
                  No modifiers yet — add modifiers in the Properties panel.
                </span>
              ) : (
                activeIdea.modifiers.map((m) => (
                  <span key={m.key} className="badge" style={{ padding: "3px 8px", gap: 6 }}>
                    <span style={{ fontFamily: "var(--font-ui)" }}>{m.label}</span>
                    <span className={`val-${m.tone}`}>{m.display}</span>
                  </span>
                ))
              )}
            </div>
          </div>
        )}

        {ideas.length === 0 ? (
          <div className="domain-empty">
            <Award size={24} className="dim" />
            <div style={{ fontWeight: 560, color: "var(--text-0)" }}>No National Spirits yet</div>
            <div className="dim" style={{ fontSize: 12 }}>
              Create National Spirits with real HOI4 icons and visual modifier rows.
            </div>
            <button className="btn primary" onClick={() => setShowNew(true)}>
              <Plus size={13} />
              <span>Create Spirit</span>
            </button>
          </div>
        ) : (
          <div className="entity-grid">
            {ideas.map((idea) => (
              <button
                key={idea.id}
                className={`entity-card ${activeIdea?.id === idea.id ? "selected" : ""}`}
                onClick={() => void openIdea(idea.id)}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <div className="focus-emblem-ring" style={{ width: 38, height: 38, marginBottom: 0, flexShrink: 0 }}>
                    {idea.icon_data_uri ? (
                      <img src={idea.icon_data_uri} alt={idea.name} style={{ width: 30, height: 30 }} />
                    ) : (
                      <Award size={15} className="dim" />
                    )}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 580, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {idea.name}
                    </div>
                    <div className="dim mono" style={{ fontSize: 10.5 }}>
                      {idea.modifier_count} modifier{idea.modifier_count === 1 ? "" : "s"}
                    </div>
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

/* ── Decisions Workspace ────────────────────────────────────────── */

export const DecisionsWorkspace: React.FC = () => {
  const { overview, activeDecision, openDecision, createDecision } = useStudio();
  const [showNew, setShowNew] = useState(false);
  const [decId, setDecId] = useState("");
  const [name, setName] = useState("");
  const [catId, setCatId] = useState(
    overview?.decision_categories[0]?.id ?? "political_actions",
  );

  const decisions = overview?.decisions ?? [];

  const grouped = useMemo(() => {
    const map = new Map<string, typeof decisions>();
    for (const d of decisions) {
      const k = d.category || "uncategorized";
      const list = map.get(k) ?? [];
      list.push(d);
      map.set(k, list);
    }
    return Array.from(map.entries());
  }, [decisions]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!decId.trim()) return;
    try {
      await createDecision({
        category_id: catId.trim() || "political_actions",
        decision_id: decId.trim(),
        name: name.trim() || decId.trim(),
      });
      setDecId("");
      setName("");
      setShowNew(false);
    } catch {
      // toast notified
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
      <div className="panel-toolbar">
        <span style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 560 }}>
          <Gavel size={13} className="dim" />
          <span>Decisions</span>
          <span className="dim mono">({decisions.length})</span>
        </span>
        <button className="btn ghost-btn" onClick={() => setShowNew((v) => !v)}>
          <Plus size={12} />
          <span>New Decision</span>
        </button>
      </div>

      <div className="domain-stage">
        {showNew && (
          <form
            className="detail-banner"
            style={{ maxWidth: 520 }}
            onSubmit={(e) => void handleCreate(e)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setShowNew(false);
            }}
          >
            <div style={{ fontWeight: 600 }}>Create Decision</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <input
                className="input mono"
                placeholder="decision_id"
                value={decId}
                onChange={(e) => setDecId(e.target.value)}
                autoFocus
              />
              <input
                className="input"
                placeholder="Display name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <input
              className="input mono"
              placeholder="Category ID (e.g. political_actions)"
              value={catId}
              onChange={(e) => setCatId(e.target.value)}
            />
            <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
              <button type="button" className="btn" onClick={() => setShowNew(false)}>
                Cancel
              </button>
              <button type="submit" className="btn primary">
                Create Decision
              </button>
            </div>
          </form>
        )}

        {decisions.length === 0 ? (
          <div className="domain-empty">
            <Gavel size={24} className="dim" />
            <div style={{ fontWeight: 560, color: "var(--text-0)" }}>No decisions yet</div>
            <div className="dim" style={{ fontSize: 12 }}>
              Create political decisions & timed missions visually with costs, timers, and effect pills.
            </div>
            <button className="btn primary" onClick={() => setShowNew(true)}>
              <Plus size={13} />
              <span>Create Decision</span>
            </button>
          </div>
        ) : (
          grouped.map(([cat, list]) => (
            <div key={cat} style={{ marginBottom: 18 }}>
              <div className="section-header" style={{ marginTop: 0 }}>
                <span>{cat} ({list.length})</span>
              </div>
              <div className="entity-grid">
                {list.map((d) => (
                  <button
                    key={d.id}
                    className={`entity-card ${activeDecision?.id === d.id ? "selected" : ""}`}
                    onClick={() => void openDecision(d.id)}
                  >
                    <div style={{ fontWeight: 580 }}>{d.name}</div>
                    <div className="dim mono" style={{ fontSize: 11, display: "flex", gap: 8 }}>
                      <span>{d.cost != null ? `${d.cost} PP` : "Free"}</span>
                      {d.days_remove != null && <span>· {d.days_remove}d</span>}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

/* ── Characters Workspace ───────────────────────────────────────── */

export const CharactersWorkspace: React.FC = () => {
  const { overview, activeTree, activeCharacter, openCharacter, createCharacter } = useStudio();
  const [showNew, setShowNew] = useState(false);
  const [name, setName] = useState("");
  const [tag, setTag] = useState(
    overview?.countries[0]?.tag ?? activeTree?.country_tag ?? "GER",
  );
  const [roleType, setRoleType] = useState("country_leader");

  const characters = overview?.characters ?? [];

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !tag.trim()) return;
    const slug = `${tag.trim().toUpperCase()}_${name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")}`;
    try {
      await createCharacter({
        country_tag: tag.trim().toUpperCase(),
        character_id: slug,
        name: name.trim(),
        role_type: roleType,
      });
      setName("");
      setShowNew(false);
    } catch {
      // toast notified
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
      <div className="panel-toolbar">
        <span style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 560 }}>
          <User size={13} className="dim" />
          <span>Characters</span>
          <span className="dim mono">({characters.length})</span>
        </span>
        <button className="btn ghost-btn" onClick={() => setShowNew((v) => !v)}>
          <Plus size={12} />
          <span>New Character</span>
        </button>
      </div>

      <div className="domain-stage">
        {showNew && (
          <form
            className="detail-banner"
            style={{ maxWidth: 520 }}
            onSubmit={(e) => void handleCreate(e)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setShowNew(false);
            }}
          >
            <div style={{ fontWeight: 600 }}>Create Character</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 78px 130px", gap: 8 }}>
              <input
                className="input"
                placeholder="Full Name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoFocus
              />
              <input
                className="input mono"
                maxLength={3}
                placeholder="TAG"
                value={tag}
                onChange={(e) => setTag(e.target.value.toUpperCase())}
              />
              <select
                className="select"
                value={roleType}
                onChange={(e) => setRoleType(e.target.value)}
              >
                <option value="country_leader">Leader</option>
                <option value="general">General</option>
                <option value="advisor">Advisor</option>
              </select>
            </div>
            <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
              <button type="button" className="btn" onClick={() => setShowNew(false)}>
                Cancel
              </button>
              <button type="submit" className="btn primary">
                Create Character
              </button>
            </div>
          </form>
        )}

        {characters.length === 0 ? (
          <div className="domain-empty">
            <User size={24} className="dim" />
            <div style={{ fontWeight: 560, color: "var(--text-0)" }}>No characters yet</div>
            <div className="dim" style={{ fontSize: 12 }}>
              Create Country Leaders, Generals, Admirals, and Political Advisors visually.
            </div>
            <button className="btn primary" onClick={() => setShowNew(true)}>
              <Plus size={13} />
              <span>Create Character</span>
            </button>
          </div>
        ) : (
          <div className="entity-grid">
            {characters.map((ch) => (
              <button
                key={ch.id}
                className={`entity-card ${activeCharacter?.id === ch.id ? "selected" : ""}`}
                onClick={() => void openCharacter(ch.id)}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  {ch.portrait_data_uri ? (
                    <img
                      src={ch.portrait_data_uri}
                      alt={ch.name}
                      style={{
                        width: 40,
                        height: 52,
                        objectFit: "cover",
                        borderRadius: 4,
                        border: "1px solid var(--border-strong)",
                        flexShrink: 0,
                      }}
                    />
                  ) : (
                    <div
                      style={{
                        width: 40,
                        height: 52,
                        borderRadius: 4,
                        background: "var(--bg-2)",
                        border: "1px solid var(--border)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      <User size={16} className="dim" />
                    </div>
                  )}
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 580, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {ch.name}
                    </div>
                    <div className="dim mono" style={{ fontSize: 10.5, marginTop: 2 }}>
                      {ch.country_tag || "Unassigned"}
                    </div>
                    <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 4 }}>
                      {ch.roles.map((r, i) => (
                        <span key={i} className="badge">{r}</span>
                      ))}
                    </div>
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
