import { create } from "zustand";
import { DEFAULT_PARAMS } from "../engine/types";
import { ApiError } from "../account/api";
import * as cloud from "../account/cloudWorlds";
import { createWorld } from "../world/createWorld";
import { parseWorldFile } from "../world/parseWorld";
import * as storage from "../world/storage";
import { replayEvents } from "../world/replay";
import { amendSetup, replaceSetup } from "../world/setup";
import type { Effect, World, WorldEvent, WorldState } from "../world/types";
import { useAccountStore } from "./useAccountStore";
import { sameParams, useMapStore } from "./useMapStore";

/** Signed-in users save to their account, and everyone else to this browser. */
export type Place = "browser" | "account";
export type SavedWorld = storage.WorldSummary & { place: Place };

function savingPlace(): Place {
  return useAccountStore.getState().user ? "account" : "browser";
}

/**
 * The open world. Live terrain settings stay in useMapStore; `world.terrain`
 * is what was last saved or opened, which is how terrain edits are noticed.
 */
interface WorldStore {
  world: World;
  /** `world` as last saved, opened, or started. */
  baseline: World;
  /** Where this world is saved, or null if it isn't. */
  stored: Place | null;
  savedWorlds: SavedWorld[];
  /** Event lists to go back or forward to. */
  past: WorldEvent[][];
  future: WorldEvent[][];
  busy: boolean;
  error: string | null;
  rename: (name: string) => void;
  /**
   * Edit the starting world. Consecutive edits with the same `group`, such as
   * one brush stroke, undo together.
   */
  editSetup: (changes: Effect[], group?: string) => void;
  replaceSetup: (effects: Effect[]) => void;
  undo: () => void;
  redo: () => void;
  refreshList: () => Promise<void>;
  startNew: () => void;
  save: () => Promise<void>;
  open: (saved: SavedWorld) => Promise<void>;
  remove: (saved: SavedWorld) => Promise<void>;
  importFile: (file: File) => Promise<void>;
  /** Forget the account's worlds once it's signed out. `keepOpen` leaves the map as it is. */
  leaveAccount: (keepOpen: boolean) => void;
}

const MAX_UNDO = 100;

const firstWorld = createWorld(DEFAULT_PARAMS);

export const useWorldStore = create<WorldStore>((set, get) => {
  /** Run one storage action at a time, showing any failure in the panel. */
  async function attempt(action: () => Promise<void>) {
    if (get().busy) return;
    set({ busy: true, error: null });
    try {
      await action();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        useAccountStore.setState({ user: null });
      }
      set({ error: error instanceof Error ? error.message : String(error) });
    } finally {
      set({ busy: false });
    }
  }

  async function loadList() {
    const inBrowser = (await storage.listWorlds()).map(
      (saved): SavedWorld => ({ ...saved, place: "browser" })
    );
    set({ savedWorlds: inBrowser }); // still useful if the server can't be reached
    if (!useAccountStore.getState().user) return;
    const inAccount = (await cloud.listWorlds()).map(
      (saved): SavedWorld => ({ ...saved, place: "account" })
    );
    set({ savedWorlds: [...inAccount, ...inBrowser] });
  }

  /**
   * Versions the account may hold that the open world builds on, so saving can replace
   * them: the last one known to be there, and any sent since without a reply. Kept when
   * saving to the browser, for when the user signs in again.
   */
  let accountVersions: string[] = [];

  /** The version saved in this browser that the open world builds on, if any. */
  let browserVersion: string | null = null;

  /** Asks before replacing a browser copy with edits that this world doesn't have. */
  async function saveToBrowser(world: World, versions: string[], replaces: string | null) {
    const other = await storage.saveWorld(world, versions, replaces);
    if (other === null) return;
    const when = new Date(other).toLocaleString();
    if (
      !window.confirm(
        `This browser has a different copy of this world, saved ${when}. Replace it with this one?`
      )
    ) {
      throw new Error("Not saved. To keep both copies, export this one and import it");
    }
    if ((await storage.saveWorld(world, versions, other)) !== null) {
      throw new Error("Not saved, because the copy in this browser just changed. Try again");
    }
  }

  function show(
    world: World,
    stored: Place | null,
    versions = stored === "account" ? [world.updatedAt] : []
  ) {
    lastGroup = undefined;
    accountVersions = versions;
    browserVersion = stored === "browser" ? world.updatedAt : null;
    set({ world, baseline: world, stored, past: [], future: [] });
    useMapStore.getState().setParams(world.terrain);
  }

  let lastGroup: string | undefined;

  function changeEvents(events: WorldEvent[], group?: string) {
    const { world, past } = get();
    const continues = group !== undefined && group === lastGroup;
    lastGroup = group;
    set({
      world: { ...world, events },
      past: continues ? past : [...past, world.events].slice(-MAX_UNDO),
      future: [],
    });
  }

  return {
    world: firstWorld,
    baseline: firstWorld,
    stored: null,
    savedWorlds: [],
    past: [],
    future: [],
    busy: false,
    error: null,

    rename: (name) => set((state) => ({ world: { ...state.world, name } })),

    editSetup: (changes, group) =>
      changeEvents(amendSetup(get().world.events, changes), group),

    replaceSetup: (effects) => changeEvents(replaceSetup(get().world.events, effects)),

    undo: () => {
      const { world, past, future } = get();
      const events = past.at(-1);
      if (!events) return;
      lastGroup = undefined;
      set({
        world: { ...world, events },
        past: past.slice(0, -1),
        future: [world.events, ...future],
      });
    },

    redo: () => {
      const { world, past, future } = get();
      const [events, ...rest] = future;
      if (!events) return;
      lastGroup = undefined;
      set({
        world: { ...world, events },
        past: [...past, world.events],
        future: rest,
      });
    },

    refreshList: () => attempt(loadList),

    startNew: () => {
      set({ error: null });
      show(createWorld(useMapStore.getState().params), null);
    },

    save: () =>
      attempt(async () => {
        const world: World = {
          ...currentWorld(),
          name: get().world.name.trim() || "Untitled world",
          updatedAt: new Date().toISOString(),
        };
        const place = savingPlace();
        if (place === "account") {
          const replaces = accountVersions;
          accountVersions = [...replaces, world.updatedAt];
          await cloud.saveWorld(world, replaces);
          accountVersions = [world.updatedAt];
        } else {
          await saveToBrowser(world, accountVersions, browserVersion);
          browserVersion = world.updatedAt;
        }
        // Keep any map edits made while the save was running.
        set((state) => ({
          world: {
            ...state.world,
            name: world.name,
            terrain: world.terrain,
            updatedAt: world.updatedAt,
          },
          baseline: world,
          stored: place,
        }));
        await loadList();
      }),

    open: ({ id, place }) =>
      attempt(async () => {
        if (place === "account") {
          show(await cloud.loadWorld(id), place);
          return;
        }
        const saved = await storage.loadWorld(id);
        if (!saved) {
          await loadList();
          throw new Error("That world is no longer saved in this browser");
        }
        show(saved.world, place, saved.accountVersions);
      }),

    remove: ({ id, place }) =>
      attempt(async () => {
        await (place === "account" ? cloud : storage).deleteWorld(id);
        // Keep a deleted world on screen, so it can still be saved again.
        if (get().world.id === id && get().stored === place) set({ stored: null });
        await loadList();
      }),

    importFile: (file) =>
      attempt(async () => {
        // A new id, so importing an old backup can't replace a saved world.
        const world = { ...parseWorldFile(await file.text()), id: crypto.randomUUID() };
        const place = savingPlace();
        if (place === "account") await cloud.saveWorld(world, []);
        else await saveToBrowser(world, [], null);
        show(world, place);
        await loadList();
      }),

    leaveAccount: (keepOpen) => {
      set({ savedWorlds: [], error: null });
      if (get().stored !== "account") return;
      if (keepOpen) set({ stored: null });
      else show(createWorld(DEFAULT_PARAMS), null);
    },
  };
});

/** The open world including unsaved changes. */
export function currentWorld(): World {
  return { ...useWorldStore.getState().world, terrain: useMapStore.getState().params };
}

export function useHasUnsavedChanges(): boolean {
  // By field, so undoing back to the saved events counts as unchanged
  const edited = useWorldStore(({ world, baseline }) =>
    (Object.keys(world) as (keyof World)[]).some((key) => world[key] !== baseline[key])
  );
  const terrain = useWorldStore((s) => s.world.terrain);
  const params = useMapStore((s) => s.params);
  return edited || !sameParams(terrain, params);
}

let replayed: { events: WorldEvent[]; date: number; state: WorldState } | null = null;

/** The open world as it stands today, replayed only when its events change. */
export function useWorldState(): WorldState {
  return useWorldStore(({ world: { events, currentDate: date } }) => {
    if (replayed?.events !== events || replayed.date !== date) {
      replayed = { events, date, state: replayEvents(events, date) };
    }
    return replayed.state;
  });
}

/** Terrain can't change under a world with events, which refer to its regions. */
export function useTerrainLocked(): boolean {
  return useWorldStore((s) => s.world.events.length > 0);
}
