import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  Hammer,
  MessageSquare,
  RotateCcw,
  SendHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import { ModelOption } from "../api/types";
import { useStudio } from "../state/studioStore";

function engineBadge(
  provider: string | undefined,
  model: string | undefined,
  models: ModelOption[] | undefined,
): string {
  const matched = models?.find((m) => m.id === (model ?? ""));
  if (provider === "t3_code") {
    if (matched) return matched.label;
    if (model?.includes("::")) return model.split("::", 2)[1];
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

/** Lightweight safe inline renderer for **bold** and *italic* without HTML injection. */
function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} style={{ color: "var(--text-0)", fontWeight: 600 }}>
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return (
        <em key={idx} style={{ color: "var(--text-0)" }}>
          {part.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

const FormattedMessage: React.FC<{ content: string }> = ({ content }) => {
  const lines = content.split("\n");
  const blocks: React.ReactNode[] = [];
  let bullets: string[] = [];

  const flushBullets = (keyPrefix: string) => {
    if (bullets.length === 0) return;
    blocks.push(
      <ul key={`ul-${keyPrefix}`} className="companion-list">
        {bullets.map((item, i) => (
          <li key={i}>{renderInline(item)}</li>
        ))}
      </ul>,
    );
    bullets = [];
  };

  lines.forEach((rawLine, i) => {
    const line = rawLine.trim();
    if (!line) {
      flushBullets(String(i));
      return;
    }
    const bulletMatch = line.match(/^[-*•]\s+(.*)$/) || line.match(/^\d+\.\s+(.*)$/);
    if (bulletMatch) {
      bullets.push(bulletMatch[1]);
      return;
    }
    flushBullets(String(i));
    const headingMatch = line.match(/^#{1,3}\s+(.*)$/);
    if (headingMatch) {
      blocks.push(
        <div key={`h-${i}`} className="companion-heading">
          {renderInline(headingMatch[1])}
        </div>,
      );
      return;
    }
    blocks.push(
      <p key={`p-${i}`} className="companion-p">
        {renderInline(line)}
      </p>,
    );
  });
  flushBullets("end");

  return <div className="companion-md">{blocks}</div>;
};

const STARTER_BRAINSTORM = [
  "How can I add on to this story and make it feel realistic?",
  "Pitch 3 mutually exclusive political paths with real trade-offs",
  "Design a tense 3-event crisis chain for this nation",
  "What starting National Spirits would make early gameplay compelling?",
];

const STARTER_BUILD = [
  "Create a 3-focus opening political branch with a linked intro lore event and a starting National Spirit",
  "Add 2 characters (a Country Leader and a General) plus an event introducing them",
  "Create a political decision category with 2 decisions and balanced costs",
];

export const CompanionDrawer: React.FC = () => {
  const {
    settings,
    activeModPath,
    activeModName,
    activeTree,
    trees,
    overview,
    proposal,
    companionOpen,
    companionTab,
    builderDraft,
    companionMessages,
    companionBusy,
    builderBusy,
    setCompanionOpen,
    setCompanionTab,
    setBuilderDraft,
    sendToBuilder,
    sendCompanionMessage,
    clearCompanionChat,
    proposeAgentEdit,
    acceptProposal,
    rejectProposal,
    setSettingsOpen,
    saveSettings,
  } = useStudio();

  const [chatDraft, setChatDraft] = useState("");
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const chatInputRef = useRef<HTMLTextAreaElement | null>(null);
  const buildInputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!companionOpen) return;
    window.setTimeout(() => {
      if (companionTab === "brainstorm") chatInputRef.current?.focus();
      else buildInputRef.current?.focus();
    }, 40);
  }, [companionOpen, companionTab]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [companionMessages, companionBusy, companionOpen, proposal]);

  const contextBadge = useMemo(() => {
    if (!activeModName) return "No mod open · open or create a mod to build";
    const evCount = overview?.events.length ?? 0;
    const ideaCount = overview?.ideas.length ?? 0;
    const charCount = overview?.characters.length ?? 0;
    return `${activeModName} · ${trees.length} tree${trees.length === 1 ? "" : "s"} · ${evCount} ev · ${ideaCount} sp · ${charCount} ch`;
  }, [activeModName, overview, trees.length]);

  if (!companionOpen) return null;

  const currentProvider = settings?.ai.provider ?? "offline";
  const currentModels = settings?.ai.available_models?.[currentProvider] ?? [];
  const providerLabel = engineBadge(
    settings?.ai.provider,
    settings?.ai.model,
    currentModels,
  );

  const submitChat = () => {
    const text = chatDraft.trim();
    if (!text || companionBusy) return;
    setChatDraft("");
    void sendCompanionMessage(text);
  };

  const submitBuild = () => {
    const text = builderDraft.trim();
    if (!text || builderBusy || !activeModPath) return;
    void proposeAgentEdit(text);
  };

  const copyMessage = (idx: number, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedIdx(idx);
    window.setTimeout(() => setCopiedIdx((cur) => (cur === idx ? null : cur)), 1400);
  };

  return (
    <aside className="companion-drawer" aria-label="AI Studio Drawer">
      <div className="companion-header">
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <button
            type="button"
            className={`btn ghost-btn ${companionTab === "brainstorm" ? "active" : ""}`}
            style={{ height: 25, padding: "0 9px", fontSize: 11.5 }}
            onClick={() => setCompanionTab("brainstorm")}
          >
            <MessageSquare size={12} />
            <span>Brainstorm</span>
          </button>
          <button
            type="button"
            className={`btn ghost-btn ${companionTab === "build" ? "active" : ""}`}
            style={{ height: 25, padding: "0 9px", fontSize: 11.5 }}
            onClick={() => setCompanionTab("build")}
          >
            <Hammer size={12} />
            <span>Build</span>
            {proposal && <span className="badge ok" style={{ marginLeft: 2 }}>1</span>}
          </button>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 3 }}>
          <button
            type="button"
            className="badge"
            style={{ cursor: "pointer" }}
            title="Open AI Engine & Subscription Settings"
            onClick={() => setSettingsOpen(true)}
          >
            {providerLabel}
          </button>
          {companionTab === "brainstorm" && companionMessages.length > 0 && (
            <button
              type="button"
              className="btn ghost-btn icon-only"
              style={{ height: 24 }}
              title="Clear brainstorm conversation"
              onClick={clearCompanionChat}
            >
              <RotateCcw size={12} />
            </button>
          )}
          <button
            type="button"
            className="btn ghost-btn icon-only"
            style={{ height: 24 }}
            title="Close (Esc)"
            onClick={() => setCompanionOpen(false)}
          >
            <X size={13} />
          </button>
        </div>
      </div>

      <div className="companion-context-bar" style={{ justifyContent: "space-between", gap: 8 }}>
        <span className="dim" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {contextBadge}
        </span>
        {currentProvider !== "offline" && currentModels.length > 0 && (
          <select
            className="select"
            style={{ width: "auto", maxWidth: 180, height: 22, padding: "1px 6px", fontSize: 11 }}
            aria-label="Quick switch AI model"
            value={
              currentModels.some((m) => m.id === (settings?.ai.model ?? ""))
                ? (settings?.ai.model ?? "")
                : currentModels[0]?.id ?? ""
            }
            onChange={(e) =>
              void saveSettings({
                ai: { model: e.target.value },
              })
            }
          >
            {currentModels.some((m) => Boolean(m.group))
              ? Array.from(
                  currentModels.reduce((acc, m) => {
                    const g = m.group ?? "Models";
                    const arr = acc.get(g) ?? [];
                    arr.push(m);
                    acc.set(g, arr);
                    return acc;
                  }, new Map<string, ModelOption[]>()),
                ).map(([groupName, items]) => (
                  <optgroup key={groupName} label={groupName}>
                    {items.map((m) => (
                      <option key={m.id || "__default__"} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </optgroup>
                ))
              : currentModels.map((m) => (
                  <option key={m.id || "__default__"} value={m.id}>
                    {m.label}
                  </option>
                ))}
          </select>
        )}
      </div>

      {companionTab === "brainstorm" ? (
        <>
          <div ref={scrollRef} className="companion-messages">
            {companionMessages.length === 0 ? (
              <div className="companion-welcome">
                <div style={{ fontWeight: 580, color: "var(--text-0)", fontSize: 13 }}>
                  Brainstorm lore, paths &amp; realism
                </div>
                <div className="muted" style={{ fontSize: 12, lineHeight: 1.5 }}>
                  Talk through ideas freely — this tab never edits your mod. Whenever you like an idea, click <strong>Send to Build →</strong> on any reply to turn it into real focuses, events, spirits, and characters.
                </div>

                <div className="companion-starters">
                  {STARTER_BRAINSTORM.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      className="companion-starter-chip"
                      disabled={companionBusy}
                      onClick={() => void sendCompanionMessage(prompt)}
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              companionMessages.map((msg, idx) => (
                <div
                  key={idx}
                  className={`companion-bubble ${msg.role === "user" ? "user" : "assistant"}`}
                >
                  {msg.role === "user" ? (
                    <div style={{ whiteSpace: "pre-wrap" }}>{msg.content}</div>
                  ) : (
                    <>
                      <FormattedMessage content={msg.content} />
                      <div className="companion-bubble-footer">
                        <span className="mono dim" style={{ fontSize: 10 }}>
                          {msg.provider ?? providerLabel}
                        </span>
                        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                          <button
                            type="button"
                            className="btn ghost-btn"
                            style={{ height: 22, padding: "0 6px", fontSize: 10.5 }}
                            onClick={() => copyMessage(idx, msg.content)}
                          >
                            {copiedIdx === idx ? <Check size={10} /> : <Copy size={10} />}
                            <span>{copiedIdx === idx ? "Copied" : "Copy"}</span>
                          </button>
                          {activeModPath && msg.provider !== "error" && (
                            <button
                              type="button"
                              className="btn"
                              style={{ height: 22, padding: "0 8px", fontSize: 10.5 }}
                              title="Send this brainstorm directly to the Mod Builder tab"
                              onClick={() => sendToBuilder(msg.content)}
                            >
                              <Hammer size={10} />
                              <span>Send to Build</span>
                              <ArrowRight size={10} />
                            </button>
                          )}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              ))
            )}

            {companionBusy && (
              <div className="companion-bubble assistant dim" style={{ fontStyle: "italic" }}>
                Brainstorming with {providerLabel}...
              </div>
            )}
          </div>

          <div className="companion-composer">
            <textarea
              ref={chatInputRef}
              className="textarea companion-textarea"
              rows={2}
              placeholder="Ask about story ideas, realism, factions, events... (Enter to send)"
              value={chatDraft}
              disabled={companionBusy}
              onChange={(e) => setChatDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  submitChat();
                }
              }}
            />
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 6 }}>
              <span className="dim" style={{ fontSize: 10.5 }}>
                Read-only brainstorm · never modifies mod files
              </span>
              <button
                type="button"
                className="btn primary"
                style={{ height: 26, padding: "0 10px" }}
                disabled={!chatDraft.trim() || companionBusy}
                onClick={submitChat}
              >
                <SendHorizontal size={12} />
                <span>Send</span>
              </button>
            </div>
          </div>
        </>
      ) : (
        /* ── Mod-Wide Implementation Builder Tab (Works Anywhere — No Focus Click Required!) ── */
        <>
          <div ref={scrollRef} className="companion-messages">
            {!activeModPath ? (
              <div className="companion-welcome">
                <div style={{ fontWeight: 580, color: "var(--text-0)", fontSize: 13 }}>
                  Open a mod to start building
                </div>
                <div className="muted" style={{ fontSize: 12 }}>
                  Select a mod from Explorer (or create a New Mod), then describe any countries, focus trees, focuses, events with lore, spirits, decisions, or characters you want built.
                </div>
              </div>
            ) : (
              <>
                <div style={{ fontSize: 12, color: "var(--text-1)", lineHeight: 1.45 }}>
                  Describe or paste brainstorm ideas below. The Builder works across your <strong>entire mod</strong> (focuses, events + lore, national spirits, decisions, characters, countries, states) — dry-run safely before you accept.
                </div>

                {builderBusy && (
                  <div className="companion-bubble assistant dim" style={{ fontStyle: "italic" }}>
                    <Sparkles size={12} style={{ verticalAlign: "middle", marginRight: 6 }} />
                    Generating &amp; dry-running mod changes with {providerLabel}...
                  </div>
                )}

                {proposal ? (
                  <div className="companion-bubble assistant" style={{ borderColor: "var(--ok)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, marginBottom: 6 }}>
                      <span style={{ fontWeight: 600, color: "var(--text-0)" }}>
                        Staged Proposal Preview
                      </span>
                      <span className="badge ok">{proposal.operation_count} op{proposal.operation_count === 1 ? "" : "s"}</span>
                    </div>
                    <div className="muted" style={{ fontSize: 12, marginBottom: 8 }}>
                      {proposal.explanation}
                    </div>

                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      {(proposal.proposed_countries ?? []).map((c) => (
                        <div key={`pc-${c.tag}`} className="effect-row-card proposed" style={{ padding: "6px 8px", marginBottom: 0 }}>
                          <strong>+ Country: {c.name}</strong> <span className="mono val-pos">({c.tag} · {c.ruling_party})</span>
                        </div>
                      ))}

                      {(proposal.proposed_trees ?? []).map((t) => (
                        <div key={`pt-${t.tree_id}`} className="effect-row-card proposed" style={{ padding: "6px 8px", marginBottom: 0 }}>
                          <strong>+ Focus Tree: {t.tree_id}</strong> <span className="mono val-pos">({t.country_tag})</span>
                        </div>
                      ))}

                      {proposal.ghost_focuses.map((f) => (
                        <div key={`pf-${f.id}`} className="effect-row-card proposed" style={{ padding: "6px 8px", marginBottom: 0 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", gap: 6 }}>
                            <strong style={{ color: "var(--text-0)" }}>+ Focus: {f.title}</strong>
                            <span className="mono val-pos" style={{ fontSize: 10 }}>({f.x}, {f.y}) · {Math.round(f.cost * 7)}d</span>
                          </div>
                          {f.description && <div className="muted" style={{ fontSize: 11, marginTop: 2 }}>{f.description}</div>}
                        </div>
                      ))}

                      {proposal.pill_additions.map((pa, idx) => (
                        <div key={`pp-${idx}`} className="effect-row-card proposed" style={{ padding: "6px 8px", marginBottom: 0 }}>
                          <div style={{ fontWeight: 560 }}>
                            {pa.mode === "replace" ? "→ Update Focus:" : "+ Add Effects:"} <span className="mono">{pa.focus_id}</span>
                          </div>
                          {pa.pills.map((p, pi) => (
                            <div key={pi} className="mono val-pos" style={{ fontSize: 10.5 }}>
                              • {p.label}: {p.summary}
                            </div>
                          ))}
                        </div>
                      ))}

                      {(proposal.proposed_events ?? []).map((ev) => (
                        <div key={`pe-${ev.event_id}`} className="effect-row-card proposed" style={{ padding: "7px 8px", marginBottom: 0 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", gap: 6 }}>
                            <strong style={{ color: "var(--text-0)" }}>+ Event: {ev.title}</strong>
                            <span className="mono val-pos" style={{ fontSize: 10 }}>{ev.event_id}</span>
                          </div>
                          {ev.description && (
                            <div className="muted" style={{ fontSize: 11, fontStyle: "italic", marginTop: 3, lineHeight: 1.4 }}>
                              {ev.description}
                            </div>
                          )}
                          {ev.options.length > 0 && (
                            <div style={{ marginTop: 5, display: "flex", flexDirection: "column", gap: 2 }}>
                              {ev.options.map((o, oi) => (
                                <div key={oi} className="mono dim" style={{ fontSize: 10.5 }}>• {o.name}</div>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}

                      {(proposal.proposed_ideas ?? []).map((idea) => (
                        <div key={`pi-${idea.idea_id}`} className="effect-row-card proposed" style={{ padding: "6px 8px", marginBottom: 0 }}>
                          <strong style={{ color: "var(--text-0)" }}>+ National Spirit: {idea.name}</strong>
                          {idea.description && <div className="muted" style={{ fontSize: 11, marginTop: 2 }}>{idea.description}</div>}
                        </div>
                      ))}

                      {(proposal.proposed_decisions ?? []).map((d) => (
                        <div key={`pd-${d.decision_id}`} className="effect-row-card proposed" style={{ padding: "6px 8px", marginBottom: 0 }}>
                          <strong style={{ color: "var(--text-0)" }}>+ Decision: {d.name}</strong>{" "}
                          <span className="mono val-pos">({d.category_id}{d.cost != null ? ` · ${d.cost} PP` : ""})</span>
                        </div>
                      ))}

                      {(proposal.proposed_characters ?? []).map((ch) => (
                        <div key={`pch-${ch.character_id}`} className="effect-row-card proposed" style={{ padding: "6px 8px", marginBottom: 0 }}>
                          <strong style={{ color: "var(--text-0)" }}>+ Character: {ch.name}</strong>{" "}
                          <span className="mono val-pos">({ch.country_tag} · {ch.role_type})</span>
                        </div>
                      ))}

                      {(proposal.proposed_states ?? []).map((st) => (
                        <div key={`ps-${st.state_id}`} className="effect-row-card proposed" style={{ padding: "6px 8px", marginBottom: 0 }}>
                          <strong style={{ color: "var(--text-0)" }}>→ State #{st.state_id}</strong>{" "}
                          <span className="mono val-pos">Owner: {st.tag}</span>
                        </div>
                      ))}
                    </div>

                    {proposal.validation_warnings.length > 0 && (
                      <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 3 }}>
                        {proposal.validation_warnings.map((w, wi) => (
                          <div key={wi} className="val-warn" style={{ fontSize: 11, display: "flex", gap: 5, alignItems: "center" }}>
                            <AlertTriangle size={11} />
                            <span>{w}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    <div style={{ display: "flex", gap: 6, marginTop: 10 }}>
                      <button
                        type="button"
                        className="btn primary"
                        style={{ flex: 1, justifyContent: "center" }}
                        onClick={() => void acceptProposal()}
                      >
                        <Check size={13} />
                        <span>Accept All</span>
                      </button>
                      <button
                        type="button"
                        className="btn"
                        onClick={() => void rejectProposal()}
                      >
                        <X size={13} />
                        <span>Reject</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  !builderBusy && (
                    <div className="companion-starters" style={{ marginTop: 2 }}>
                      {STARTER_BUILD.map((sample) => (
                        <button
                          key={sample}
                          type="button"
                          className="companion-starter-chip"
                          onClick={() => setBuilderDraft(sample)}
                        >
                          {sample}
                        </button>
                      ))}
                    </div>
                  )
                )}
              </>
            )}
          </div>

          <div className="companion-composer">
            <textarea
              ref={buildInputRef}
              className="textarea companion-textarea"
              style={{ minHeight: 74, maxHeight: 190 }}
              rows={3}
              placeholder={
                activeModPath
                  ? `Paste brainstorm ideas or tell the AI what to build in ${activeModName}${activeTree ? ` (active tree: ${activeTree.id})` : ""}...`
                  : "Open a mod first to build..."
              }
              value={builderDraft}
              disabled={!activeModPath || builderBusy}
              onChange={(e) => setBuilderDraft(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                  e.preventDefault();
                  submitBuild();
                }
              }}
            />
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 6 }}>
              <span className="dim" style={{ fontSize: 10.5 }}>
                Ctrl+Enter · dry-runs safely · single Ctrl+Z undoes batch
              </span>
              <button
                type="button"
                className="btn primary"
                style={{ height: 26, padding: "0 10px" }}
                disabled={!activeModPath || !builderDraft.trim() || builderBusy}
                onClick={submitBuild}
              >
                <Hammer size={12} />
                <span>{builderBusy ? "Building..." : "Preview Build"}</span>
              </button>
            </div>
          </div>
        </>
      )}
    </aside>
  );
};
