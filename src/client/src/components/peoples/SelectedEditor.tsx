import alea from "../../../alea";
import { createNamer, stateName } from "../../engine/names";
import { useEditorStore } from "../../hooks/useEditorStore";
import { usePeoples } from "../../hooks/usePeoples";
import { useWorldStore } from "../../hooks/useWorldStore";
import type { Effect } from "../../world/types";

/** Details of the selected culture or state. `empty` shows when there is none. */
export default function SelectedEditor({ empty = null }: { empty?: React.ReactNode }) {
  const { isCultures, selected, cultures } = usePeoples();
  if (!selected) return empty;
  const { item, regions } = selected;
  const { editSetup } = useWorldStore.getState();
  const isFaction = "kind" in item;
  const update = (changes: { name?: string; color?: string }): Effect =>
    isFaction
      ? { type: "faction_updated", factionId: item.id, ...changes }
      : { type: "culture_updated", cultureId: item.id, ...changes };

  const randomName = () => {
    const seed = () => Math.floor(Math.random() * 1e9);
    const rng = alea(seed());
    const culture = isFaction ? cultures.find((c) => c.id === item.cultureId) : item;
    const root = createNamer(culture?.language ?? seed(), rng)();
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
    <section
      className="selected"
      aria-label="Selected"
      style={{ "--color": item.color } as React.CSSProperties}
    >
      <header>
        <h2>{item.name || "(unnamed)"}</h2>
        <p>
          {isCultures ? "A culture" : "A state"} of {regions} {regions === 1 ? "region" : "regions"}
          {isFaction && item.capital === null && ", with no capital yet"}
        </p>
      </header>
      <div className="name-row">
        <input
          type="color"
          aria-label="Color"
          value={item.color}
          onChange={(e) => editSetup([update({ color: e.target.value })], `color:${item.id}`)}
        />
        <input
          className="field"
          aria-label="Name"
          value={item.name}
          onChange={(e) => editSetup([update({ name: e.target.value })], `name:${item.id}`)}
        />
      </div>
      {isFaction && (
        <label className="culture-row">
          <span>Culture</span>
          <select
            className="field"
            value={item.cultureId ?? ""}
            onChange={(e) =>
              editSetup([
                { type: "faction_updated", factionId: item.id, cultureId: e.target.value || null },
              ])
            }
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
      <div className="row">
        <button type="button" className="btn" onClick={randomName}>
          Random name
        </button>
        <button type="button" className="btn" onClick={remove}>
          Delete
        </button>
      </div>
    </section>
  );
}
