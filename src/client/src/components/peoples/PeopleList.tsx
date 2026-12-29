import alea from "../../../alea";
import { createNamer, paletteColor, stateName } from "../../engine/names";
import { useEditorStore } from "../../hooks/useEditorStore";
import { useMapStore } from "../../hooks/useMapStore";
import { usePeoples } from "../../hooks/usePeoples";
import { useWorldStore } from "../../hooks/useWorldStore";
import Swatch from "./Swatch";

const randomSeed = () => Math.floor(Math.random() * 1e9);

export default function PeopleList() {
  const { isCultures, items, selected } = usePeoples();
  const { select } = useEditorStore.getState();
  const most = Math.max(1, ...items.map(({ regions }) => regions));
  const title = isCultures ? "Cultures" : "States";

  return (
    <section className="people" aria-label={title}>
      <header>
        <h2>{title}</h2>
        <AddButton />
      </header>
      {items.length === 0 && (
        <p className="hint">
          No {title.toLowerCase()} yet. Generate them, or add one and paint its land.
        </p>
      )}
      <ul>
        {items.map(({ item, pattern, regions }) => (
          <li key={item.id}>
            <button
              type="button"
              className="item"
              aria-current={item === selected?.item}
              onClick={() => select(item.id)}
              style={{ "--share": regions / most } as React.CSSProperties}
            >
              <Swatch color={item.color} pattern={pattern} />
              <span className="item-name">{item.name || "(unnamed)"}</span>
              <span className="item-count" title="Regions held">
                {regions}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function AddButton() {
  const { isCultures, items, cultures } = usePeoples();
  const upToDate = useMapStore((s) => s.mapParams === s.params);

  const add = () => {
    const { editSetup } = useWorldStore.getState();
    const { select, setTool } = useEditorStore.getState();
    const rng = alea(randomSeed());
    const id = crypto.randomUUID();
    const color = paletteColor(items.length, rng());
    if (isCultures) {
      const language = randomSeed();
      const name = createNamer(language, rng)();
      editSetup([{ type: "culture_created", cultureId: id, name, color, language }]);
    } else {
      const culture = cultures[0];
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

  return (
    <button type="button" className="btn" disabled={!upToDate} onClick={add}>
      {isCultures ? "Add culture" : "Add state"}
    </button>
  );
}
