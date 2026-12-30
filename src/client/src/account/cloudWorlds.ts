import { parseWorld } from "../world/parseWorld";
import type { WorldSummary } from "../world/storage";
import type { World } from "../world/types";
import { api } from "./api";

/** Worlds saved in the signed-in user's account. */

/** Newest first. */
export async function listWorlds(): Promise<WorldSummary[]> {
  const worlds = await api<WorldSummary[]>("GET", "/worlds");
  return worlds.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function loadWorld(id: string): Promise<World> {
  return parseWorld(await api<unknown>("GET", `/worlds/${id}`));
}

/** `replaces` is the saved version being updated; the server refuses if it's outdated. */
export async function saveWorld(world: World, replaces: string | null): Promise<void> {
  await api("PUT", `/worlds/${world.id}`, { world, replaces });
}

export async function deleteWorld(id: string): Promise<void> {
  await api("DELETE", `/worlds/${id}`);
}
