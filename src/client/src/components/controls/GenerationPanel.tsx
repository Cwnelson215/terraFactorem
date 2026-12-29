import { useMapStore } from "../../hooks/useMapStore";

function Slider({
  label,
  value,
  min,
  max,
  step,
  format,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
  onChange: (v: number) => void;
}) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 2 }}>
      <span style={{ fontSize: 12, display: "flex", justifyContent: "space-between" }}>
        <span>{label}</span>
        <span style={{ opacity: 0.7 }}>{format(value)}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        style={{ width: "100%" }}
      />
    </label>
  );
}

function formatLatitude(v: number): string {
  return v === 0 ? "Equator" : `${Math.abs(v)}°${v > 0 ? "N" : "S"}`;
}

export default function GenerationPanel() {
  const params = useMapStore((s) => s.params);
  const setParams = useMapStore((s) => s.setParams);
  const randomizeSeed = useMapStore((s) => s.randomizeSeed);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <h3 style={{ margin: 0, fontSize: 14, textTransform: "uppercase", letterSpacing: 1 }}>
        Generation
      </h3>

      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <label style={{ fontSize: 12 }}>Seed</label>
          <input
            type="number"
            value={params.seed}
            onChange={(e) => setParams({ seed: parseInt(e.target.value) || 0 })}
            style={{
              flex: 1,
              background: "#2a2a3e",
              border: "1px solid #444",
              color: "#e0e0e0",
              borderRadius: 4,
              padding: "4px 8px",
              fontSize: 13,
            }}
          />
        </div>
        <button
          onClick={randomizeSeed}
          style={{
            background: "#3a3a5e",
            border: "1px solid #555",
            color: "#e0e0e0",
            borderRadius: 4,
            padding: "4px 10px",
            cursor: "pointer",
            fontSize: 13,
            width: "100%",
          }}
        >
          Random
        </button>
      </div>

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
        label="Tectonic plates"
        value={params.plates}
        min={3}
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

      <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
        <input
          type="checkbox"
          checked={params.oceanEdges}
          onChange={(e) => setParams({ oceanEdges: e.target.checked })}
        />
        Ocean on all sides
      </label>
    </div>
  );
}
