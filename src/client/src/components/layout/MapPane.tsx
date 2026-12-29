import { useMapStore } from "../../hooks/useMapStore";
import Canvas2DView, { type Insets } from "../map2d/Canvas2DView";

export default function MapPane({ insets }: { insets?: Insets }) {
  const viewMode = useMapStore((s) => s.viewMode);
  return (
    <div className="map">
      {viewMode === "2d" ? (
        <Canvas2DView insets={insets} />
      ) : (
        <p className="map-status">3D view coming soon</p>
      )}
    </div>
  );
}
