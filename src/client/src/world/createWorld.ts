import type { GenerationParams } from "../engine/types";
import { WORLD_FORMAT_VERSION, type World } from "./types";

export function createWorld(terrain: GenerationParams, name = "Untitled world"): World {
  const now = new Date().toISOString();
  return {
    formatVersion: WORLD_FORMAT_VERSION,
    id: crypto.randomUUID(),
    name,
    createdAt: now,
    updatedAt: now,
    terrain,
    currentDate: 0,
    events: [],
    moves: [],
    rumors: [],
  };
}
