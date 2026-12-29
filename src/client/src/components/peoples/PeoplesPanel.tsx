import { useState, type CSSProperties } from "react";
import alea from "../../../alea";
import { createNamer, paletteColor, stateName } from "../../engine/names";
import { generatePeoples } from "../../engine/peoples";
import { useEditorStore, type Tool } from "../../hooks/useEditorStore";
import { useMapStore } from "../../hooks/useMapStore";
import { useWorldState, useWorldStore } from "../../hooks/useWorldStore";
import { peoplesToEffects } from "../../world/setup";
import type { Culture, Effect, Faction } from "../../world/types";

const field: CSSProperties = {
  background: "#2a2a3e",
  border: "1px solid #444",
  color: "#e0e0e0",
  borderRadius: 4,
  padding: "4px 8px",
  fontSize: 13,
  minWidth: 0,
};
const button: CSSProperties = { ...field, flex: 1, background: "#3a3a5e", cursor: "pointer" };
const row: CSSProperties = { display: "flex", gap: 6, alignItems: "center" };
const column: CSSProperties = { display: "flex", flexDirection: "column", gap: 8 };
const heading: CSSProperties = { fontSize: 14, textTransform: "uppercase", letterSpacing: 1 };
const hint: CSSProperties = { fontSize: 12, opacity: 0.7 };

const randomSeed = () => Math.floor(Math.random() * 1e9);

export default function PeoplesPanel() {
  const layer = useEditorStore((s) => s.layer);
  const canUndo = useWorldStore((s) => s.past.length > 0);
  const canRedo = useWorldStore((s) => s.future.length > 0);
  const { undo, redo } = useWorldStore.getState();

  return (
    <aside
      aria-label="Peoples"
      style={{
        width: 270,
        background: "#1e1e34",
        borderLeft: "1px solid #2a2a3e",
        padding: 16,
        display: "flex",
        flexDirection: "column",
        gap: 20,
        overflowY: "auto",
        flexShrink: 0,
      }}
    >
      <GenerateSection />
      <div style={row}>
        <button style={button} disabled={!canUndo} onClick={undo} title="Ctrl+Z">
          Undo
        </button>
        <button style={button} disabled={!canRedo} onClick={redo} title="Ctrl+Shift+Z">
          Redo
        </button>
      </div>
      {layer === "terrain" ? (
        <p style={hint}>Choose the Cultures or States layer above the map to edit it.</p>
      ) : (
        <LayerEditor key={layer} layer={layer} />
      )}
    </aside>
  );
}

function GenerateSection() {
  const [cultures, setCultures] = useState(5);
  const [states, setStates] = useState(8);
  const mapData = useMapStore((s) => s.mapData);
  const upToDate = useMapStore((s) => s.mapParams === s.params);
  const populated = useWorldStore((s) => s.world.events.some((e) => e.source === "setup"));
  const { replaceSetup } = useWorldStore.getState();
  const hasLand = !!mapData && mapData.regionMap.regions.length > 0;

  const generate = () => {
    if (!mapData) return;
    const peoples = generatePeoples(mapData.regionMap, { seed: randomSeed(), cultures, states });
    replaceSetup(peoplesToEffects(peoples));
    const { layer, setLayer, select } = useEditorStore.getState();
    if (layer === "terrain") setLayer("states");
    else select(null);
  };

  return (
    <section style={column}>
      <h3 style={heading}>Peoples</h3>
      <div style={row}>
        <CountField label="Cultures" value={cultures} max={20} onChange={setCultures} />
        <CountField label="States" value={states} max={40} onChange={setStates} />
      </div>
      <div style={row}>
        <button style={button} disabled={!upToDate || !hasLand} onClick={generate}>
          {populated ? "Replace all" : "Generate"}
        </button>
        {populated && (
          <button style={button} onClick={() => replaceSetup([])}>
            Clear all
          </button>
        )}
      </div>
      {populated && <p style={hint}>Replacing or clearing removes your edits. You can undo it.</p>}
      {upToDate && !hasLand && <p style={hint}>This map has no land to settle.</p>}
    </section>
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
    <label style={{ ...column, gap: 2, flex: 1, fontSize: 12, minWidth: 0 }}>
      {label}
      <input
        type="number"
        min={0}
        max={max}
        value={value}
        onChange={(e) =>
          onChange(Math.max(0, Math.min(max, Math.floor(e.target.valueAsNumber) || 0)))
        }
        style={{ ...field, width: "100%" }}
      />
    </label>
  );
}

function LayerEditor({ layer }: { layer: "cultures" | "states" }) {
  const state = useWorldState();
  const { selectedId, tool } = useEditorStore();
  const { select, setTool } = useEditorStore.getState();
  const { editSetup } = useWorldStore.getState();
  const upToDate = useMapStore((s) => s.mapParams === s.params);

  const isCultures = layer === "cultures";
  const items: (Culture | Faction)[] = isCultures
    ? [...state.cultures.values()]
    : [...state.factions.values()].filter((f) => f.kind === "state");
  const holderOf = isCultures ? state.regionCulture : state.regionOwner;
  const counts = new Map<string, number>();
  for (const id of holderOf.values()) counts.set(id, (counts.get(id) ?? 0) + 1);
  const selected = items.find((item) => item.id === selectedId);

  const add = () => {
    const rng = alea(randomSeed());
    const id = crypto.randomUUID();
    const color = paletteColor(items.length, rng());
    if (isCultures) {
      const language = randomSeed();
      const name = createNamer(language, rng)();
      editSetup([{ type: "culture_created", cultureId: id, name, color, language }]);
    } else {
      const culture = [...state.cultures.values()][0];
      const root = createNamer(culture?.language ?? randomSeed(), rng)();
      editSetup([
        {
          type: "faction_created",
          factionId: id,
          kind: "state",
          color,
          cultureId: culture?.id ?? null,
          name: stateName(root, rng),
          description: "",
          goals: [],
        },
      ]);
    }
    select(id);
    setTool("paint");
  };

  const tools: { value: Tool; label: string; disabled?: boolean }[] = [
    { value: "select", label: "Select" },
    { value: "paint", label: "Paint", disabled: !selected },
    { value: "erase", label: "Erase" },
    ...(isCultures
      ? []
      : [{ value: "capital" as const, label: "Capital", disabled: !selected }]),
  ];
  const hints: Record<Tool, string> = {
    select: `Click the map to pick a ${isCultures ? "culture" : "state"}. Drag to move around.`,
    paint: selected
      ? `Drag over land to give it to ${selected.name || "this one"}. Shift-drag to move around.`
      : "Pick one from the list to paint with.",
    erase: `Drag over land to leave it ${isCultures ? "uninhabited" : "unclaimed"}. Shift-drag to move around.`,
    capital: selected
      ? "Click the capital's new location."
      : "Pick a state from the list to place its capital.",
  };

  return (
    <>
      <section style={column}>
        <div role="group" aria-label="Tool" style={{ ...row, gap: 4 }}>
          {tools.map(({ value, label, disabled }) => (
            <button
              key={value}
              disabled={disabled}
              aria-pressed={tool === value}
              onClick={() => setTool(value)}
              style={{
                ...button,
                padding: "4px 2px",
                fontSize: 12,
                opacity: disabled ? 0.4 : 1,
                background: tool === value ? "#3a4a7e" : "#2a2a3e",
                borderColor: tool === value ? "#6c8cf5" : "#444",
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <p style={hint}>{hints[tool]}</p>
      </section>

      {selected && (
        <SelectedEditor
          key={selected.id}
          item={selected}
          cultures={[...state.cultures.values()]}
        />
      )}

      <section style={column}>
        <h3 style={heading}>{isCultures ? "Cultures" : "States"}</h3>
        <ul style={{ ...column, gap: 4, listStyle: "none" }}>
          {items.map((item) => (
            <li key={item.id}>
              <button
                aria-current={item === selected}
                onClick={() => select(item.id)}
                style={{
                  ...button,
                  ...row,
                  width: "100%",
                  textAlign: "left",
                  background: item === selected ? "#3a4a7e" : "#2a2a3e",
                }}
              >
                <span
                  style={{
                    width: 12,
                    height: 12,
                    borderRadius: 2,
                    background: item.color,
                    flexShrink: 0,
                  }}
                />
                <span
                  style={{
                    flex: 1,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {item.name || "(unnamed)"}
                </span>
                <span title="Regions held" style={{ opacity: 0.6 }}>
                  {counts.get(item.id) ?? 0}
                </span>
              </button>
            </li>
          ))}
        </ul>
        <button style={button} disabled={!upToDate} onClick={add}>
          {isCultures ? "Add culture" : "Add state"}
        </button>
      </section>
    </>
  );
}

function SelectedEditor({ item, cultures }: { item: Culture | Faction; cultures: Culture[] }) {
  const { editSetup } = useWorldStore.getState();
  const isFaction = "kind" in item;
  const update = (changes: { name?: string; color?: string }): Effect =>
    isFaction
      ? { type: "faction_updated", factionId: item.id, ...changes }
      : { type: "culture_updated", cultureId: item.id, ...changes };

  const randomName = () => {
    const rng = alea(randomSeed());
    const culture = isFaction ? cultures.find((c) => c.id === item.cultureId) : item;
    const root = createNamer(culture?.language ?? randomSeed(), rng)();
    editSetup([update({ name: isFaction ? stateName(root, rng) : root })]);
  };

  const remove = () => {
    editSetup([
      isFaction
        ? { type: "faction_ended", factionId: item.id }
        : { type: "culture_ended", cultureId: item.id },
    ]);
    useEditorStore.getState().select(null);
    useEditorStore.getState().setTool("select");
  };

  return (
    <section style={column} aria-label="Selected">
      <div style={row}>
        <input
          type="color"
          aria-label="Color"
          value={item.color}
          onChange={(e) => editSetup([update({ color: e.target.value })], `color:${item.id}`)}
          style={{ width: 32, height: 28, padding: 0, border: "none", background: "none" }}
        />
        <input
          aria-label="Name"
          value={item.name}
          onChange={(e) => editSetup([update({ name: e.target.value })], `name:${item.id}`)}
          style={{ ...field, flex: 1 }}
        />
      </div>
      {isFaction && (
        <label style={{ ...row, fontSize: 12 }}>
          Culture
          <select
            value={item.cultureId ?? ""}
            onChange={(e) =>
              editSetup([
                {
                  type: "faction_updated",
                  factionId: item.id,
                  cultureId: e.target.value || null,
                },
              ])
            }
            style={{ ...field, flex: 1 }}
          >
            <option value="">None</option>
            {cultures.map((culture) => (
              <option key={culture.id} value={culture.id}>
                {culture.name || "(unnamed)"}
              </option>
            ))}
          </select>
        </label>
      )}
      {isFaction && item.capital === null && <p style={hint}>No capital yet.</p>}
      <div style={row}>
        <button style={button} onClick={randomName}>
          Random name
        </button>
        <button style={button} onClick={remove}>
          Delete
        </button>
      </div>
    </section>
  );
}
