import GenerationPanel from "../controls/GenerationPanel";
import MapTypeSelector from "../controls/MapTypeSelector";
import { useTerrainLocked } from "../../hooks/useWorldStore";
import WorldPanel from "../world/WorldPanel";

export default function Sidebar() {
  const locked = useTerrainLocked();

  return (
    <aside
      style={{
        width: 260,
        background: "#1e1e34",
        borderRight: "1px solid #2a2a3e",
        padding: 16,
        display: "flex",
        flexDirection: "column",
        gap: 20,
        overflowY: "auto",
        flexShrink: 0,
      }}
    >
      <WorldPanel />
      <fieldset
        disabled={locked}
        style={{
          border: "none",
          display: "flex",
          flexDirection: "column",
          gap: 20,
          minWidth: 0,
        }}
      >
        {locked && (
          <p style={{ fontSize: 12, opacity: 0.7 }}>
            Terrain is locked because cultures and states are placed on it. Clear them to
            change it.
          </p>
        )}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 20,
            opacity: locked ? 0.4 : 1,
          }}
        >
          <MapTypeSelector />
          <GenerationPanel />
        </div>
      </fieldset>
    </aside>
  );
}
