import type { Culture, Faction } from "../world/types";
import { useEditorStore } from "./useEditorStore";
import { useWorldState } from "./useWorldStore";

/** The cultures or states on the current layer, and which is selected. */
export function usePeoples() {
  const layer = useEditorStore((s) => s.layer);
  const selectedId = useEditorStore((s) => s.selectedId);
  const state = useWorldState();
  const isCultures = layer === "cultures";
  // Everything the map colors, in the same order, so patterns match between the two
  const all: (Culture | Faction)[] = [...(isCultures ? state.cultures : state.factions).values()];
  const counts = new Map<string, number>();
  for (const id of (isCultures ? state.regionCulture : state.regionOwner).values()) {
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const items = all.flatMap((item, index) =>
    "kind" in item && item.kind !== "state"
      ? []
      : [{ item, pattern: index, regions: counts.get(item.id) ?? 0 }]
  );
  return {
    isCultures,
    items,
    cultures: [...state.cultures.values()],
    selected: items.find(({ item }) => item.id === selectedId),
  };
}
