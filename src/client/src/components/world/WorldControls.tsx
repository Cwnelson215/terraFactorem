import { useRef, useState } from "react";
import { currentWorld, useHasUnsavedChanges, useWorldStore } from "../../hooks/useWorldStore";
import { serializeWorld } from "../../world/parseWorld";
import AccountButton from "../account/AccountButton";
import SettingsButton from "../settings/SettingsButton";
import OpenWorldDialog from "./OpenWorldDialog";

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

/** The world's name, to edit in place. `lines` lets long names wrap. */
export function WorldName({ lines = 1 }: { lines?: number }) {
  const name = useWorldStore((s) => s.world.name);
  const busy = useWorldStore((s) => s.busy);
  const rename = useWorldStore((s) => s.rename);
  const shared = {
    className: "world-name",
    "aria-label": "World name",
    value: name,
    disabled: busy,
  };
  return lines === 1 ? (
    <input {...shared} onChange={(e) => rename(e.target.value)} />
  ) : (
    <textarea
      {...shared}
      rows={lines}
      onChange={(e) => rename(e.target.value.replace(/\n/g, " "))}
    />
  );
}

export function SaveStatus() {
  const stored = useWorldStore((s) => s.stored);
  const error = useWorldStore((s) => s.error);
  const unsaved = useHasUnsavedChanges();
  if (error) {
    return (
      <span role="alert" className="error">
        {error}
      </span>
    );
  }
  return (
    <span role="status" className="hint">
      {!stored
        ? "Not saved yet"
        : unsaved
          ? "Unsaved changes"
          : stored === "account"
            ? "Saved to your account"
            : "Saved in this browser"}
    </span>
  );
}

export function WorldActions() {
  const busy = useWorldStore((s) => s.busy);
  const { startNew, save, importFile } = useWorldStore.getState();
  const unsaved = useHasUnsavedChanges();
  const fileInput = useRef<HTMLInputElement>(null);
  const [opening, setOpening] = useState(false);

  const okToLeave = () =>
    !unsaved ||
    window.confirm(`Discard unsaved changes to "${useWorldStore.getState().world.name}"?`);

  return (
    <div className="actions">
      <button type="button" className="btn primary" disabled={busy} onClick={() => void save()}>
        Save
      </button>
      <button
        type="button"
        className="btn"
        disabled={busy}
        onClick={() => okToLeave() && startNew()}
      >
        New
      </button>
      <button type="button" className="btn" disabled={busy} onClick={() => setOpening(true)}>
        Open
      </button>
      <button
        type="button"
        className="btn"
        disabled={busy}
        onClick={() => okToLeave() && fileInput.current?.click()}
      >
        Import
      </button>
      <button type="button" className="btn" disabled={busy} onClick={exportWorld}>
        Export
      </button>
      <SettingsButton />
      <AccountButton />
      <input
        ref={fileInput}
        type="file"
        accept=".json,application/json"
        aria-label="Import world file"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ""; // lets the same file be chosen again
          if (file) void importFile(file);
        }}
      />
      {opening && <OpenWorldDialog okToLeave={okToLeave} onClose={() => setOpening(false)} />}
    </div>
  );
}
