import { useEffect, useRef, type CSSProperties } from "react";
import {
  currentWorld,
  useHasUnsavedChanges,
  useWorldStore,
} from "../../hooks/useWorldStore";
import { serializeWorld } from "../../world/parseWorld";

const buttonStyle: CSSProperties = {
  flex: 1,
  background: "#3a3a5e",
  border: "1px solid #555",
  color: "#e0e0e0",
  borderRadius: 4,
  padding: "4px 10px",
  cursor: "pointer",
  fontSize: 13,
};

function exportWorld() {
  const world = currentWorld();
  const slug = world.name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
  const url = URL.createObjectURL(
    new Blob([serializeWorld(world)], { type: "application/json" })
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `${slug || "world"}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function WorldPanel() {
  const { world, stored, savedWorlds, busy, error } = useWorldStore();
  const { rename, refreshList, startNew, save, open, remove, importFile } =
    useWorldStore.getState();
  const unsaved = useHasUnsavedChanges();
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void refreshList();
  }, [refreshList]);

  // Only guard worlds the user chose to keep, not casual play with the sliders.
  const guardClose = stored && unsaved;
  useEffect(() => {
    if (!guardClose) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [guardClose]);

  const okToLeave = () =>
    !unsaved || window.confirm(`Discard unsaved changes to "${world.name}"?`);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <h3 style={{ margin: 0, fontSize: 14, textTransform: "uppercase", letterSpacing: 1 }}>
        World
      </h3>

      <input
        aria-label="World name"
        value={world.name}
        disabled={busy}
        onChange={(e) => rename(e.target.value)}
        style={{
          background: "#2a2a3e",
          border: "1px solid #444",
          color: "#e0e0e0",
          borderRadius: 4,
          padding: "4px 8px",
          fontSize: 13,
        }}
      />
      <span role="status" style={{ fontSize: 12, opacity: 0.7 }}>
        {!stored ? "Not saved yet" : unsaved ? "Unsaved changes" : "Saved in this browser"}
      </span>

      <div style={{ display: "flex", gap: 6 }}>
        <button style={buttonStyle} disabled={busy} onClick={() => void save()}>
          Save
        </button>
        <button
          style={buttonStyle}
          disabled={busy}
          onClick={() => okToLeave() && startNew()}
        >
          New
        </button>
      </div>
      <div style={{ display: "flex", gap: 6 }}>
        <button style={buttonStyle} disabled={busy} onClick={exportWorld}>
          Export
        </button>
        <button
          style={buttonStyle}
          disabled={busy}
          onClick={() => okToLeave() && fileInput.current?.click()}
        >
          Import
        </button>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          aria-label="Import world file"
          style={{ display: "none" }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = ""; // lets the same file be chosen again
            if (file) void importFile(file);
          }}
        />
      </div>

      {error && (
        <span role="alert" style={{ fontSize: 12, color: "#ff9a9a" }}>
          {error}
        </span>
      )}

      {savedWorlds.length > 0 && (
        <ul
          aria-label="Saved worlds"
          style={{
            listStyle: "none",
            margin: 0,
            padding: 0,
            display: "flex",
            flexDirection: "column",
            gap: 4,
          }}
        >
          {savedWorlds.map((saved) => (
            <li key={saved.id} style={{ display: "flex", gap: 4 }}>
              <button
                disabled={busy}
                aria-current={saved.id === world.id}
                title={`Saved ${new Date(saved.updatedAt).toLocaleString()}`}
                onClick={() => okToLeave() && void open(saved.id)}
                style={{
                  ...buttonStyle,
                  minWidth: 0,
                  textAlign: "left",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                  background: saved.id === world.id ? "#3a4a7e" : "#2a2a3e",
                }}
              >
                {saved.name}
              </button>
              <button
                disabled={busy}
                aria-label={`Delete ${saved.name}`}
                onClick={() =>
                  window.confirm(`Delete "${saved.name}" from this browser?`) &&
                  void remove(saved.id)
                }
                style={{ ...buttonStyle, flex: "none", background: "#2a2a3e" }}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
