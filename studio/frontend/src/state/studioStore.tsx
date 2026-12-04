import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { checkSmokeMode, reportSmokeComplete, rpc } from "../api/tauriBridge";
import {
  AgentProposal,
  CharacterDetail,
  CountryDetail,
  DecisionDetail,
  DiscoveredMod,
  EffectPill,
  EffectTemplate,
  EventDetail,
  FocusTreeData,
  FocusTreeSummary,
  IdeaDetail,
  ModOverview,
  PingResult,
  StateDetail,
  StudioSettings,
  TreeMutationResult,
  ValidationIssue,
  WorkspaceDomain,
  WorkspaceMeta,
  WorldMapData,
} from "../api/types";

export type CanvasTool = "select" | "link_prereq" | "link_mx";

export interface CompanionMessage {
  role: "user" | "assistant";
  content: string;
  provider?: string;
}

interface StudioContextValue {
  ping: PingResult | null;
  settings: StudioSettings | null;
  mods: DiscoveredMod[];
  defaultModsDir: string;
  supportedVersion: string;
  activeModPath: string | null;
  activeModName: string | null;
  activeDomain: WorkspaceDomain;
  overview: ModOverview | null;
  overviewLoading: boolean;
  overviewPendingDomains: string[];
  trees: FocusTreeSummary[];
  activeTree: FocusTreeData | null;
  selectedFocusId: string | null;
  activeCountry: CountryDetail | null;
  activeEvent: EventDetail | null;
  selectedEventOptionIndex: number;
  activeIdea: IdeaDetail | null;
  activeDecision: DecisionDetail | null;
  activeCharacter: CharacterDetail | null;
  activeState: StateDetail | null;
  worldMap: WorldMapData | null;
  worldMapLoading: boolean;
  mapFocusRequest: { stateId: number; seq: number } | null;
  effectCatalog: EffectTemplate[];
  issues: ValidationIssue[];
  sdkIssues: ValidationIssue[];
  gameLogIssues: ValidationIssue[];
  meta: WorkspaceMeta;
  proposal: AgentProposal | null;
  tool: CanvasTool;
  busyText: string | null;
  toast: { kind: "ok" | "err" | "info"; text: string } | null;
  paletteOpen: boolean;
  settingsOpen: boolean;
  newModOpen: boolean;
  modPendingDelete: DiscoveredMod | null;
  companionOpen: boolean;
  companionTab: "brainstorm" | "build";
  builderDraft: string;
  companionMessages: CompanionMessage[];
  companionBusy: boolean;
  builderBusy: boolean;
  centerRequest: { focusId: string; seq: number } | null;

  setActiveDomain: (domain: WorkspaceDomain) => void;
  setTool: (tool: CanvasTool) => void;
  setPaletteOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  setNewModOpen: (open: boolean) => void;
  setModPendingDelete: (mod: DiscoveredMod | null) => void;
  setCompanionOpen: (open: boolean) => void;
  setCompanionTab: (tab: "brainstorm" | "build") => void;
  setBuilderDraft: (text: string) => void;
  sendToBuilder: (text: string) => void;
  sendCompanionMessage: (content: string) => Promise<void>;
  clearCompanionChat: () => void;
  selectFocus: (focusId: string | null, center?: boolean) => void;
  setSelectedEventOptionIndex: (index: number) => void;
  openMod: (modPath: string) => Promise<void>;
  createMod: (opts: {
    name: string;
    folderName: string;
    parentDir: string;
    supportedVersion: string;
    tags: string[];
    starterCountryTag: string;
  }) => Promise<void>;
  deleteMod: (modPath: string) => Promise<void>;
  openTree: (treeId: string) => Promise<void>;
  createTree: (treeId: string, countryTag: string) => Promise<void>;
  createFocus: (opts: {
    focusId: string;
    title: string;
    x: number;
    y: number;
    parentFocusId?: string | null;
  }) => Promise<void>;
  moveFocus: (focusId: string, x: number, y: number) => Promise<void>;
  updateFocusFields: (
    focusId: string,
    updates: Record<string, unknown>,
  ) => Promise<void>;
  updateFocusLoc: (
    focusId: string,
    title: string,
    description: string,
  ) => Promise<void>;
  updateFocusPills: (focusId: string, pills: EffectPill[]) => Promise<void>;
  deleteFocus: (focusId: string) => Promise<void>;
  togglePrerequisite: (
    sourceId: string,
    targetId: string,
    orMode?: boolean,
  ) => Promise<void>;
  toggleMutuallyExclusive: (aId: string, bId: string) => Promise<void>;
  openCountry: (tag: string, switchDomain?: boolean) => Promise<void>;
  createCountry: (opts: {
    tag: string;
    name: string;
    ruling_party?: string;
    color?: [number, number, number];
    capital?: number;
    leader_name?: string;
  }) => Promise<void>;
  updateCountry: (tag: string, updates: Record<string, unknown>) => Promise<void>;
  openEvent: (eventId: string, switchDomain?: boolean) => Promise<void>;
  createEvent: (opts: {
    event_id: string;
    title: string;
    description?: string;
    event_type?: string;
  }) => Promise<void>;
  updateEvent: (eventId: string, updates: Record<string, unknown>) => Promise<void>;
  addEventOption: (eventId: string, nameText: string) => Promise<void>;
  updateEventOption: (
    eventId: string,
    optionIndex: number,
    updates: Record<string, unknown>,
  ) => Promise<void>;
  openIdea: (ideaId: string, switchDomain?: boolean) => Promise<void>;
  createIdea: (opts: {
    idea_id: string;
    name: string;
    description?: string;
    icon?: string;
  }) => Promise<void>;
  updateIdea: (ideaId: string, updates: Record<string, unknown>) => Promise<void>;
  deleteIdea: (ideaId: string) => Promise<void>;
  openDecision: (decisionId: string, switchDomain?: boolean) => Promise<void>;
  createDecision: (opts: {
    category_id: string;
    decision_id: string;
    name: string;
    cost?: number;
  }) => Promise<void>;
  updateDecision: (
    decisionId: string,
    updates: Record<string, unknown>,
  ) => Promise<void>;
  openCharacter: (characterId: string, switchDomain?: boolean) => Promise<void>;
  createCharacter: (opts: {
    country_tag: string;
    character_id: string;
    name: string;
    role_type?: string;
  }) => Promise<void>;
  updateCharacter: (
    characterId: string,
    updates: Record<string, unknown>,
  ) => Promise<void>;
  loadWorldMap: (force?: boolean) => Promise<void>;
  openState: (stateId: number, focusCamera?: boolean) => Promise<void>;
  updateState: (stateId: number, updates: Record<string, unknown>) => Promise<void>;
  paintStateOwner: (
    stateId: number,
    tag: string,
    addCore?: boolean,
  ) => Promise<void>;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
  saveMod: () => Promise<void>;
  discardChanges: () => Promise<void>;
  runFullValidation: () => Promise<void>;
  launchGame: () => Promise<void>;
  loadGameErrorLog: () => Promise<void>;
  proposeAgentEdit: (prompt: string) => Promise<void>;
  acceptProposal: () => Promise<void>;
  rejectProposal: () => Promise<void>;
  saveSettings: (updates: Record<string, unknown>) => Promise<void>;
}

const EMPTY_META: WorkspaceMeta = {
  journal: {
    can_undo: false,
    can_redo: false,
    undo_label: null,
    redo_label: null,
    undo_count: 0,
    redo_count: 0,
    is_dirty: false,
    history: [],
  },
  semantic_summary: "No semantic changes detected",
  has_unsaved_changes: false,
};

const StudioContext = createContext<StudioContextValue | null>(null);

export function useStudio(): StudioContextValue {
  const ctx = useContext(StudioContext);
  if (!ctx) throw new Error("useStudio must be used inside StudioProvider");
  return ctx;
}

export const StudioProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [ping, setPing] = useState<PingResult | null>(null);
  const [settings, setSettings] = useState<StudioSettings | null>(null);
  const [mods, setMods] = useState<DiscoveredMod[]>([]);
  const [defaultModsDir, setDefaultModsDir] = useState("");
  const [supportedVersion, setSupportedVersion] = useState("1.15.*");
  const [activeModPath, setActiveModPath] = useState<string | null>(null);
  const [activeModName, setActiveModName] = useState<string | null>(null);
  const [activeDomain, setActiveDomainState] = useState<WorkspaceDomain>("focus_trees");
  const [overview, setOverview] = useState<ModOverview | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [overviewPendingDomains, setOverviewPendingDomains] = useState<string[]>([]);
  const [trees, setTrees] = useState<FocusTreeSummary[]>([]);
  const [activeTree, setActiveTree] = useState<FocusTreeData | null>(null);
  const [selectedFocusId, setSelectedFocusId] = useState<string | null>(null);
  const [activeCountry, setActiveCountry] = useState<CountryDetail | null>(null);
  const [activeEvent, setActiveEvent] = useState<EventDetail | null>(null);
  const [selectedEventOptionIndex, setSelectedEventOptionIndex] = useState<number>(0);
  const [activeIdea, setActiveIdea] = useState<IdeaDetail | null>(null);
  const [activeDecision, setActiveDecision] = useState<DecisionDetail | null>(null);
  const [activeCharacter, setActiveCharacter] = useState<CharacterDetail | null>(null);
  const [activeState, setActiveState] = useState<StateDetail | null>(null);
  const [worldMap, setWorldMap] = useState<WorldMapData | null>(null);
  const [worldMapLoading, setWorldMapLoading] = useState(false);
  const [mapFocusRequest, setMapFocusRequest] = useState<{
    stateId: number;
    seq: number;
  } | null>(null);
  const [effectCatalog, setEffectCatalog] = useState<EffectTemplate[]>([]);
  const [issues, setIssues] = useState<ValidationIssue[]>([]);
  const [sdkIssues, setSdkIssues] = useState<ValidationIssue[]>([]);
  const [gameLogIssues, setGameLogIssues] = useState<ValidationIssue[]>([]);
  const [meta, setMeta] = useState<WorkspaceMeta>(EMPTY_META);
  const [proposal, setProposal] = useState<AgentProposal | null>(null);
  const [tool, setTool] = useState<CanvasTool>("select");
  const [busyText, setBusyText] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    kind: "ok" | "err" | "info";
    text: string;
  } | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [newModOpen, setNewModOpen] = useState(false);
  const [modPendingDelete, setModPendingDelete] = useState<DiscoveredMod | null>(null);
  const [companionOpen, setCompanionOpen] = useState(false);
  const [companionTab, setCompanionTab] = useState<"brainstorm" | "build">("brainstorm");
  const [builderDraft, setBuilderDraft] = useState("");
  const [companionMessages, setCompanionMessages] = useState<CompanionMessage[]>([]);
  const [companionBusy, setCompanionBusy] = useState(false);
  const [builderBusy, setBuilderBusy] = useState(false);
  const [centerRequest, setCenterRequest] = useState<{
    focusId: string;
    seq: number;
  } | null>(null);

  const toastTimer = useRef<number | null>(null);
  const smokeRan = useRef(false);
  const openGenRef = useRef(0);

  const notify = useCallback((kind: "ok" | "err" | "info", text: string) => {
    setToast({ kind, text });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 4500);
  }, []);

  const applyTreeResult = useCallback((res: TreeMutationResult) => {
    setActiveTree(res.tree);
    setIssues(res.issues);
    setMeta(res.meta);
    if (res.selected_focus_id !== undefined) {
      setSelectedFocusId(res.selected_focus_id);
    }
  }, []);

  const selectFocus = useCallback((focusId: string | null, center = false) => {
    setSelectedFocusId(focusId);
    if (focusId && center) {
      setCenterRequest({ focusId, seq: Date.now() });
    }
  }, []);

  const loadWorldMap = useCallback(
    async (force = false) => {
      if (!activeModPath) return;
      if (worldMap && !force) return;
      setWorldMapLoading(true);
      setBusyText("Building WebGL2 World Map...");
      try {
        const data = await rpc<WorldMapData>("get_world_map");
        setWorldMap(data);
      } catch (err) {
        notify("err", err instanceof Error ? err.message : String(err));
      } finally {
        setWorldMapLoading(false);
        setBusyText(null);
      }
    },
    [activeModPath, notify, worldMap],
  );

  const setActiveDomain = useCallback(
    (domain: WorkspaceDomain) => {
      setActiveDomainState(domain);
      if (domain === "world_map" && activeModPath && !worldMap && !worldMapLoading) {
        void loadWorldMap(false);
      }
    },
    [activeModPath, loadWorldMap, worldMap, worldMapLoading],
  );

  const openTree = useCallback(
    async (treeId: string) => {
      setBusyText(`Loading ${treeId}...`);
      setProposal(null);
      setActiveDomainState("focus_trees");
      try {
        const res = await rpc<TreeMutationResult>("get_focus_tree", {
          tree_id: treeId,
        });
        setActiveTree(res.tree);
        setIssues(res.issues);
        setMeta(res.meta);
        setSelectedFocusId(res.tree.focuses[0]?.id ?? null);
      } catch (err) {
        notify("err", err instanceof Error ? err.message : String(err));
      } finally {
        setBusyText(null);
      }
    },
    [notify],
  );

  const hydrateOverview = useCallback(
    async (gen: number, switchToCountriesIfNoTrees: boolean) => {
      const chunks: string[][] = [
        ["events", "ideas"],
        ["countries"],
        ["states"],
        ["decisions"],
        ["characters"],
      ];
      let remaining = chunks.flat();
      setOverviewLoading(true);
      setOverviewPendingDomains(remaining);
      try {
        for (const chunk of chunks) {
          if (openGenRef.current !== gen) return;
          const res = await rpc<{
            overview: Partial<ModOverview>;
            meta: WorkspaceMeta;
          }>("get_mod_overview", { domains: chunk });
          if (openGenRef.current !== gen) return;
          setOverview((prev) => (prev ? { ...prev, ...res.overview } : prev));
          setMeta(res.meta);
          remaining = remaining.filter((d) => !chunk.includes(d));
          setOverviewPendingDomains(remaining);
          if (
            switchToCountriesIfNoTrees &&
            chunk.includes("countries") &&
            (res.overview.countries?.length ?? 0) > 0
          ) {
            setActiveDomainState("countries");
          }
          // Yield a frame between chunks so UI repaints and user actions stay responsive.
          await new Promise<void>((resolve) => window.setTimeout(resolve, 16));
        }
      } catch (err) {
        if (openGenRef.current === gen) {
          notify("err", err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (openGenRef.current === gen) {
          setOverviewLoading(false);
          setOverviewPendingDomains([]);
        }
      }
    },
    [notify],
  );

  const openMod = useCallback(
    async (modPath: string) => {
      const gen = ++openGenRef.current;
      setBusyText("Opening mod via hoi4-agent-sdk...");
      setProposal(null);
      setSdkIssues([]);
      setGameLogIssues([]);
      setActiveCountry(null);
      setActiveEvent(null);
      setActiveIdea(null);
      setActiveDecision(null);
      setActiveCharacter(null);
      setActiveState(null);
      setWorldMap(null);
      setOverviewLoading(false);
      setOverviewPendingDomains([]);
      try {
        const res = await rpc<{
          mod_name: string;
          mod_path: string;
          trees: FocusTreeSummary[];
          overview: ModOverview;
          overview_loaded?: boolean;
          meta: WorkspaceMeta;
        }>("open_mod", { mod_path: modPath, include_overview: false });
        if (openGenRef.current !== gen) return;
        setActiveModPath(res.mod_path);
        setActiveModName(res.mod_name);
        setTrees(res.trees);
        setOverview(res.overview);
        setMeta(res.meta);
        if (res.trees.length > 0) {
          await openTree(res.trees[0].id);
          if (openGenRef.current !== gen) return;
        } else {
          setActiveTree(null);
          setSelectedFocusId(null);
          setIssues([]);
        }
        notify(
          "info",
          res.trees.length > 0
            ? `Opened ${res.mod_name} (${res.trees.length} focus ${res.trees.length === 1 ? "tree" : "trees"})`
            : `Opened ${res.mod_name}`,
        );
        if (res.overview_loaded === false) {
          void hydrateOverview(gen, res.trees.length === 0);
        }
      } catch (err) {
        if (openGenRef.current === gen) {
          notify("err", err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (openGenRef.current === gen) {
          setBusyText(null);
        }
      }
    },
    [hydrateOverview, notify, openTree],
  );

  const createMod = useCallback(
    async (opts: {
      name: string;
      folderName: string;
      parentDir: string;
      supportedVersion: string;
      tags: string[];
      starterCountryTag: string;
    }) => {
      setBusyText(`Creating mod ${opts.name}...`);
      openGenRef.current += 1;
      setOverviewLoading(false);
      setOverviewPendingDomains([]);
      setProposal(null);
      setSdkIssues([]);
      setGameLogIssues([]);
      setActiveCountry(null);
      setActiveEvent(null);
      setActiveIdea(null);
      setActiveDecision(null);
      setActiveCharacter(null);
      setActiveState(null);
      setWorldMap(null);
      try {
        const res = await rpc<{
          mod_name: string;
          mod_path: string;
          trees: FocusTreeSummary[];
          overview: ModOverview;
          meta: WorkspaceMeta;
        }>("create_mod", {
          name: opts.name,
          folder_name: opts.folderName,
          parent_dir: opts.parentDir || undefined,
          supported_version: opts.supportedVersion || undefined,
          tags: opts.tags,
          starter_country_tag: opts.starterCountryTag || undefined,
        });
        const disc = await rpc<{
          mods: DiscoveredMod[];
          default_mods_dir?: string;
          supported_version?: string;
        }>("discover_mods");
        setMods(disc.mods);
        setActiveModPath(res.mod_path);
        setActiveModName(res.mod_name);
        setTrees(res.trees);
        setOverview(res.overview);
        setMeta(res.meta);
        if (res.trees.length > 0) {
          await openTree(res.trees[0].id);
        } else {
          setActiveTree(null);
          setSelectedFocusId(null);
          setIssues([]);
        }
        setNewModOpen(false);
        notify("ok", `Created mod "${res.mod_name}"`);
      } catch (err) {
        notify("err", err instanceof Error ? err.message : String(err));
        throw err;
      } finally {
        setBusyText(null);
      }
    },
    [notify, openTree],
  );

  const deleteMod = useCallback(
    async (modPath: string) => {
      setBusyText("Deleting mod...");
      try {
        const res = await rpc<{
          deleted_name: string;
          deleted_path: string;
          removed_descriptors: string[];
          closed_active: boolean;
          mods: DiscoveredMod[];
          meta: WorkspaceMeta;
        }>("delete_mod", { mod_path: modPath });
        setMods(res.mods);
        setMeta(res.meta);
        if (res.closed_active || activeModPath === modPath) {
          openGenRef.current += 1;
          setOverviewLoading(false);
          setOverviewPendingDomains([]);
          setActiveModPath(null);
          setActiveModName(null);
          setOverview(null);
          setTrees([]);
          setActiveTree(null);
          setSelectedFocusId(null);
          setActiveCountry(null);
          setActiveEvent(null);
          setActiveIdea(null);
          setActiveDecision(null);
          setActiveCharacter(null);
          setActiveState(null);
          setWorldMap(null);
          setIssues([]);
          setSdkIssues([]);
          setGameLogIssues([]);
          setProposal(null);
          setActiveDomainState("focus_trees");
        }
        notify("info", `Deleted mod "${res.deleted_name}"`);
      } catch (err) {
        notify("err", err instanceof Error ? err.message : String(err));
        throw err;
      } finally {
        setBusyText(null);
      }
    },
    [activeModPath, notify],
  );

  const createTree = useCallback(
    async (treeId: string, countryTag: string) => {
      setBusyText(`Creating tree ${treeId}...`);
      try {
        const res = await rpc<{
          trees: FocusTreeSummary[];
          tree_id: string;
          meta: WorkspaceMeta;
        }>("create_focus_tree", { tree_id: treeId, country_tag: countryTag });
        setTrees(res.trees);
        setMeta(res.meta);
        await openTree(res.tree_id);
        notify("ok", `Created focus tree ${res.tree_id}`);
      } catch (err) {
        notify("err", err instanceof Error ? err.message : String(err));
      } finally {
        setBusyText(null);
      }
    },
    [notify, openTree],
  );

  const createFocus = useCallback(
    async (opts: {
      focusId: string;
      title: string;
      x: number;
      y: number;
      parentFocusId?: string | null;
    }) => {
      if (!activeTree) return;
      try {
        const res = await rpc<TreeMutationResult>("create_focus", {
          tree_id: activeTree.id,
          focus_id: opts.focusId,
          title: opts.title,
          x: opts.x,
          y: opts.y,
          parent_focus_id: opts.parentFocusId ?? null,
        });
        applyTreeResult(res);
      } catch (err) {
        notify("err", err instanceof Error ? err.message : String(err));
      }
    },
    [activeTree, applyTreeResult, notify],
  );

  const moveFocus = useCallback(
    async (focusId: string, x: number, y: number) => {
      if (!activeTree) return;
      try {
        const res = await rpc<TreeMutationResult>("move_focus", {
          tree_id: activeTree.id,
          focus_id: focusId,
          x,
          y,
        });
        applyTreeResult(res);
      } catch (err) {
        notify("err", err instanceof Error ? err.message : String(err));
      }
    },
    [activeTree, applyTreeResult, notify],
  );

  const updateFocusFields = useCallback(
    async (focusId: string, updates: Record<string, unknown>) => {
      if (!activeTree) return;
      try {
        const res = await rpc<TreeMutationResult>("update_focus", {
          tree_id: activeTree.id,
          focus_id: focusId,
          ...updates,
        });
        applyTreeResult(res);
      } catch (err) {
        notify("err", err instanceof Error ? err.message : String(err));
      }
    },
    [activeTree, applyTreeResult, notify],
  );

  const updateFocusLoc = useCallback(
    async (focusId: string, title: string, description: string) => {
      if (!activeTree) return;
      try {
        const res = await rpc<TreeMutationResult>("update_focus_loc", {
          tree_id: activeTree.id,
          focus_id: focusId,
          title,
          description,
        });
        applyTreeResult(res);
      } catch (err) {
        notify("err", err instanceof Error ? err.message : String(err));
      }
    },
    [activeTree, applyTreeResult, notify],
  );

  const updateFocusPills = useCallback(
    async (focusId: string, pills: EffectPill[]) => {
      await updateFocusFields(focusId, { reward_pills: pills });
    },
    [updateFocusFields],
  );

  const deleteFocus = useCallback(
    async (focusId: string) => {
      if (!activeTree) return;
      try {
        const res = await rpc<TreeMutationResult>("delete_focus", {
          tree_id: activeTree.id,
          focus_id: focusId,
        });
        applyTreeResult(res);
        notify("info", `Deleted ${focusId} (Ctrl+Z to undo)`);
      } catch (err) {
        notify("err", err instanceof Error ? err.message : String(err));
      }
    },
    [activeTree, applyTreeResult, notify],
  );

  const togglePrerequisite = useCallback(
    async (sourceId: string, targetId: string, orMode = false) => {
      if (!activeTree) return;
      try {
        const res = await rpc<TreeMutationResult>("toggle_prerequisite", {
          tree_id: activeTree.id,
          source_id: sourceId,
          target_id: targetId,
          or_mode: orMode,
        });
        applyTreeResult(res);
      } catch (err) {
        notify("err", err instanceof Error ? err.message : String(err));
      }
    },
    [activeTree, applyTreeResult, notify],
  );

  const toggleMutuallyExclusive = useCallback(
    async (aId: string, bId: string) => {
      if (!activeTree) return;
      try {
        const res = await rpc<TreeMutationResult>("toggle_mutually_exclusive", {
          tree_id: activeTree.id,
          focus_a_id: aId,
          focus_b_id: bId,
        });
        applyTreeResult(res);
      } catch (err) {
        notify("err", err instanceof Error ? err.message : String(err));
      }
    },
    [activeTree, applyTreeResult, notify],
  );

  // ── Multi-Domain Actions (Countries, Events, Spirits, Decisions, Characters, States) ──

  const openCountry = useCallback(
    async (tag: string, switchDomain = true) => {
      if (switchDomain) setActiveDomainState("countries");
      try {
        const detail = await rpc<CountryDetail>("get_country", { tag });
        setActiveCountry(detail);
      } catch (err) {
        notify("err", err instanceof Error ? err.message : String(err));
      }
    },
    [notify],
  );

  const createCountry = useCallback(
    async (opts: {
      tag: string;
      name: string;
      ruling_party?: string;
      color?: [number, number, number];
      capital?: number;
      leader_name?: string;
    }) => {
      setBusyText(`Creating country ${opts.tag.toUpperCase()}...`);
      try {
        const res = await rpc<{
          country: CountryDetail;
          overview: ModOverview;
          meta: WorkspaceMeta;
        }>("create_country", opts);
        setActiveCountry(res.country);
        setOverview(res.overview);
        setMeta(res.meta);
        setActiveDomainState("countries");
        setWorldMap((prev) =>
          prev
            ? {
                ...prev,
                country_colors: {
                  ...prev.country_colors,
                  [res.country.tag]: res.country.color,
                },
                country_names: {
                  ...prev.country_names,
                  [res.country.tag]: res.country.name,
                },
              }
            : prev,
        );
        notify("ok", `Created country ${res.country.tag} (${res.country.name})`);
      } catch (err) {
        notify("err", err instanceof Error ? err.message : String(err));
        throw err;
      } finally {
        setBusyText(null);
      }
    },
    [notify],
  );

  const updateCountry = useCallback(
    async (tag: string, updates: Record<string, unknown>) => {
      try {
        const res = await rpc<{
          country: CountryDetail;
          overview: ModOverview;
          meta: WorkspaceMeta;
        }>("update_country", { tag, ...updates });
        setActiveCountry(res.country);
        setOverview(res.overview);
        setMeta(res.meta);
        setWorldMap((prev) =>
          prev
            ? {
                ...prev,
                country_colors: {
                  ...prev.country_colors,
                  [res.country.tag]: res.country.color,
                },
                country_names: {
                  ...prev.country_names,
                  [res.country.tag]: res.country.name,
                },
              }
            : prev,
        );
      } catch (err) {
        notify("err", err instanceof Error ? err.message : String(err));
      }
    },
    [notify],
  );

  const openEvent = useCallback(
    async (eventId: string, switchDomain = true) => {
      if (switchDomain) setActiveDomainState("events");
      try {
        const detail = await rpc<EventDetail>("get_event", { event_id: eventId });
        setActiveEvent(detail);
        setSelectedEventOptionIndex(0);
      } catch (err) {
        notify("err", err instanceof Error ? err.message : String(err));
      }
    },
    [notify],
  );

  const createEvent = useCallback(
    async (opts: {
      event_id: string;
      title: string;
      description?: string;
      event_type?: string;
    }) => {
      setBusyText(`Creating event ${opts.event_id}...`);
      try {
        const res = await rpc<{
          event: EventDetail;
          overview: ModOverview;
          meta: WorkspaceMeta;
        }>("create_event", opts);
        setActiveEvent(res.event);
        setSelectedEventOptionIndex(0);
        setOverview(res.overview);
        setMeta(res.meta);
        setActiveDomainState("events");
        notify("ok", `Created event ${res.event.id}`);
      } catch (err) {
        notify("err", err instanceof Error ? err.message : String(err));
        throw err;
      } finally {
        setBusyText(null);
      }
    },
    [notify],
  );

  const updateEvent = useCallback(
    async (eventId: string, updates: Record<string, unknown>) => {
      try {
        const res = await rpc<{
          event: EventDetail;
          overview: ModOverview;
          meta: WorkspaceMeta;
        }>("update_event", { event_id: eventId, ...updates });
        setActiveEvent(res.event);
        setOverview(res.overview);
        setMeta(res.meta);
      } catch (err) {
        notify("err", err instanceof Error ? err.message : String(err));
      }
    },
    [notify],
  );

  const addEventOption = useCallback(
    async (eventId: string, nameText: string) => {
      try {
        const res = await rpc<{
          event: EventDetail;
          overview: ModOverview;
          meta: WorkspaceMeta;
        }>("add_event_option", { event_id: eventId, name_text: nameText });
        setActiveEvent(res.event);
        setSelectedEventOptionIndex(Math.max(0, res.event.options.length - 1));
        setOverview(res.overview);
        setMeta(res.meta);
      } catch (err) {
        notify("err", err instanceof Error ? err.message : String(err));
      }
    },
    [notify],
  );

  const updateEventOption = useCallback(
    async (
      eventId: string,
      optionIndex: number,
      updates: Record<string, unknown>,
    ) => {
      try {
        const res = await rpc<{
          event: EventDetail;
          overview: ModOverview;
          meta: WorkspaceMeta;
        }>("update_event_option", {
          event_id: eventId,
          option_index: optionIndex,
          ...updates,
        });
        setActiveEvent(res.event);
        setOverview(res.overview);
        setMeta(res.meta);
      } catch (err) {
        notify("err", err instanceof Error ? err.message : String(err));
      }
    },
    [notify],
  );

  const openIdea = useCallback(
    async (ideaId: string, switchDomain = true) => {
      if (switchDomain) setActiveDomainState("ideas");
      try {
        const detail = await rpc<IdeaDetail>("get_idea", { idea_id: ideaId });
        setActiveIdea(detail);
      } catch (err) {
        notify("err", err instanceof Error ? err.message : String(err));
      }
    },
    [notify],
  );

  const createIdea = useCallback(
    async (opts: {
      idea_id: string;
      name: string;
      description?: string;
      icon?: string;
    }) => {
      setBusyText(`Creating spirit ${opts.idea_id}...`);
      try {
        const res = await rpc<{
          idea: IdeaDetail;
          overview: ModOverview;
          meta: WorkspaceMeta;
        }>("create_idea", opts);
        setActiveIdea(res.idea);
        setOverview(res.overview);
        setMeta(res.meta);
        setActiveDomainState("ideas");
        notify("ok", `Created national spirit "${res.idea.name}"`);
      } catch (err) {
        notify("err", err instanceof Error ? err.message : String(err));
        throw err;
      } finally {
        setBusyText(null);
      }
    },
    [notify],
  );

  const updateIdea = useCallback(
    async (ideaId: string, updates: Record<string, unknown>) => {
      try {
        const res = await rpc<{
          idea: IdeaDetail;
          overview: ModOverview;
          meta: WorkspaceMeta;
        }>("update_idea", { idea_id: ideaId, ...updates });
        setActiveIdea(res.idea);
        setOverview(res.overview);
        setMeta(res.meta);
      } catch (err) {
        notify("err", err instanceof Error ? err.message : String(err));
      }
    },
    [notify],
  );

  const deleteIdea = useCallback(
    async (ideaId: string) => {
      try {
        const res = await rpc<{ overview: ModOverview; meta: WorkspaceMeta }>(
          "delete_idea",
          { idea_id: ideaId },
        );
        setActiveIdea((cur) => (cur?.id === ideaId ? null : cur));
        setOverview(res.overview);
        setMeta(res.meta);
        notify("info", `Deleted spirit ${ideaId}`);
      } catch (err) {
        notify("err", err instanceof Error ? err.message : String(err));
      }
    },
    [notify],
  );

  const openDecision = useCallback(
    async (decisionId: string, switchDomain = true) => {
      if (switchDomain) setActiveDomainState("decisions");
      try {
        const detail = await rpc<DecisionDetail>("get_decision", {
          decision_id: decisionId,
        });
        setActiveDecision(detail);
      } catch (err) {
        notify("err", err instanceof Error ? err.message : String(err));
      }
    },
    [notify],
  );

  const createDecision = useCallback(
    async (opts: {
      category_id: string;
      decision_id: string;
      name: string;
      cost?: number;
    }) => {
      setBusyText(`Creating decision ${opts.decision_id}...`);
      try {
        const res = await rpc<{
          decision: DecisionDetail;
          overview: ModOverview;
          meta: WorkspaceMeta;
        }>("create_decision", opts);
        setActiveDecision(res.decision);
        setOverview(res.overview);
        setMeta(res.meta);
        setActiveDomainState("decisions");
        notify("ok", `Created decision "${res.decision.name}"`);
      } catch (err) {
        notify("err", err instanceof Error ? err.message : String(err));
        throw err;
      } finally {
        setBusyText(null);
      }
    },
    [notify],
  );

  const updateDecision = useCallback(
    async (decisionId: string, updates: Record<string, unknown>) => {
      try {
        const res = await rpc<{
          decision: DecisionDetail;
          overview: ModOverview;
          meta: WorkspaceMeta;
        }>("update_decision", { decision_id: decisionId, ...updates });
        setActiveDecision(res.decision);
        setOverview(res.overview);
        setMeta(res.meta);
      } catch (err) {
        notify("err", err instanceof Error ? err.message : String(err));
      }
    },
    [notify],
  );

  const openCharacter = useCallback(
    async (characterId: string, switchDomain = true) => {
      if (switchDomain) setActiveDomainState("characters");
      try {
        const detail = await rpc<CharacterDetail>("get_character", {
          character_id: characterId,
        });
        setActiveCharacter(detail);
      } catch (err) {
        notify("err", err instanceof Error ? err.message : String(err));
      }
    },
    [notify],
  );

  const createCharacter = useCallback(
    async (opts: {
      country_tag: string;
      character_id: string;
      name: string;
      role_type?: string;
    }) => {
      setBusyText(`Creating character ${opts.name}...`);
      try {
        const res = await rpc<{
          character: CharacterDetail;
          overview: ModOverview;
          meta: WorkspaceMeta;
        }>("create_character", opts);
        setActiveCharacter(res.character);
        setOverview(res.overview);
        setMeta(res.meta);
        setActiveDomainState("characters");
        notify("ok", `Created character "${res.character.name}"`);
      } catch (err) {
        notify("err", err instanceof Error ? err.message : String(err));
        throw err;
      } finally {
        setBusyText(null);
      }
    },
    [notify],
  );

  const updateCharacter = useCallback(
    async (characterId: string, updates: Record<string, unknown>) => {
      try {
        const res = await rpc<{
          character: CharacterDetail;
          overview: ModOverview;
          meta: WorkspaceMeta;
        }>("update_character", { character_id: characterId, ...updates });
        setActiveCharacter(res.character);
        setOverview(res.overview);
        setMeta(res.meta);
      } catch (err) {
        notify("err", err instanceof Error ? err.message : String(err));
      }
    },
    [notify],
  );

  const openState = useCallback(
    async (stateId: number, focusCamera = false) => {
      setActiveDomainState("world_map");
      if (!worldMap && !worldMapLoading) {
        void loadWorldMap(false);
      }
      if (focusCamera) {
        setMapFocusRequest({ stateId, seq: Date.now() });
      }
      try {
        const detail = await rpc<StateDetail>("get_state", { state_id: stateId });
        setActiveState(detail);
      } catch (err) {
        notify("err", err instanceof Error ? err.message : String(err));
      }
    },
    [loadWorldMap, notify, worldMap, worldMapLoading],
  );

  const updateState = useCallback(
    async (stateId: number, updates: Record<string, unknown>) => {
      try {
        const res = await rpc<{
          state: StateDetail;
          overview: ModOverview;
          meta: WorkspaceMeta;
        }>("update_state", { state_id: stateId, ...updates });
        setActiveState(res.state);
        setOverview(res.overview);
        setMeta(res.meta);
        setWorldMap((prev) => {
          if (!prev) return prev;
          const existing = prev.states[String(stateId)];
          if (!existing) return prev;
          return {
            ...prev,
            states: {
              ...prev.states,
              [String(stateId)]: {
                ...existing,
                owner: res.state.owner,
                is_mod_overridden: true,
              },
            },
          };
        });
      } catch (err) {
        notify("err", err instanceof Error ? err.message : String(err));
      }
    },
    [notify],
  );

  const paintStateOwner = useCallback(
    async (stateId: number, tag: string, addCore = true) => {
      try {
        const res = await rpc<{
          state: StateDetail;
          overview: ModOverview;
          meta: WorkspaceMeta;
        }>("set_state_owner", { state_id: stateId, tag, add_core: addCore });
        setActiveState(res.state);
        setOverview(res.overview);
        setMeta(res.meta);
        setWorldMap((prev) => {
          if (!prev) return prev;
          const existing = prev.states[String(stateId)];
          if (!existing) return prev;
          return {
            ...prev,
            states: {
              ...prev.states,
              [String(stateId)]: {
                ...existing,
                owner: res.state.owner,
                is_mod_overridden: true,
              },
            },
          };
        });
      } catch (err) {
        notify("err", err instanceof Error ? err.message : String(err));
      }
    },
    [notify],
  );

  const undo = useCallback(async () => {
    try {
      const res = await rpc<{
        undone: string | null;
        trees?: FocusTreeSummary[];
        tree?: FocusTreeData | null;
        issues?: ValidationIssue[];
        overview?: ModOverview;
        meta: WorkspaceMeta;
      }>("undo", { active_tree_id: activeTree?.id ?? null });
      setMeta(res.meta);
      if (res.trees) setTrees(res.trees);
      if (res.tree !== undefined) setActiveTree(res.tree);
      if (res.issues) setIssues(res.issues);
      if (res.overview) setOverview(res.overview);
      if (res.undone) notify("info", `Undid: ${res.undone}`);
    } catch (err) {
      notify("err", err instanceof Error ? err.message : String(err));
    }
  }, [activeTree, notify]);

  const redo = useCallback(async () => {
    try {
      const res = await rpc<{
        redone: string | null;
        trees?: FocusTreeSummary[];
        tree?: FocusTreeData | null;
        issues?: ValidationIssue[];
        overview?: ModOverview;
        meta: WorkspaceMeta;
      }>("redo", { active_tree_id: activeTree?.id ?? null });
      setMeta(res.meta);
      if (res.trees) setTrees(res.trees);
      if (res.tree !== undefined) setActiveTree(res.tree);
      if (res.issues) setIssues(res.issues);
      if (res.overview) setOverview(res.overview);
      if (res.redone) notify("info", `Redid: ${res.redone}`);
    } catch (err) {
      notify("err", err instanceof Error ? err.message : String(err));
    }
  }, [activeTree, notify]);

  const saveMod = useCallback(async () => {
    if (!activeModPath) return;
    setBusyText("Saving mod atomically...");
    try {
      const res = await rpc<{
        changed: boolean;
        written_files: string[];
        message: string;
        meta: WorkspaceMeta;
      }>("save_mod");
      setMeta(res.meta);
      notify(
        "ok",
        res.changed
          ? `Saved ${res.written_files.length} file(s) losslessly`
          : "No pending changes to save",
      );
    } catch (err) {
      notify("err", err instanceof Error ? err.message : String(err));
    } finally {
      setBusyText(null);
    }
  }, [activeModPath, notify]);

  const discardChanges = useCallback(async () => {
    if (!activeModPath) return;
    setBusyText("Discarding unsaved edits...");
    setProposal(null);
    try {
      const res = await rpc<{
        trees: FocusTreeSummary[];
        overview: ModOverview;
        meta: WorkspaceMeta;
      }>("discard_changes");
      setTrees(res.trees);
      setOverview(res.overview);
      setMeta(res.meta);
      setWorldMap(null);
      if (activeTree) {
        await openTree(activeTree.id);
      }
      notify("info", "Discarded all unsaved edits");
    } catch (err) {
      notify("err", err instanceof Error ? err.message : String(err));
    } finally {
      setBusyText(null);
    }
  }, [activeModPath, activeTree, notify, openTree]);

  const runFullValidation = useCallback(async () => {
    if (!activeModPath) return;
    setBusyText("Running full SDK mod validation...");
    try {
      const found = await rpc<ValidationIssue[]>("validate_full_mod", {
        stage: "build",
      });
      setSdkIssues(found);
      notify("info", `Full SDK validation complete: ${found.length} finding(s)`);
    } catch (err) {
      notify("err", err instanceof Error ? err.message : String(err));
    } finally {
      setBusyText(null);
    }
  }, [activeModPath, notify]);

  const launchGame = useCallback(async () => {
    // The backend waits a few seconds to catch a game that quits right after starting.
    setBusyText("Launching HOI4...");
    try {
      const res = await rpc<{ launched: boolean; command?: string; error?: string }>(
        "launch_hoi4",
        { debug: true },
      );
      if (res.launched) {
        notify("ok", `Launched HOI4 (${res.command})`);
      } else {
        notify("err", res.error ?? "Failed to launch HOI4");
      }
    } catch (err) {
      notify("err", err instanceof Error ? err.message : String(err));
    } finally {
      setBusyText(null);
    }
  }, [notify]);

  const loadGameErrorLog = useCallback(async () => {
    if (!activeModPath) return;
    try {
      const res = await rpc<{
        found: boolean;
        log_path: string | null;
        issues: ValidationIssue[];
      }>("read_game_log");
      if (!res.found) {
        notify("info", "No HOI4 error.log found yet — run the game first.");
        return;
      }
      setGameLogIssues(res.issues);
      notify(
        "info",
        `Loaded ${res.issues.length} mod-scoped error(s) from error.log`,
      );
    } catch (err) {
      notify("err", err instanceof Error ? err.message : String(err));
    }
  }, [activeModPath, notify]);

  const proposeAgentEdit = useCallback(
    async (prompt: string) => {
      if (!activeModPath) {
        notify("err", "Open or create a mod first before building with AI.");
        return;
      }
      setBuilderBusy(true);
      setBusyText("Dry-running AI mod changes via SDK transaction...");
      try {
        const prop = await rpc<AgentProposal>("agent_propose", {
          tree_id: activeTree?.id ?? null,
          selected_focus_id: activeDomain === "focus_trees" ? selectedFocusId : null,
          prompt,
        });
        setProposal(prop);
        notify("info", `Proposal ready (${prop.provider_used}): review preview & Accept`);
      } catch (err) {
        notify("err", err instanceof Error ? err.message : String(err));
      } finally {
        setBuilderBusy(false);
        setBusyText(null);
      }
    },
    [activeDomain, activeModPath, activeTree, notify, selectedFocusId],
  );

  const acceptProposal = useCallback(async () => {
    if (!proposal) return;
    setBusyText("Applying validated proposal...");
    try {
      const res = await rpc<{
        tree: FocusTreeData | null;
        trees?: FocusTreeSummary[];
        issues: ValidationIssue[];
        selected_focus_id?: string | null;
        meta: WorkspaceMeta;
        overview?: ModOverview;
        created_trees?: string[];
        created_countries?: string[];
        created_events?: string[];
        created_ideas?: string[];
        created_decisions?: string[];
        created_characters?: string[];
      }>("agent_accept", {
        proposal_id: proposal.proposal_id,
      });
      setProposal(null);
      if (res.trees) setTrees(res.trees);
      if (res.tree) {
        setActiveTree(res.tree);
        setIssues(res.issues);
        if (res.selected_focus_id !== undefined) {
          setSelectedFocusId(res.selected_focus_id);
        }
      }
      setMeta(res.meta);
      if (res.overview) setOverview(res.overview);
      const extras: string[] = [];
      if (res.created_countries?.length) extras.push(`+${res.created_countries.length} country`);
      if (res.created_trees?.length) extras.push(`+${res.created_trees.length} tree`);
      if (res.created_events?.length) extras.push(`+${res.created_events.length} event`);
      if (res.created_ideas?.length) extras.push(`+${res.created_ideas.length} spirit`);
      if (res.created_decisions?.length) extras.push(`+${res.created_decisions.length} decision`);
      if (res.created_characters?.length) extras.push(`+${res.created_characters.length} character`);
      notify(
        "ok",
        extras.length > 0
          ? `Applied AI proposal (${extras.join(", ")}) · Ctrl+Z undoes batch`
          : "Applied AI proposal (single Ctrl+Z undoes whole batch)",
      );
    } catch (err) {
      notify("err", err instanceof Error ? err.message : String(err));
    } finally {
      setBusyText(null);
    }
  }, [notify, proposal]);

  const rejectProposal = useCallback(async () => {
    if (!proposal) return;
    try {
      await rpc("agent_reject", { proposal_id: proposal.proposal_id });
    } finally {
      setProposal(null);
      notify("info", "Rejected AI proposal");
    }
  }, [notify, proposal]);

  const saveSettings = useCallback(
    async (updates: Record<string, unknown>) => {
      const updated = await rpc<StudioSettings>("update_settings", updates);
      setSettings(updated);
      notify("ok", "Saved Studio settings");
    },
    [notify],
  );

  const clearCompanionChat = useCallback(() => {
    setCompanionMessages([]);
  }, []);

  const sendToBuilder = useCallback((text: string) => {
    setBuilderDraft(
      `Implement these ideas into the mod (create all needed focuses, events with full lore & choices, national spirits, decisions, and characters):\n\n${text}`,
    );
    setCompanionTab("build");
    setCompanionOpen(true);
  }, []);

  const sendCompanionMessage = useCallback(
    async (content: string) => {
      const trimmed = content.trim();
      if (!trimmed) return;
      const nextHistory: CompanionMessage[] = [
        ...companionMessages,
        { role: "user", content: trimmed },
      ];
      setCompanionMessages(nextHistory);
      setCompanionBusy(true);
      try {
        const res = await rpc<{
          reply: string;
          provider_used: string;
          context_summary: string;
        }>("agent_chat", {
          messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
          active_domain: activeDomain,
          active_tree_id: activeTree?.id ?? null,
        });
        setCompanionMessages((prev) => [
          ...prev,
          { role: "assistant", content: res.reply, provider: res.provider_used },
        ]);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        notify("err", msg);
        setCompanionMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content: `Error: ${msg}`,
            provider: "error",
          },
        ]);
      } finally {
        setCompanionBusy(false);
      }
    },
    [activeDomain, activeTree?.id, companionMessages, notify],
  );

  // Global keyboard shortcuts (Ctrl+Z, Ctrl+Shift+Z, Ctrl+S, Ctrl+K, Escape)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT");

      if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }
      if (mod && e.shiftKey && e.key.toLowerCase() === "a") {
        e.preventDefault();
        setCompanionOpen((v) => !v);
        return;
      }
      if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void saveMod();
        return;
      }
      if (e.key === "Escape") {
        setPaletteOpen(false);
        setSettingsOpen(false);
        setNewModOpen(false);
        setModPendingDelete(null);
        setCompanionOpen(false);
        setTool("select");
        return;
      }
      if (inInput) return;

      if (mod && e.key.toLowerCase() === "z" && !e.shiftKey) {
        e.preventDefault();
        void undo();
      } else if (
        (mod && e.key.toLowerCase() === "z" && e.shiftKey) ||
        (mod && e.key.toLowerCase() === "y")
      ) {
        e.preventDefault();
        void redo();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [redo, saveMod, undo]);

  // Boot & automated --smoke self-test
  useEffect(() => {
    const boot = async () => {
      const isSmoke = await checkSmokeMode();
      try {
        const [p, s, disc, catalog] = await Promise.all([
          rpc<PingResult>("ping"),
          rpc<StudioSettings>("get_settings"),
          rpc<{
            hoi4_install: string | null;
            default_mods_dir?: string;
            supported_version?: string;
            mods: DiscoveredMod[];
          }>("discover_mods"),
          rpc<EffectTemplate[]>("effect_catalog"),
        ]);
        setPing(p);
        setSettings(s);
        setMods(disc.mods);
        if (disc.default_mods_dir) setDefaultModsDir(disc.default_mods_dir);
        if (disc.supported_version) setSupportedVersion(disc.supported_version);
        setEffectCatalog(catalog);

        if (isSmoke && !smokeRan.current) {
          smokeRan.current = true;
          const gl = document.createElement("canvas").getContext("webgl2");
          const maxTex = gl ? Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) : 0;

          let sampleMod: string | null = null;
          let sampleTree: string | null = null;
          let focusCount = 0;
          let iconsResolved = 0;
          let localIssueCount = 0;
          for (const m of disc.mods.filter((x) => x.source === "local")) {
            const opened = await rpc<{
              mod_name: string;
              trees: FocusTreeSummary[];
            }>("open_mod", { mod_path: m.path });
            if (opened.trees.length > 0) {
              sampleMod = opened.mod_name;
              sampleTree = opened.trees[0].id;
              const tr = await rpc<TreeMutationResult>("get_focus_tree", {
                tree_id: sampleTree,
              });
              focusCount = tr.tree.focuses.length;
              iconsResolved = tr.tree.focuses.filter((f) => Boolean(f.icon_data_uri)).length;
              localIssueCount = tr.issues.length;
              break;
            }
          }
          await reportSmokeComplete({
            ok: true,
            ping: p,
            discoveredMods: disc.mods.length,
            effectTemplates: catalog.length,
            sampleMod,
            sampleTree,
            focusCount,
            iconsResolved,
            localIssueCount,
            webgl2MaxTexture: maxTex,
          });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        notify("err", msg);
        if (isSmoke && !smokeRan.current) {
          smokeRan.current = true;
          await reportSmokeComplete({ ok: false, error: msg });
        }
      }
    };
    void boot();
  }, [notify]);

  return (
    <StudioContext.Provider
      value={{
        ping,
        settings,
        mods,
        defaultModsDir,
        supportedVersion,
        activeModPath,
        activeModName,
        activeDomain,
        overview,
        overviewLoading,
        overviewPendingDomains,
        trees,
        activeTree,
        selectedFocusId,
        activeCountry,
        activeEvent,
        selectedEventOptionIndex,
        activeIdea,
        activeDecision,
        activeCharacter,
        activeState,
        worldMap,
        worldMapLoading,
        mapFocusRequest,
        effectCatalog,
        issues,
        sdkIssues,
        gameLogIssues,
        meta,
        proposal,
        tool,
        busyText,
        toast,
        paletteOpen,
        settingsOpen,
        newModOpen,
        modPendingDelete,
        companionOpen,
        companionTab,
        builderDraft,
        companionMessages,
        companionBusy,
        builderBusy,
        centerRequest,
        setActiveDomain,
        setTool,
        setPaletteOpen,
        setSettingsOpen,
        setNewModOpen,
        setModPendingDelete,
        setCompanionOpen,
        setCompanionTab,
        setBuilderDraft,
        sendToBuilder,
        sendCompanionMessage,
        clearCompanionChat,
        selectFocus,
        setSelectedEventOptionIndex,
        openMod,
        createMod,
        deleteMod,
        openTree,
        createTree,
        createFocus,
        moveFocus,
        updateFocusFields,
        updateFocusLoc,
        updateFocusPills,
        deleteFocus,
        togglePrerequisite,
        toggleMutuallyExclusive,
        openCountry,
        createCountry,
        updateCountry,
        openEvent,
        createEvent,
        updateEvent,
        addEventOption,
        updateEventOption,
        openIdea,
        createIdea,
        updateIdea,
        deleteIdea,
        openDecision,
        createDecision,
        updateDecision,
        openCharacter,
        createCharacter,
        updateCharacter,
        loadWorldMap,
        openState,
        updateState,
        paintStateOwner,
        undo,
        redo,
        saveMod,
        discardChanges,
        runFullValidation,
        launchGame,
        loadGameErrorLog,
        proposeAgentEdit,
        acceptProposal,
        rejectProposal,
        saveSettings,
      }}
    >
      {children}
    </StudioContext.Provider>
  );
};
