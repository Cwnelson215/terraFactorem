import { create } from "zustand";

export type MapLayer = "terrain" | "cultures" | "states";
export type Tool = "select" | "paint" | "erase" | "capital";

/** What the map is showing and what clicking it does. Never saved. */
interface EditorStore {
  layer: MapLayer;
  tool: Tool;
  /** A culture or state, depending on the layer. May have since been deleted. */
  selectedId: string | null;
  /** How many of each to generate. */
  counts: { cultures: number; states: number };
  setCounts: (counts: Partial<EditorStore["counts"]>) => void;
  setLayer: (layer: MapLayer) => void;
  setTool: (tool: Tool) => void;
  select: (id: string | null) => void;
}

export const useEditorStore = create<EditorStore>((set) => ({
  layer: "terrain",
  tool: "select",
  selectedId: null,
  counts: { cultures: 5, states: 8 },
  setCounts: (counts) => set((s) => ({ counts: { ...s.counts, ...counts } })),
  setLayer: (layer) => set({ layer, tool: "select", selectedId: null }),
  setTool: (tool) => set({ tool }),
  select: (selectedId) => set({ selectedId }),
}));
