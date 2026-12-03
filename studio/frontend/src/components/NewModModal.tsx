import React, { useEffect, useState } from "react";
import { FolderPlus, X } from "lucide-react";
import { useStudio } from "../state/studioStore";

const MOD_TAGS = [
  "Alternative History",
  "National Focuses",
  "Events",
  "Gameplay",
  "Historical",
  "Map",
  "Balance",
  "Graphics",
];

function toFolderSlug(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export const NewModModal: React.FC = () => {
  const { newModOpen, setNewModOpen, defaultModsDir, supportedVersion, createMod } =
    useStudio();

  const [name, setName] = useState("");
  const [folderName, setFolderName] = useState("");
  const [folderTouched, setFolderTouched] = useState(false);
  const [parentDir, setParentDir] = useState("");
  const [gameVer, setGameVer] = useState("1.15.*");
  const [starterTag, setStarterTag] = useState("GER");
  const [selectedTags, setSelectedTags] = useState<string[]>([
    "Alternative History",
    "National Focuses",
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!newModOpen) return;
    setName("");
    setFolderName("");
    setFolderTouched(false);
    setParentDir(defaultModsDir);
    setGameVer(supportedVersion || "1.15.*");
    setStarterTag("GER");
    setError(null);
  }, [defaultModsDir, newModOpen, supportedVersion]);

  if (!newModOpen) return null;

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Enter a mod name.");
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await createMod({
        name: name.trim(),
        folderName: (folderName.trim() || toFolderSlug(name)) || "new_mod",
        parentDir: parentDir.trim(),
        supportedVersion: gameVer.trim(),
        tags: selectedTags.length ? selectedTags : ["Alternative History"],
        starterCountryTag: starterTag.trim().toUpperCase(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={() => setNewModOpen(false)}>
      <div className="modal-box" style={{ width: 520 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
            <FolderPlus size={14} className="muted" />
            <span>New HOI4 Mod</span>
          </div>
          <button className="btn ghost-btn icon-only" onClick={() => setNewModOpen(false)}>
            <X size={14} />
          </button>
        </div>

        <form className="modal-body" onSubmit={(e) => void handleSubmit(e)}>
          <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 10 }}>
            <div className="field-group">
              <label>Mod Display Name</label>
              <input
                className="input"
                placeholder="e.g. Iron Horizon"
                value={name}
                onChange={(e) => {
                  const val = e.target.value;
                  setName(val);
                  if (!folderTouched) setFolderName(toFolderSlug(val));
                }}
                autoFocus
              />
            </div>
            <div className="field-group">
              <label>Folder Name</label>
              <input
                className="input mono"
                placeholder="iron_horizon"
                value={folderName}
                onChange={(e) => {
                  setFolderTouched(true);
                  setFolderName(e.target.value);
                }}
              />
            </div>
          </div>

          <div className="field-group">
            <label>Paradox Mods Directory</label>
            <input
              className="input mono"
              value={parentDir}
              onChange={(e) => setParentDir(e.target.value)}
              placeholder="~/.local/share/Paradox Interactive/Hearts of Iron IV/mod"
            />
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div className="field-group">
              <label>Supported HOI4 Version</label>
              <input
                className="input mono"
                value={gameVer}
                onChange={(e) => setGameVer(e.target.value)}
              />
            </div>
            <div className="field-group">
              <label>Starter Focus Tree Tag (optional)</label>
              <input
                className="input mono"
                maxLength={3}
                placeholder="GER (or leave empty)"
                value={starterTag}
                onChange={(e) => setStarterTag(e.target.value.toUpperCase())}
              />
            </div>
          </div>

          <div className="field-group">
            <label>Launcher Tags</label>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginTop: 2 }}>
              {MOD_TAGS.map((tag) => {
                const active = selectedTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    className={`btn ${active ? "active" : ""}`}
                    style={{ fontSize: 11, padding: "3px 8px" }}
                    onClick={() => toggleTag(tag)}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>

          {error && (
            <div style={{ color: "var(--err)", fontSize: 11.5 }}>{error}</div>
          )}

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
            <button type="button" className="btn" onClick={() => setNewModOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn primary" disabled={submitting}>
              {submitting ? "Creating..." : "Create Mod"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
