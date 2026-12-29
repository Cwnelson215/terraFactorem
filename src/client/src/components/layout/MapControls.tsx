import { useEditorStore, type MapLayer } from "../../hooks/useEditorStore";
import { useMapStore } from "../../hooks/useMapStore";
import Choice from "./Choice";

const LAYERS: { value: MapLayer; label: string }[] = [
  { value: "terrain", label: "Terrain" },
  { value: "cultures", label: "Cultures" },
  { value: "states", label: "States" },
];

export function LayerSwitch() {
  const layer = useEditorStore((s) => s.layer);
  const setLayer = useEditorStore((s) => s.setLayer);
  return <Choice label="Map layer" options={LAYERS} value={layer} onChange={setLayer} />;
}

const VIEWS = [
  { value: "2d", label: "2D" },
  { value: "3d", label: "3D" },
] as const;

export function ViewSwitch() {
  const viewMode = useMapStore((s) => s.viewMode);
  const setViewMode = useMapStore((s) => s.setViewMode);
  return <Choice label="View" options={VIEWS} value={viewMode} onChange={setViewMode} />;
}
