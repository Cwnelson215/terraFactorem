import { generatePeoples } from "../../engine/peoples";
import { useEditorStore } from "../../hooks/useEditorStore";
import { useMapStore } from "../../hooks/useMapStore";
import { useWorldStore } from "../../hooks/useWorldStore";
import { peoplesToEffects } from "../../world/setup";

const usePopulated = () =>
  useWorldStore((s) => s.world.events.some((e) => e.source === "setup"));

export default function GeneratePeoples() {
  const { cultures, states } = useEditorStore((s) => s.counts);
  const { setCounts, select } = useEditorStore.getState();
  const mapData = useMapStore((s) => s.mapData);
  const upToDate = useMapStore((s) => s.mapParams === s.params);
  const populated = usePopulated();
  const hasLand = !!mapData && mapData.regionMap.regions.length > 0;

  const generate = () => {
    if (!mapData) return;
    const seed = Math.floor(Math.random() * 1e9);
    const peoples = generatePeoples(mapData.regionMap, { seed, cultures, states });
    useWorldStore.getState().replaceSetup(peoplesToEffects(peoples));
    select(null);
  };

  return (
    <section className="generate" aria-label="Generate peoples">
      <CountField
        label="Cultures"
        value={cultures}
        max={20}
        onChange={(value) => setCounts({ cultures: value })}
      />
      <CountField
        label="States"
        value={states}
        max={40}
        onChange={(value) => setCounts({ states: value })}
      />
      <button
        type="button"
        className={populated ? "btn" : "btn primary"}
        disabled={!upToDate || !hasLand}
        title={populated ? "Removes your edits. You can undo it." : undefined}
        onClick={generate}
      >
        {populated ? "Replace all" : "Generate"}
      </button>
      <ClearPeoples />
      {upToDate && !hasLand && <p className="hint">This map has no land to settle.</p>}
    </section>
  );
}

export function ClearPeoples() {
  const populated = usePopulated();
  if (!populated) return null;
  return (
    <button
      type="button"
      className="btn"
      title="Removes every culture and state. You can undo it."
      onClick={() => useWorldStore.getState().replaceSetup([])}
    >
      Clear all
    </button>
  );
}

function CountField(props: {
  label: string;
  value: number;
  max: number;
  onChange: (value: number) => void;
}) {
  const { label, value, max, onChange } = props;
  return (
    <label className="count">
      {label}
      <input
        className="field"
        type="number"
        min={0}
        max={max}
        value={value}
        onChange={(e) =>
          onChange(Math.max(0, Math.min(max, Math.floor(e.target.valueAsNumber) || 0)))
        }
      />
    </label>
  );
}
