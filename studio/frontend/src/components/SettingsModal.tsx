import React, { useEffect, useMemo, useState } from "react";
import { Check, Sparkles, Terminal, X } from "lucide-react";
import { ModelOption } from "../api/types";
import { useStudio } from "../state/studioStore";

const CLI_IDS = new Set([
  "t3_code",
  "claude_cli",
  "codex_cli",
  "gemini_cli",
  "opencode_cli",
]);
const CUSTOM_SENTINEL = "__custom__";

function renderGroupedOptions(models: ModelOption[]): React.ReactNode {
  const hasGroups = models.some((m) => Boolean(m.group));
  if (!hasGroups) {
    return models.map((opt) => (
      <option key={opt.id || "__default__"} value={opt.id}>
        {opt.label}
      </option>
    ));
  }
  const ungrouped: ModelOption[] = [];
  const groups = new Map<string, ModelOption[]>();
  for (const m of models) {
    if (!m.group) {
      ungrouped.push(m);
    } else {
      const list = groups.get(m.group) ?? [];
      list.push(m);
      groups.set(m.group, list);
    }
  }
  return (
    <>
      {ungrouped.map((opt) => (
        <option key={opt.id || "__default__"} value={opt.id}>
          {opt.label}
        </option>
      ))}
      {Array.from(groups.entries()).map(([groupName, items]) => (
        <optgroup key={groupName} label={groupName}>
          {items.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </optgroup>
      ))}
    </>
  );
}

export const SettingsModal: React.FC = () => {
  const { settings, settingsOpen, setSettingsOpen, saveSettings } = useStudio();
  const [hoi4Install, setHoi4Install] = useState("");
  const [provider, setProvider] = useState("offline");
  const [baseUrl, setBaseUrl] = useState("https://api.openai.com/v1");
  const [model, setModel] = useState("");
  const [customMode, setCustomMode] = useState(false);
  const [apiKey, setApiKey] = useState("");

  const availableModelsMap = settings?.ai.available_models;
  const providerModels = useMemo(
    () => availableModelsMap?.[provider] ?? [],
    [availableModelsMap, provider],
  );

  useEffect(() => {
    if (!settings) return;
    setHoi4Install(settings.hoi4_install);
    const p = settings.ai.provider;
    setProvider(p);
    setBaseUrl(settings.ai.base_url);
    const m = settings.ai.model || "";
    setModel(m);
    const list = settings.ai.available_models?.[p] ?? [];
    setCustomMode(Boolean(m) && !list.some((opt) => opt.id === m));
    setApiKey("");
  }, [settings, settingsOpen]);

  if (!settingsOpen) return null;

  const cliProviders = settings?.ai.cli_providers ?? [];
  const t3Cli = cliProviders.find((c) => c.id === "t3_code");
  const otherClis = cliProviders.filter((c) => c.id !== "t3_code");
  const isCli = CLI_IDS.has(provider);
  const selectedCli = cliProviders.find((c) => c.id === provider);

  const selectProvider = (next: string) => {
    setProvider(next);
    const list = availableModelsMap?.[next] ?? [];
    setCustomMode(false);
    if (next === "t3_code") {
      setModel(list[0]?.id ?? "antigravity::gemini-4-neon");
    } else if (CLI_IDS.has(next)) {
      setModel("");
    } else if (next === "anthropic") {
      setBaseUrl("https://api.anthropic.com");
      setModel(list[0]?.id ?? "claude-sonnet-5-5");
    } else if (next === "gemini") {
      setBaseUrl("https://generativelanguage.googleapis.com");
      setModel(list[0]?.id ?? "gemini-3-pro");
    } else if (next === "openai_compatible") {
      setBaseUrl("https://api.openai.com/v1");
      setModel(list[0]?.id ?? "gpt-6.2-sol");
    }
  };

  const handleModelDropdown = (value: string) => {
    if (value === CUSTOM_SENTINEL) {
      setCustomMode(true);
    } else {
      setCustomMode(false);
      setModel(value);
    }
  };

  const dropdownValue =
    customMode || (model && !providerModels.some((opt) => opt.id === model))
      ? CUSTOM_SENTINEL
      : model;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveSettings({
      hoi4_install: hoi4Install,
      ai: {
        provider,
        base_url: baseUrl,
        model: model.trim(),
        ...(apiKey ? { api_key: apiKey } : {}),
      },
    });
    setSettingsOpen(false);
  };

  return (
    <div className="modal-backdrop" onClick={() => setSettingsOpen(false)}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <Sparkles size={14} className="muted" />
            <span>Studio &amp; AI Settings</span>
          </div>
          <button className="btn ghost-btn icon-only" onClick={() => setSettingsOpen(false)}>
            <X size={14} />
          </button>
        </div>

        <form className="modal-body" onSubmit={(e) => void handleSave(e)}>
          <div className="field-group">
            <label>Hearts of Iron IV Install Path</label>
            <input
              className="input mono"
              value={hoi4Install}
              onChange={(e) => setHoi4Install(e.target.value)}
              placeholder="/path/to/Hearts of Iron IV"
            />
          </div>

          <div className="section-header" style={{ marginBottom: 0 }}>
            AI Subscriptions (Zero API Key)
          </div>

          {t3Cli && (
            <button
              type="button"
              disabled={!t3Cli.available}
              className={`entity-card ${provider === "t3_code" ? "selected" : ""}`}
              style={{
                padding: "9px 11px",
                gap: 4,
                opacity: t3Cli.available ? 1 : 0.45,
              }}
              onClick={() => selectProvider("t3_code")}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <span style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600, fontSize: 12.5 }}>
                  <Sparkles size={13} style={{ color: "var(--ghost-tint)" }} />
                  <span>T3 Code (Recommended — All Subscriptions)</span>
                </span>
                {t3Cli.available ? (
                  <span className="badge ok">
                    <Check size={9} />
                    <span>Ready</span>
                  </span>
                ) : (
                  <span className="badge">Missing</span>
                )}
              </div>
              <div className="dim" style={{ fontSize: 11 }}>
                Antigravity (Gemini 4 Neon / Carbon / Hydrogen), Claude 5.5, Codex (GPT-6.2 / 6.1), and OpenCode via <span className="mono">t3</span>.
              </div>
            </button>
          )}

          {otherClis.length > 0 && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
              {otherClis.map((cli) => {
                const active = provider === cli.id;
                return (
                  <button
                    key={cli.id}
                    type="button"
                    disabled={!cli.available}
                    className={`entity-card ${active ? "selected" : ""}`}
                    style={{
                      padding: "7px 9px",
                      gap: 3,
                      opacity: cli.available ? 1 : 0.45,
                    }}
                    onClick={() => selectProvider(cli.id)}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                      <span style={{ display: "flex", alignItems: "center", gap: 5, fontWeight: 560, fontSize: 11.5 }}>
                        <Terminal size={11} className="dim" />
                        <span>{cli.label.replace(" (Direct CLI)", "")}</span>
                      </span>
                      {cli.available ? (
                        <span className="badge ok">
                          <Check size={9} />
                          <span>Ready</span>
                        </span>
                      ) : (
                        <span className="badge">Missing</span>
                      )}
                    </div>
                    <div className="dim" style={{ fontSize: 10 }}>
                      Direct <span className="mono">{cli.binary}</span> CLI
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          <div className="field-group">
            <label>Active AI Engine</label>
            <select
              className="select"
              value={provider}
              onChange={(e) => selectProvider(e.target.value)}
            >
              <optgroup label="Unified Hub (Recommended)">
                <option value="t3_code">T3 Code — All Subscriptions (Antigravity / Claude / Codex / OpenCode)</option>
              </optgroup>
              <optgroup label="Direct Subscription CLIs">
                <option value="claude_cli">Claude Code CLI (Direct)</option>
                <option value="codex_cli">OpenAI Codex CLI (Direct)</option>
                <option value="opencode_cli">OpenCode CLI (Direct)</option>
                <option value="gemini_cli">Gemini CLI (Direct)</option>
              </optgroup>
              <optgroup label="API Key / Local Server (BYOK)">
                <option value="openai_compatible">OpenAI / DeepSeek / OpenRouter / Ollama (Compatible API)</option>
                <option value="anthropic">Anthropic API (API Key)</option>
                <option value="gemini">Google Gemini API (API Key)</option>
              </optgroup>
              <optgroup label="Offline">
                <option value="offline">Built-in Offline Planner (No AI)</option>
              </optgroup>
            </select>
          </div>

          {provider !== "offline" && (
            <div className="field-group">
              <label>Model</label>
              <select
                className="select"
                value={dropdownValue}
                onChange={(e) => handleModelDropdown(e.target.value)}
              >
                {renderGroupedOptions(providerModels)}
                <option value={CUSTOM_SENTINEL}>Custom model ID...</option>
              </select>

              {dropdownValue === CUSTOM_SENTINEL && (
                <input
                  className="input mono"
                  style={{ marginTop: 6 }}
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder={
                    provider === "t3_code"
                      ? "provider::model (e.g. antigravity::gemini-4-neon)"
                      : "Enter exact model slug..."
                  }
                  autoFocus
                />
              )}

              {isCli && selectedCli && (
                <div className="dim" style={{ fontSize: 11, marginTop: 2 }}>
                  {selectedCli.hint}
                </div>
              )}
            </div>
          )}

          {!isCli && provider !== "offline" && (
            <>
              {provider !== "gemini" && (
                <div className="field-group">
                  <label>Base URL (use http://127.0.0.1:11434/v1 for local Ollama)</label>
                  <input
                    className="input mono"
                    value={baseUrl}
                    onChange={(e) => setBaseUrl(e.target.value)}
                  />
                </div>
              )}

              <div className="field-group">
                <label>
                  API Key{" "}
                  {settings?.ai.has_api_key ? (
                    <span className="badge ok">Saved locally</span>
                  ) : (
                    <span className="dim">(stored in ~/.config/hoi4-modding-studio/studio2.json)</span>
                  )}
                </label>
                <input
                  className="input mono"
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={settings?.ai.has_api_key ? "Leave blank to keep existing key" : "Paste API key..."}
                />
              </div>
            </>
          )}

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 6 }}>
            <button type="button" className="btn" onClick={() => setSettingsOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn primary">
              Save Settings
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
