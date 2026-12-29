import type { Peoples } from "../engine/peoples";
import { replayEvents } from "./replay";
import type { Effect, WorldEvent, WorldState } from "./types";

/**
 * The starting world is a single "setup" event, so it lives in the same log as
 * the history that follows. Editing the starting world rewrites that event
 * rather than adding a new one for every brush stroke.
 */

/** Change the starting world. Returns a new list of events. */
export function amendSetup(events: readonly WorldEvent[], changes: Effect[]): WorldEvent[] {
  const setup = events.find((event) => event.source === "setup");
  const event = { ...(setup ?? emptySetup()), causes: [] };
  const amended = { ...event, effects: [...event.effects, ...changes] };
  return replaceSetup(events, stateToEffects(replayEvents([amended], amended.date)));
}

/** Swap the whole starting world, dropping its event if nothing is left in it. */
export function replaceSetup(
  events: readonly WorldEvent[],
  effects: Effect[]
): WorldEvent[] {
  const setup = events.find((event) => event.source === "setup") ?? emptySetup();
  const rest = events.filter((event) => event.source !== "setup");
  // First, so that it comes before anything else on the same date
  return effects.length > 0 ? [{ ...setup, effects }, ...rest] : rest;
}

export function peoplesToEffects({ cultures, states }: Peoples): Effect[] {
  return [
    ...cultures.flatMap(({ id, name, color, language, regions }): Effect[] => [
      { type: "culture_created", cultureId: id, name, color, language },
      { type: "regions_settled", regions, cultureId: id },
    ]),
    ...states.flatMap(({ id, name, color, cultureId, capital, regions }): Effect[] => [
      {
        type: "faction_created",
        factionId: id,
        kind: "state",
        color,
        cultureId,
        name,
        description: "",
        goals: [],
      },
      { type: "regions_claimed", regions, factionId: id },
      { type: "capital_moved", factionId: id, region: capital },
    ]),
  ];
}

/** The shortest list of effects that recreates a state, leaving out what has ended. */
function stateToEffects(state: WorldState): Effect[] {
  const effects: Effect[] = [];
  const cultures = [...state.cultures.values()].filter((c) => c.endedOn === null);
  const factions = [...state.factions.values()].filter((f) => f.endedOn === null);

  for (const { id, name, color, language } of cultures) {
    effects.push({ type: "culture_created", cultureId: id, name, color, language });
    const regions = regionsOf(state.regionCulture, id);
    if (regions.length > 0) {
      effects.push({ type: "regions_settled", regions, cultureId: id });
    }
  }
  for (const faction of factions) {
    effects.push({
      type: "faction_created",
      factionId: faction.id,
      kind: faction.kind,
      color: faction.color,
      cultureId: cultures.some((c) => c.id === faction.cultureId) ? faction.cultureId : null,
      name: faction.name,
      description: faction.description,
      goals: faction.goals,
    });
    const regions = regionsOf(state.regionOwner, faction.id);
    if (regions.length > 0) {
      effects.push({ type: "regions_claimed", regions, factionId: faction.id });
    }
    if (faction.capital !== null) {
      effects.push({ type: "capital_moved", factionId: faction.id, region: faction.capital });
    }
    for (const [resource, delta] of faction.resources) {
      effects.push({ type: "resource_changed", factionId: faction.id, resource, delta });
    }
  }
  const written = new Set<string>();
  const active = new Set(factions.map((f) => f.id));
  for (const faction of factions) {
    written.add(faction.id);
    for (const [otherFactionId, standing] of faction.standings) {
      if (written.has(otherFactionId) || !active.has(otherFactionId)) continue;
      effects.push({
        type: "standing_changed",
        factionId: faction.id,
        otherFactionId,
        standing,
      });
    }
  }
  return effects;
}

function regionsOf(holders: Map<number, string>, id: string): number[] {
  return [...holders]
    .filter(([, holder]) => holder === id)
    .map(([region]) => region)
    .sort((a, b) => a - b);
}

function emptySetup(): WorldEvent {
  return {
    id: "setup",
    date: 0,
    title: "The world as it begins",
    description: "",
    causes: [],
    effects: [],
    source: "setup",
    hidden: false,
  };
}
