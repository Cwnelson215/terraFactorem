import { DEFAULT_PARAMS, LAND_SHARES, type MapType } from "../../engine/types";
import { useMapStore } from "../../hooks/useMapStore";
import { useTerrainLocked } from "../../hooks/useWorldStore";
import Choice from "../layout/Choice";
import { ClearPeoples } from "../peoples/GeneratePeoples";

const MAP_TYPES: { value: MapType; label: string }[] = [
  { value: "continent", label: "Continent" },
  { value: "archipelago", label: "Archipelago" },
  { value: "pangaea", label: "Pangaea" },
];

function Slider(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
  onChange: (v: number) => void;
}) {
  const { label, value, min, max, step, format, onChange } = props;
  return (
    <label className="slider">
      <span>{label}</span>
      <output>{format(value)}</output>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
    </label>
  );
}

/** Real plates are thousands of km across, so a smaller map only spans a few. */
function platesFor(sizeKm: number): number {
  return Math.max(2, Math.round((DEFAULT_PARAMS.plates * sizeKm) / DEFAULT_PARAMS.sizeKm));
}

function formatLatitude(v: number): string {
  return v === 0 ? "Equator" : `${Math.abs(v)}°${v > 0 ? "N" : "S"}`;
}

export default function TerrainPanel() {
  const params = useMapStore((s) => s.params);
  const setParams = useMapStore((s) => s.setParams);
  const randomizeSeed = useMapStore((s) => s.randomizeSeed);
  const locked = useTerrainLocked();

  return (
    <section className="terrain" aria-label="Terrain">
      {locked && (
        <div className="locked">
          <p className="hint">
            Terrain is locked because cultures and states are placed on it. Clear them to change
            it. You can undo that.
          </p>
          <ClearPeoples />
        </div>
      )}
      <fieldset disabled={locked}>
        <div className="terrain-basics">
          <Choice
            label="Map type"
            options={MAP_TYPES}
            value={params.mapType}
            onChange={(mapType) => setParams({ mapType, landShare: LAND_SHARES[mapType] })}
          />
          <div className="row">
            <input
              className="field"
              type="number"
              aria-label="Seed"
              value={params.seed}
              onChange={(e) => setParams({ seed: parseInt(e.target.value) || 0 })}
            />
            <button type="button" className="btn" onClick={randomizeSeed}>
              Random seed
            </button>
          </div>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={params.oceanEdges}
              onChange={(e) => setParams({ oceanEdges: e.target.checked })}
            />
            Ocean on all sides
          </label>
        </div>
        <div className="sliders">
          <Slider
            label="Land"
            value={Math.round(params.landShare * 100)}
            min={10}
            max={80}
            step={1}
            format={(v) => `${v}%`}
            onChange={(v) => setParams({ landShare: v / 100 })}
          />
          <Slider
            label="Map size"
            value={params.sizeKm}
            min={1000}
            max={6000}
            step={500}
            format={(v) => `${v.toLocaleString()} km`}
            onChange={(v) => setParams({ sizeKm: v, plates: platesFor(v) })}
          />
          <Slider
            label="Tectonic plates"
            value={params.plates}
            min={2}
            max={24}
            step={1}
            format={String}
            onChange={(v) => setParams({ plates: v })}
          />
          <Slider
            label="Erosion"
            value={params.erosion}
            min={0.3}
            max={3}
            step={0.1}
            format={(v) => `${v}x`}
            onChange={(v) => setParams({ erosion: v })}
          />
          <Slider
            label="Latitude"
            value={params.latitude}
            min={-60}
            max={60}
            step={5}
            format={formatLatitude}
            onChange={(v) => setParams({ latitude: v })}
          />
          <Slider
            label="Temperature"
            value={params.temperature}
            min={-10}
            max={10}
            step={1}
            format={(v) => `${v > 0 ? "+" : ""}${v}°C`}
            onChange={(v) => setParams({ temperature: v })}
          />
          <Slider
            label="Rainfall"
            value={params.rainfall}
            min={0.3}
            max={2}
            step={0.1}
            format={(v) => `${v}x`}
            onChange={(v) => setParams({ rainfall: v })}
          />
        </div>
      </fieldset>
    </section>
  );
}
