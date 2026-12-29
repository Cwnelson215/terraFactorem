import { create } from "zustand";
import type { GenerationParams, MapData } from "../engine/types";
import { DEFAULT_PARAMS } from "../engine/types";

type ViewMode = "2d" | "3d";

interface MapStore {
  params: GenerationParams;
  /** The last finished map. */
  mapData: MapData | null;
  /** The settings mapData was made from; behind `params` while waiting to regenerate. */
  mapParams: GenerationParams | null;
  error: string | null;
  viewMode: ViewMode;
  setParams: (update: Partial<GenerationParams>) => void;
  setViewMode: (mode: ViewMode) => void;
  generate: () => void;
  randomizeSeed: () => void;
}

let worker: Worker | null = null;

export const useMapStore = create<MapStore>((set, get) => ({
  params: DEFAULT_PARAMS,
  mapData: null,
  mapParams: null,
  error: null,
  viewMode: "2d",

  setParams: (update) => {
    set((state) => {
      const params = { ...state.params, ...update };
      // Keep the same object if nothing changed, so the map isn't made again
      return sameParams(params, state.params) ? state : { params };
    });
  },

  setViewMode: (mode) => set({ viewMode: mode }),

  generate: () => {
    const { params, mapParams } = get();
    // Only the newest settings matter, so drop any map still being made
    worker?.terminate();
    worker = null;
    if (mapParams === params) return;

    const current = new Worker(new URL("../engine/mapWorker.ts", import.meta.url), {
      type: "module",
    });
    worker = current;
    set({ error: null });
    current.onmessage = ({ data }: MessageEvent<MapData>) => {
      current.terminate();
      set({ mapData: data, mapParams: params });
    };
    current.onerror = (event) => {
      current.terminate();
      set({ error: event.message || "The map couldn't be generated" });
    };
    current.postMessage(params);
  },

  randomizeSeed: () => {
    const seed = Math.floor(Math.random() * 999999);
    set((state) => ({ params: { ...state.params, seed } }));
  },
}));

/** Whether the map on screen is out of date and a new one is on its way. */
export function useMapPending(): boolean {
  return useMapStore((s) => s.mapParams !== s.params);
}

export function sameParams(a: GenerationParams, b: GenerationParams): boolean {
  return (Object.keys(a) as (keyof GenerationParams)[]).every((key) => a[key] === b[key]);
}
