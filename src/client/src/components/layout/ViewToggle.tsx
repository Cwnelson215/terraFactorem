import type { CSSProperties } from "react";
import { useEditorStore, type MapLayer } from "../../hooks/useEditorStore";
import { useMapStore } from "../../hooks/useMapStore";

const LAYERS: { value: MapLayer; label: string }[] = [
  { value: "terrain", label: "Terrain" },
  { value: "cultures", label: "Cultures" },
  { value: "states", label: "States" },
];

function toggleStyle(active: boolean): CSSProperties {
  return {
    padding: "4px 14px",
    fontSize: 13,
    border: "1px solid",
    borderColor: active ? "#6c8cf5" : "#444",
    background: active ? "#3a4a7e" : "#2a2a3e",
    color: "#e0e0e0",
    borderRadius: 4,
    cursor: "pointer",
  };
}

export default function ViewToggle() {
  const viewMode = useMapStore((s) => s.viewMode);
  const setViewMode = useMapStore((s) => s.setViewMode);
  const layer = useEditorStore((s) => s.layer);
  const setLayer = useEditorStore((s) => s.setLayer);

  return (
    <div style={{ display: "flex", gap: 4, padding: "8px 16px" }}>
      {(["2d", "3d"] as const).map((mode) => (
        <button
          key={mode}
          aria-pressed={viewMode === mode}
          onClick={() => setViewMode(mode)}
          style={{ ...toggleStyle(viewMode === mode), textTransform: "uppercase" }}
        >
          {mode}
        </button>
      ))}
      <div role="group" aria-label="Map layer" style={{ display: "flex", gap: 4, marginLeft: 16 }}>
        {LAYERS.map(({ value, label }) => (
          <button
            key={value}
            aria-pressed={layer === value}
            onClick={() => setLayer(value)}
            style={toggleStyle(layer === value)}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
