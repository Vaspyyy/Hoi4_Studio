export interface PingResult {
  ok: boolean;
  pid: number;
  python_version: string;
  sdk_version: string;
  sdk_file: string;
  hoi4_install: string | null;
}

export interface CliProviderInfo {
  id: string;
  label: string;
  binary: string;
  path: string | null;
  available: boolean;
  hint: string;
}

export interface ModelOption {
  id: string;
  label: string;
  group?: string;
}

export interface StudioSettings {
  hoi4_install: string;
  ai: {
    provider:
      | "offline"
      | "t3_code"
      | "claude_cli"
      | "codex_cli"
      | "gemini_cli"
      | "opencode_cli"
      | "openai_compatible"
      | "anthropic"
      | "gemini"
      | string;
    has_api_key: boolean;
    base_url: string;
    model: string;
    cli_providers?: CliProviderInfo[];
    available_models?: Record<string, ModelOption[]>;
  };
}

export interface DiscoveredMod {
  name: string;
  path: string;
  source: "local" | "workshop";
}

export interface JournalState {
  can_undo: boolean;
  can_redo: boolean;
  undo_label: string | null;
  redo_label: string | null;
  undo_count: number;
  redo_count: number;
  is_dirty: boolean;
  history: string[];
}

export interface WorkspaceMeta {
  journal: JournalState;
  semantic_summary: string;
  has_unsaved_changes: boolean;
}

export interface FocusTreeSummary {
  id: string;
  country_tag: string | null;
  flag_data_uri?: string | null;
  kind: string;
  focus_count: number;
  shared_focus_roots: string[];
  is_vanilla: boolean;
}

export interface FieldSchema {
  name: string;
  label: string;
  field_type: "int" | "float" | "str" | "enum" | "bool";
  default: unknown;
  options: string[];
  step: number | null;
  placeholder: string;
}

export interface EffectTemplate {
  token: string;
  label: string;
  category: string;
  description: string;
  kind: "scalar" | "block";
  fields: FieldSchema[];
}

export interface EffectPill {
  id?: string;
  kind: "scalar" | "block" | "custom_logic";
  token: string;
  label: string;
  category: string;
  summary: string;
  params: Record<string, unknown>;
  line_count: number;
  raw_opaque?: string | null;
  tooltip_line?: { tone: "pos" | "neg" | "warn" | "info" | string; text: string };
}

export interface FocusNodeData {
  id: string;
  title: string;
  description: string;
  has_loc: boolean;
  x: number;
  y: number;
  raw_x: number;
  raw_y: number;
  relative_position_id: string | null;
  cost: number;
  icon: string;
  icon_data_uri: string | null;
  prerequisites: string[][];
  mutually_exclusive: string[];
  reward_pills: EffectPill[];
  has_available: boolean;
  has_bypass: boolean;
  kind: string;
  shared_source_tree: string | null;
  editable: boolean;
}

export interface FocusTreeData {
  id: string;
  country_tag: string | null;
  flag_data_uri?: string | null;
  kind: string;
  path: string | null;
  editable: boolean;
  shared_focus_roots: string[];
  expanded_shared_count: number;
  focuses: FocusNodeData[];
  unresolved_positions: string[];
}

export interface ValidationIssue {
  source: "tree" | "effect" | "sdk" | "game_log" | string;
  severity: "error" | "warning" | "info" | string;
  code: string;
  message: string;
  focus_id: string | null;
  focus_tree_id: string | null;
  file_path: string | null;
  line: number | null;
  timestamp?: string | null;
}

export interface IconEntry {
  name: string;
  source: "mod" | "vanilla";
  data_uri: string | null;
  file_name: string;
}

export interface GhostFocus {
  id: string;
  title: string;
  description: string;
  x: number;
  y: number;
  cost: number;
  icon: string;
  prerequisites: string[][];
  reward_pills: EffectPill[];
}

export interface ProposedEventPreview {
  event_id: string;
  title: string;
  description: string;
  event_type: string;
  options: { name: string; effect_pills: EffectPill[] }[];
}

export interface ProposedIdeaPreview {
  idea_id: string;
  name: string;
  description: string;
  icon: string;
  modifiers: Record<string, unknown>;
}

export interface ProposedDecisionPreview {
  decision_id: string;
  category_id: string;
  name: string;
  cost: number | null;
  days_remove: number | null;
}

export interface ProposedCharacterPreview {
  character_id: string;
  country_tag: string;
  name: string;
  role_type: string;
}

export interface AgentProposal {
  proposal_id: string;
  tree_id: string | null;
  prompt: string;
  provider_used: string;
  explanation: string;
  ghost_focuses: GhostFocus[];
  pill_additions: { focus_id: string; mode?: "replace" | "append"; pills: EffectPill[] }[];
  proposed_trees?: { tree_id: string; country_tag: string }[];
  proposed_countries?: { tag: string; name: string; ruling_party: string }[];
  proposed_events?: ProposedEventPreview[];
  proposed_ideas?: ProposedIdeaPreview[];
  proposed_decisions?: ProposedDecisionPreview[];
  proposed_characters?: ProposedCharacterPreview[];
  proposed_states?: { state_id: number; tag: string }[];
  semantic_summary: string;
  validation_warnings: string[];
  operation_count: number;
}

export interface TreeMutationResult {
  tree: FocusTreeData;
  issues: ValidationIssue[];
  selected_focus_id?: string | null;
  meta: WorkspaceMeta;
}

export type WorkspaceDomain =
  | "focus_trees"
  | "world_map"
  | "countries"
  | "events"
  | "ideas"
  | "decisions"
  | "characters";

export interface ModifierTemplate {
  key: string;
  label: string;
  category: string;
  kind: "flat" | "percent" | string;
  step: number;
  default: number;
  good_positive: boolean;
}

export interface CountrySummary {
  tag: string;
  name: string;
  color: [number, number, number];
  ruling_party: string;
  capital: number;
  flag_data_uri: string | null;
}

export interface CountryDetail {
  tag: string;
  name: string;
  adjective: string;
  color: [number, number, number];
  ruling_party: string;
  elections_allowed: boolean;
  popularities: Record<string, number>;
  capital: number;
  research_slots: number;
  stability: number | null;
  war_support: number | null;
  ideas: string[];
  idea_items: { id: string; name: string; icon_data_uri: string | null }[];
  recruited_characters: string[];
  leader_name: string;
  leader_ideology: string;
  flag_data_uri: string | null;
  available_ruling_parties: string[];
  is_in_mod: boolean;
}

export interface EventSummary {
  id: string;
  title: string;
  event_type: string;
  option_count: number;
  is_triggered_only: boolean;
}

export interface EventOptionData {
  index: number;
  name_key: string;
  name_text: string;
  effect_pills: EffectPill[];
  has_trigger: boolean;
}

export interface EventDetail {
  id: string;
  event_type: string;
  title_key: string;
  title_text: string;
  desc_key: string;
  desc_text: string;
  picture: string;
  picture_data_uri: string | null;
  is_triggered_only: boolean;
  fire_only_once: boolean;
  options: EventOptionData[];
}

export interface IdeaSummary {
  id: string;
  name: string;
  icon: string;
  icon_data_uri: string | null;
  category: string;
  modifier_count: number;
}

export interface IdeaModifier {
  key: string;
  label: string;
  value: number | string | boolean;
  kind: string;
  display: string;
  tone: "pos" | "neg" | "info" | string;
}

export interface IdeaDetail {
  id: string;
  name: string;
  description: string;
  icon: string;
  icon_data_uri: string | null;
  category: string;
  removal_cost: number;
  modifiers: IdeaModifier[];
}

export interface DecisionCategorySummary {
  id: string;
  name: string;
  icon: string;
  decision_count: number;
}

export interface DecisionSummary {
  id: string;
  name: string;
  category: string;
  cost: number | null;
  days_remove: number | null;
}

export interface DecisionDetail {
  id: string;
  name: string;
  description: string;
  category: string;
  category_name: string;
  icon: string;
  icon_data_uri: string | null;
  cost: number | null;
  days_remove: number | null;
  days_re_enable: number | null;
  fire_only_once: boolean;
  complete_effect_pills: EffectPill[];
  remove_effect_pills: EffectPill[];
}

export interface CharacterSummary {
  id: string;
  name: string;
  country_tag: string;
  roles: string[];
  portrait_data_uri: string | null;
}

export interface CharacterRoleData {
  type: string;
  label: string;
  ideology?: string;
  slot?: string;
  cost?: number;
  skill?: number;
  attack?: number;
  defense?: number;
  planning?: number;
  logistics?: number;
  maneuvering?: number;
  coordination?: number;
  traits: string[];
}

export interface CharacterDetail {
  id: string;
  name_key: string;
  name: string;
  country_tag: string;
  flag_data_uri: string | null;
  portrait_ref: string;
  portrait_data_uri: string | null;
  roles: CharacterRoleData[];
}

export interface StateSummary {
  id: number;
  name: string;
  owner: string;
  owner_flag_uri: string | null;
  manpower: number;
  state_category: string;
  province_count: number;
}

export interface StateDetail {
  id: number;
  name_key: string;
  name: string;
  owner: string;
  owner_flag_uri: string | null;
  cores: string[];
  manpower: number;
  state_category: string;
  province_count: number;
  impassable: boolean;
  is_demilitarized_zone: boolean;
  resources: Record<string, number>;
  is_mod_overridden: boolean;
}

export interface ModOverview {
  countries: CountrySummary[];
  events: EventSummary[];
  ideas: IdeaSummary[];
  decision_categories: DecisionCategorySummary[];
  decisions: DecisionSummary[];
  characters: CharacterSummary[];
  states: StateSummary[];
  modifier_catalog: ModifierTemplate[];
  state_categories: string[];
}

export interface WorldMapStateEntry {
  id: number;
  name: string;
  owner: string;
  is_mod_overridden: boolean;
  cx: number;
  cy: number;
}

export interface WorldMapData {
  available: boolean;
  reason: string | null;
  width: number;
  height: number;
  state_id_png_data_uri: string | null;
  states: Record<string, WorldMapStateEntry>;
  country_colors: Record<string, [number, number, number]>;
  country_names: Record<string, string>;
}
