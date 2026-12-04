import React, { useMemo, useState } from "react";
import { IDockviewPanelProps } from "dockview";
import {
  Award,
  ChevronDown,
  ChevronRight,
  Flag,
  FolderOpen,
  FolderPlus,
  Gavel,
  GitBranch,
  Globe,
  MapPin,
  Newspaper,
  Plus,
  Search,
  Trash2,
  User,
  X,
} from "lucide-react";
import { useStudio } from "../state/studioStore";

type CreateKind =
  | null
  | "tree"
  | "country"
  | "event"
  | "idea"
  | "decision"
  | "character";

export const ExplorerPanel: React.FC<IDockviewPanelProps> = () => {
  const {
    mods,
    activeModPath,
    activeDomain,
    overview,
    overviewPendingDomains,
    trees,
    activeTree,
    activeCountry,
    activeEvent,
    activeIdea,
    activeDecision,
    activeCharacter,
    activeState,
    setActiveDomain,
    openMod,
    openTree,
    createTree,
    openCountry,
    createCountry,
    openEvent,
    createEvent,
    openIdea,
    createIdea,
    openDecision,
    createDecision,
    openCharacter,
    createCharacter,
    openState,
    setNewModOpen,
    setModPendingDelete,
  } = useStudio();

  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState<CreateKind>(null);
  const [showWorkshop, setShowWorkshop] = useState(false);

  // Collapsible domain sections
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    trees: true,
    map: true,
    countries: true,
    events: true,
    ideas: true,
    decisions: false,
    characters: false,
  });

  // Inline create form state (all reset cleanly on cancel / Esc)
  const defaultTag =
    overview?.countries[0]?.tag ?? activeTree?.country_tag ?? trees[0]?.country_tag ?? "GER";
  const [fId, setFId] = useState("");
  const [fName, setFName] = useState("");
  const [fTag, setFTag] = useState("");
  const [fCategory, setFCategory] = useState("political_actions");
  const [fRole, setFRole] = useState("country_leader");

  const toggleSection = (key: string) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const startCreate = (kind: Exclude<CreateKind, null>) => {
    if (creating === kind) {
      cancelCreate();
      return;
    }
    setCreating(kind);
    setFId("");
    setFName("");
    setFTag(defaultTag);
    setFCategory(overview?.decision_categories[0]?.id ?? "political_actions");
    setFRole("country_leader");
    const secKey =
      kind === "tree"
        ? "trees"
        : kind === "country"
          ? "countries"
          : kind === "event"
            ? "events"
            : kind === "idea"
              ? "ideas"
              : kind === "decision"
                ? "decisions"
                : "characters";
    setOpenSections((prev) => ({ ...prev, [secKey]: true }));
  };

  const cancelCreate = () => {
    setCreating(null);
    setFId("");
    setFName("");
    setFTag("");
  };

  const onFormKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      cancelCreate();
    }
  };

  const q = query.trim().toLowerCase();
  const isDomainLoading = (key: string) => overviewPendingDomains.includes(key);

  const filteredTrees = useMemo(
    () =>
      trees.filter(
        (t) =>
          !q ||
          t.id.toLowerCase().includes(q) ||
          (t.country_tag ?? "").toLowerCase().includes(q),
      ),
    [trees, q],
  );

  const filteredCountries = useMemo(
    () =>
      (overview?.countries ?? []).filter(
        (c) => !q || c.tag.toLowerCase().includes(q) || c.name.toLowerCase().includes(q),
      ),
    [overview, q],
  );

  const filteredEvents = useMemo(
    () =>
      (overview?.events ?? []).filter(
        (ev) => !q || ev.id.toLowerCase().includes(q) || ev.title.toLowerCase().includes(q),
      ),
    [overview, q],
  );

  const filteredIdeas = useMemo(
    () =>
      (overview?.ideas ?? []).filter(
        (i) => !q || i.id.toLowerCase().includes(q) || i.name.toLowerCase().includes(q),
      ),
    [overview, q],
  );

  const filteredDecisions = useMemo(
    () =>
      (overview?.decisions ?? []).filter(
        (d) =>
          !q ||
          d.id.toLowerCase().includes(q) ||
          d.name.toLowerCase().includes(q) ||
          d.category.toLowerCase().includes(q),
      ),
    [overview, q],
  );

  const filteredCharacters = useMemo(
    () =>
      (overview?.characters ?? []).filter(
        (ch) =>
          !q ||
          ch.name.toLowerCase().includes(q) ||
          ch.id.toLowerCase().includes(q) ||
          ch.country_tag.toLowerCase().includes(q),
      ),
    [overview, q],
  );

  const filteredStates = useMemo(
    () =>
      (overview?.states ?? []).filter(
        (s) =>
          !q ||
          s.name.toLowerCase().includes(q) ||
          String(s.id).includes(q) ||
          s.owner.toLowerCase().includes(q),
      ),
    [overview, q],
  );

  const localMods = useMemo(
    () =>
      mods.filter(
        (m) => m.source === "local" && (!q || m.name.toLowerCase().includes(q)),
      ),
    [mods, q],
  );

  const workshopMods = useMemo(
    () =>
      mods.filter(
        (m) =>
          m.source === "workshop" && (!q || m.name.toLowerCase().includes(q)),
      ),
    [mods, q],
  );

  const handleSubmitCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (creating === "tree") {
        if (!fId.trim() || !fTag.trim()) return;
        await createTree(fId.trim(), fTag.trim().toUpperCase());
      } else if (creating === "country") {
        if (!fTag.trim() || !fName.trim()) return;
        await createCountry({ tag: fTag.trim().toUpperCase(), name: fName.trim() });
      } else if (creating === "event") {
        if (!fId.trim()) return;
        const cleanId = fId.includes(".") ? fId.trim() : `${defaultTag.toLowerCase()}.${fId.trim()}`;
        await createEvent({ event_id: cleanId, title: fName.trim() || "New Event" });
      } else if (creating === "idea") {
        if (!fId.trim()) return;
        await createIdea({ idea_id: fId.trim(), name: fName.trim() || fId.trim() });
      } else if (creating === "decision") {
        if (!fId.trim()) return;
        await createDecision({
          category_id: fCategory.trim() || "political_actions",
          decision_id: fId.trim(),
          name: fName.trim() || fId.trim(),
        });
      } else if (creating === "character") {
        if (!fTag.trim() || !fName.trim()) return;
        const slug =
          fId.trim() ||
          `${fTag.trim().toUpperCase()}_${fName.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_")}`;
        await createCharacter({
          country_tag: fTag.trim().toUpperCase(),
          character_id: slug,
          name: fName.trim(),
          role_type: fRole,
        });
      }
      cancelCreate();
    } catch {
      // toast notified by store
    }
  };

  return (
    <div className="panel">
      <div className="panel-toolbar">
        <div style={{ position: "relative", flex: 1 }}>
          <Search
            size={12}
            style={{
              position: "absolute",
              left: 8,
              top: 8,
              color: "var(--text-2)",
            }}
          />
          <input
            className="input"
            style={{ paddingLeft: 25 }}
            placeholder="Filter mod content..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>

      <div className="panel-scroll">
        {activeModPath && (
          <>
            {/* ── Focus Trees ────────────────────────────────────── */}
            <div className="section-header">
              <button
                type="button"
                className="explorer-section-btn"
                onClick={() => toggleSection("trees")}
              >
                {openSections.trees ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                <span>Focus Trees ({filteredTrees.length})</span>
              </button>
              <button
                type="button"
                className="btn ghost-btn icon-only"
                title={creating === "tree" ? "Cancel" : "New focus tree"}
                onClick={() => startCreate("tree")}
              >
                {creating === "tree" ? <X size={12} /> : <Plus size={12} />}
              </button>
            </div>

            {creating === "tree" && (
              <form
                className="inline-create-card"
                onSubmit={(e) => void handleSubmitCreate(e)}
                onKeyDown={onFormKeyDown}
              >
                <input
                  className="input mono"
                  placeholder="tree_id (e.g. lux_focus)"
                  value={fId}
                  onChange={(e) => setFId(e.target.value)}
                  autoFocus
                />
                <div style={{ display: "flex", gap: 5 }}>
                  <input
                    className="input mono"
                    style={{ width: 58 }}
                    placeholder="TAG"
                    maxLength={3}
                    value={fTag}
                    onChange={(e) => setFTag(e.target.value.toUpperCase())}
                  />
                  <button type="button" className="btn" onClick={cancelCreate}>
                    Cancel
                  </button>
                  <button className="btn primary" type="submit" style={{ flex: 1 }}>
                    Create
                  </button>
                </div>
              </form>
            )}

            {openSections.trees &&
              (filteredTrees.length === 0 ? (
                <div className="dim" style={{ padding: "3px 6px", fontSize: 11.5 }}>
                  No focus trees yet.
                </div>
              ) : (
                filteredTrees.map((t) => (
                  <button
                    key={t.id}
                    className={`list-row ${
                      activeDomain === "focus_trees" && activeTree?.id === t.id ? "active" : ""
                    }`}
                    onClick={() => void openTree(t.id)}
                  >
                    <span style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
                      {t.flag_data_uri ? (
                        <img
                          className="flag-thumb"
                          src={t.flag_data_uri}
                          alt={t.country_tag ?? ""}
                        />
                      ) : (
                        <GitBranch size={12} className="dim" style={{ flexShrink: 0 }} />
                      )}
                      <span
                        className="mono"
                        style={{
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {t.id}
                      </span>
                    </span>
                    <span className="dim mono">{t.focus_count}</span>
                  </button>
                ))
              ))}

            {/* ── World Map & States ─────────────────────────────── */}
            <div className="section-header">
              <button
                type="button"
                className="explorer-section-btn"
                onClick={() => toggleSection("map")}
              >
                {openSections.map ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                <span>
                  World Map & States ({isDomainLoading("states") ? "…" : filteredStates.length})
                </span>
              </button>
            </div>

            {openSections.map && (
              <>
                <button
                  className={`list-row ${activeDomain === "world_map" && !activeState ? "active" : ""}`}
                  onClick={() => setActiveDomain("world_map")}
                >
                  <span style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
                    <Globe size={12} className="dim" style={{ flexShrink: 0 }} />
                    <span>Open Interactive Map</span>
                  </span>
                  <span className="dim mono" style={{ fontSize: 10 }}>WebGL2</span>
                </button>
                {filteredStates.slice(0, 24).map((st) => (
                  <button
                    key={st.id}
                    className={`list-row ${
                      activeDomain === "world_map" && activeState?.id === st.id ? "active" : ""
                    }`}
                    onClick={() => void openState(st.id, true)}
                  >
                    <span style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
                      {st.owner_flag_uri ? (
                        <img className="flag-thumb" src={st.owner_flag_uri} alt={st.owner} />
                      ) : (
                        <MapPin size={12} className="dim" style={{ flexShrink: 0 }} />
                      )}
                      <span
                        style={{
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {st.name}
                      </span>
                    </span>
                    <span className="dim mono">{st.owner || `#${st.id}`}</span>
                  </button>
                ))}
              </>
            )}

            {/* ── Countries ──────────────────────────────────────── */}
            <div className="section-header">
              <button
                type="button"
                className="explorer-section-btn"
                onClick={() => toggleSection("countries")}
              >
                {openSections.countries ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                <span>
                  Countries ({isDomainLoading("countries") ? "…" : filteredCountries.length})
                </span>
              </button>
              <button
                type="button"
                className="btn ghost-btn icon-only"
                title={creating === "country" ? "Cancel" : "New country"}
                onClick={() => startCreate("country")}
              >
                {creating === "country" ? <X size={12} /> : <Plus size={12} />}
              </button>
            </div>

            {creating === "country" && (
              <form
                className="inline-create-card"
                onSubmit={(e) => void handleSubmitCreate(e)}
                onKeyDown={onFormKeyDown}
              >
                <input
                  className="input"
                  placeholder="Country name (e.g. Bavaria)"
                  value={fName}
                  onChange={(e) => setFName(e.target.value)}
                  autoFocus
                />
                <div style={{ display: "flex", gap: 5 }}>
                  <input
                    className="input mono"
                    style={{ width: 58 }}
                    placeholder="TAG"
                    maxLength={3}
                    value={fTag}
                    onChange={(e) => setFTag(e.target.value.toUpperCase())}
                  />
                  <button type="button" className="btn" onClick={cancelCreate}>
                    Cancel
                  </button>
                  <button className="btn primary" type="submit" style={{ flex: 1 }}>
                    Create
                  </button>
                </div>
              </form>
            )}

            {openSections.countries &&
              (filteredCountries.length === 0 ? (
                <button
                  className="list-row dim"
                  style={{ fontSize: 11.5 }}
                  onClick={() => setActiveDomain("countries")}
                >
                  <span>
                    {isDomainLoading("countries") ? "Loading countries..." : "No custom countries yet."}
                  </span>
                </button>
              ) : (
                filteredCountries.slice(0, 80).map((c) => (
                  <button
                    key={c.tag}
                    className={`list-row ${
                      activeDomain === "countries" && activeCountry?.tag === c.tag ? "active" : ""
                    }`}
                    onClick={() => void openCountry(c.tag)}
                  >
                    <span style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
                      {c.flag_data_uri ? (
                        <img className="flag-thumb" src={c.flag_data_uri} alt={c.tag} />
                      ) : (
                        <span
                          className="color-swatch"
                          style={{
                            background: `rgb(${c.color[0]}, ${c.color[1]}, ${c.color[2]})`,
                          }}
                        />
                      )}
                      <span
                        style={{
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {c.name}
                      </span>
                    </span>
                    <span className="dim mono">{c.tag}</span>
                  </button>
                ))
              ))}

            {/* ── Events ─────────────────────────────────────────── */}
            <div className="section-header">
              <button
                type="button"
                className="explorer-section-btn"
                onClick={() => toggleSection("events")}
              >
                {openSections.events ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                <span>Events ({isDomainLoading("events") ? "…" : filteredEvents.length})</span>
              </button>
              <button
                type="button"
                className="btn ghost-btn icon-only"
                title={creating === "event" ? "Cancel" : "New event"}
                onClick={() => startCreate("event")}
              >
                {creating === "event" ? <X size={12} /> : <Plus size={12} />}
              </button>
            </div>

            {creating === "event" && (
              <form
                className="inline-create-card"
                onSubmit={(e) => void handleSubmitCreate(e)}
                onKeyDown={onFormKeyDown}
              >
                <input
                  className="input mono"
                  placeholder={`event id (e.g. ${defaultTag.toLowerCase()}.1)`}
                  value={fId}
                  onChange={(e) => setFId(e.target.value)}
                  autoFocus
                />
                <input
                  className="input"
                  placeholder="Event headline"
                  value={fName}
                  onChange={(e) => setFName(e.target.value)}
                />
                <div style={{ display: "flex", gap: 5 }}>
                  <button type="button" className="btn" onClick={cancelCreate}>
                    Cancel
                  </button>
                  <button className="btn primary" type="submit" style={{ flex: 1 }}>
                    Create
                  </button>
                </div>
              </form>
            )}

            {openSections.events &&
              (filteredEvents.length === 0 ? (
                <button
                  className="list-row dim"
                  style={{ fontSize: 11.5 }}
                  onClick={() => setActiveDomain("events")}
                >
                  <span>{isDomainLoading("events") ? "Loading events..." : "No events yet."}</span>
                </button>
              ) : (
                filteredEvents.slice(0, 40).map((ev) => (
                  <button
                    key={ev.id}
                    className={`list-row ${
                      activeDomain === "events" && activeEvent?.id === ev.id ? "active" : ""
                    }`}
                    onClick={() => void openEvent(ev.id)}
                  >
                    <span style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
                      <Newspaper size={12} className="dim" style={{ flexShrink: 0 }} />
                      <span
                        style={{
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {ev.title}
                      </span>
                    </span>
                    <span className="dim mono">{ev.option_count}</span>
                  </button>
                ))
              ))}

            {/* ── National Spirits / Ideas ───────────────────────── */}
            <div className="section-header">
              <button
                type="button"
                className="explorer-section-btn"
                onClick={() => toggleSection("ideas")}
              >
                {openSections.ideas ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                <span>
                  National Spirits ({isDomainLoading("ideas") ? "…" : filteredIdeas.length})
                </span>
              </button>
              <button
                type="button"
                className="btn ghost-btn icon-only"
                title={creating === "idea" ? "Cancel" : "New national spirit"}
                onClick={() => startCreate("idea")}
              >
                {creating === "idea" ? <X size={12} /> : <Plus size={12} />}
              </button>
            </div>

            {creating === "idea" && (
              <form
                className="inline-create-card"
                onSubmit={(e) => void handleSubmitCreate(e)}
                onKeyDown={onFormKeyDown}
              >
                <input
                  className="input mono"
                  placeholder="spirit_id"
                  value={fId}
                  onChange={(e) => setFId(e.target.value)}
                  autoFocus
                />
                <input
                  className="input"
                  placeholder="Display name"
                  value={fName}
                  onChange={(e) => setFName(e.target.value)}
                />
                <div style={{ display: "flex", gap: 5 }}>
                  <button type="button" className="btn" onClick={cancelCreate}>
                    Cancel
                  </button>
                  <button className="btn primary" type="submit" style={{ flex: 1 }}>
                    Create
                  </button>
                </div>
              </form>
            )}

            {openSections.ideas &&
              (filteredIdeas.length === 0 ? (
                <button
                  className="list-row dim"
                  style={{ fontSize: 11.5 }}
                  onClick={() => setActiveDomain("ideas")}
                >
                  <span>
                    {isDomainLoading("ideas") ? "Loading national spirits..." : "No national spirits yet."}
                  </span>
                </button>
              ) : (
                filteredIdeas.slice(0, 40).map((idea) => (
                  <button
                    key={idea.id}
                    className={`list-row ${
                      activeDomain === "ideas" && activeIdea?.id === idea.id ? "active" : ""
                    }`}
                    onClick={() => void openIdea(idea.id)}
                  >
                    <span style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
                      {idea.icon_data_uri ? (
                        <img
                          src={idea.icon_data_uri}
                          alt={idea.name}
                          style={{ width: 16, height: 16, objectFit: "contain", flexShrink: 0 }}
                        />
                      ) : (
                        <Award size={12} className="dim" style={{ flexShrink: 0 }} />
                      )}
                      <span
                        style={{
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {idea.name}
                      </span>
                    </span>
                    <span className="dim mono">{idea.modifier_count}</span>
                  </button>
                ))
              ))}

            {/* ── Decisions ──────────────────────────────────────── */}
            <div className="section-header">
              <button
                type="button"
                className="explorer-section-btn"
                onClick={() => toggleSection("decisions")}
              >
                {openSections.decisions ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                <span>
                  Decisions ({isDomainLoading("decisions") ? "…" : filteredDecisions.length})
                </span>
              </button>
              <button
                type="button"
                className="btn ghost-btn icon-only"
                title={creating === "decision" ? "Cancel" : "New decision"}
                onClick={() => startCreate("decision")}
              >
                {creating === "decision" ? <X size={12} /> : <Plus size={12} />}
              </button>
            </div>

            {creating === "decision" && (
              <form
                className="inline-create-card"
                onSubmit={(e) => void handleSubmitCreate(e)}
                onKeyDown={onFormKeyDown}
              >
                <input
                  className="input mono"
                  placeholder="decision_id"
                  value={fId}
                  onChange={(e) => setFId(e.target.value)}
                  autoFocus
                />
                <input
                  className="input"
                  placeholder="Display name"
                  value={fName}
                  onChange={(e) => setFName(e.target.value)}
                />
                <input
                  className="input mono"
                  placeholder="category_id"
                  value={fCategory}
                  onChange={(e) => setFCategory(e.target.value)}
                />
                <div style={{ display: "flex", gap: 5 }}>
                  <button type="button" className="btn" onClick={cancelCreate}>
                    Cancel
                  </button>
                  <button className="btn primary" type="submit" style={{ flex: 1 }}>
                    Create
                  </button>
                </div>
              </form>
            )}

            {openSections.decisions &&
              (filteredDecisions.length === 0 ? (
                <button
                  className="list-row dim"
                  style={{ fontSize: 11.5 }}
                  onClick={() => setActiveDomain("decisions")}
                >
                  <span>
                    {isDomainLoading("decisions") ? "Loading decisions..." : "No decisions yet."}
                  </span>
                </button>
              ) : (
                filteredDecisions.slice(0, 40).map((d) => (
                  <button
                    key={d.id}
                    className={`list-row ${
                      activeDomain === "decisions" && activeDecision?.id === d.id ? "active" : ""
                    }`}
                    onClick={() => void openDecision(d.id)}
                  >
                    <span style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
                      <Gavel size={12} className="dim" style={{ flexShrink: 0 }} />
                      <span
                        style={{
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {d.name}
                      </span>
                    </span>
                    {d.cost != null && <span className="dim mono">{d.cost}pp</span>}
                  </button>
                ))
              ))}

            {/* ── Characters ─────────────────────────────────────── */}
            <div className="section-header">
              <button
                type="button"
                className="explorer-section-btn"
                onClick={() => toggleSection("characters")}
              >
                {openSections.characters ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                <span>
                  Characters ({isDomainLoading("characters") ? "…" : filteredCharacters.length})
                </span>
              </button>
              <button
                type="button"
                className="btn ghost-btn icon-only"
                title={creating === "character" ? "Cancel" : "New character"}
                onClick={() => startCreate("character")}
              >
                {creating === "character" ? <X size={12} /> : <Plus size={12} />}
              </button>
            </div>

            {creating === "character" && (
              <form
                className="inline-create-card"
                onSubmit={(e) => void handleSubmitCreate(e)}
                onKeyDown={onFormKeyDown}
              >
                <input
                  className="input"
                  placeholder="Full name"
                  value={fName}
                  onChange={(e) => setFName(e.target.value)}
                  autoFocus
                />
                <div style={{ display: "flex", gap: 5 }}>
                  <input
                    className="input mono"
                    style={{ width: 58 }}
                    placeholder="TAG"
                    maxLength={3}
                    value={fTag}
                    onChange={(e) => setFTag(e.target.value.toUpperCase())}
                  />
                  <select
                    className="select"
                    value={fRole}
                    onChange={(e) => setFRole(e.target.value)}
                  >
                    <option value="country_leader">Leader</option>
                    <option value="general">General</option>
                    <option value="advisor">Advisor</option>
                  </select>
                </div>
                <div style={{ display: "flex", gap: 5 }}>
                  <button type="button" className="btn" onClick={cancelCreate}>
                    Cancel
                  </button>
                  <button className="btn primary" type="submit" style={{ flex: 1 }}>
                    Create
                  </button>
                </div>
              </form>
            )}

            {openSections.characters &&
              (filteredCharacters.length === 0 ? (
                <button
                  className="list-row dim"
                  style={{ fontSize: 11.5 }}
                  onClick={() => setActiveDomain("characters")}
                >
                  <span>
                    {isDomainLoading("characters") ? "Loading characters..." : "No characters yet."}
                  </span>
                </button>
              ) : (
                filteredCharacters.slice(0, 40).map((ch) => (
                  <button
                    key={ch.id}
                    className={`list-row ${
                      activeDomain === "characters" && activeCharacter?.id === ch.id ? "active" : ""
                    }`}
                    onClick={() => void openCharacter(ch.id)}
                  >
                    <span style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
                      <User size={12} className="dim" style={{ flexShrink: 0 }} />
                      <span
                        style={{
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {ch.name}
                      </span>
                    </span>
                    <span className="dim mono">{ch.country_tag}</span>
                  </button>
                ))
              ))}

            <div
              style={{
                height: 1,
                background: "var(--border-subtle)",
                margin: "12px 0 4px",
              }}
            />
          </>
        )}

        {/* ── Mods List ──────────────────────────────────────────── */}
        <div className="section-header">
          <span style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <Flag size={10} className="dim" />
            <span>Mods ({localMods.length})</span>
          </span>
          <button
            className="btn ghost-btn icon-only"
            title="New Mod"
            onClick={() => setNewModOpen(true)}
          >
            <FolderPlus size={12} />
          </button>
        </div>

        {localMods.map((mod) => (
          <div key={mod.path} className="mod-row-wrap">
            <button
              className={`list-row ${activeModPath === mod.path ? "active" : ""}`}
              style={{ flex: 1, minWidth: 0 }}
              onClick={() => void openMod(mod.path)}
            >
              <span style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
                <FolderOpen size={12} className="dim" style={{ flexShrink: 0 }} />
                <span
                  style={{
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {mod.name}
                </span>
              </span>
            </button>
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
        ))}

        {workshopMods.length > 0 && (
          <>
            <div className="section-header">
              <span>Workshop ({workshopMods.length})</span>
              <button
                className="btn ghost-btn"
                style={{ padding: "1px 5px", fontSize: 10.5 }}
                onClick={() => setShowWorkshop((v) => !v)}
              >
                {showWorkshop ? "Hide" : "Show"}
              </button>
            </div>
            {showWorkshop &&
              workshopMods.map((mod) => (
                <button
                  key={mod.path}
                  className={`list-row ${activeModPath === mod.path ? "active" : ""}`}
                  onClick={() => void openMod(mod.path)}
                >
                  <span
                    style={{
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {mod.name}
                  </span>
                </button>
              ))}
          </>
        )}
      </div>
    </div>
  );
};
