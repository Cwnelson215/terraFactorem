import type { Culture, Effect, Faction, WorldDate, WorldEvent, WorldState } from "./types";

/** Events oldest first. The sort is stable, so same-day events keep their order. */
export function sortEvents(events: readonly WorldEvent[]): WorldEvent[] {
  return [...events].sort((a, b) => a.date - b.date);
}

/**
 * Work out the world as it stood at the end of `date` by replaying its events.
 *
 * Effects that no longer make sense, such as changing a faction that an edit
 * removed, are skipped and reported as conflicts instead of throwing.
 */
export function replayEvents(events: readonly WorldEvent[], date: WorldDate): WorldState {
  const ordered = sortEvents(events);
  const position = new Map(ordered.map((event, i) => [event.id, i]));
  const state: WorldState = {
    date,
    cultures: new Map(),
    factions: new Map(),
    regionCulture: new Map(),
    regionOwner: new Map(),
    conflicts: [],
  };

  for (const [i, event] of ordered.entries()) {
    if (event.date > date) break;
    const report = (message: string) =>
      state.conflicts.push({ eventId: event.id, message });

    for (const cause of event.causes) {
      const causePosition = position.get(cause);
      if (causePosition === undefined) {
        report("One of its causes no longer exists");
      } else if (causePosition >= i) {
        report("One of its causes happens after it");
      }
    }
    for (const effect of event.effects) {
      const problem = applyEffect(state, effect, event.date);
      if (problem) report(problem);
    }
  }
  return state;
}

/** Apply one effect, or return why it can't be applied and change nothing. */
function applyEffect(state: WorldState, effect: Effect, date: WorldDate): string | null {
  const { cultures, factions, regionCulture, regionOwner } = state;

  switch (effect.type) {
    case "culture_created":
      if (cultures.has(effect.cultureId)) {
        return `The culture "${effect.name}" already exists`;
      }
      cultures.set(effect.cultureId, {
        id: effect.cultureId,
        name: effect.name,
        color: effect.color,
        language: effect.language,
        endedOn: null,
      });
      return null;

    case "culture_updated": {
      const culture = cultures.get(effect.cultureId);
      if (!isActive(culture)) return unavailable("culture", culture);
      if (effect.name !== undefined) culture.name = effect.name;
      if (effect.color !== undefined) culture.color = effect.color;
      return null;
    }

    case "culture_ended": {
      const culture = cultures.get(effect.cultureId);
      if (!isActive(culture)) return unavailable("culture", culture);
      culture.endedOn = date;
      release(regionCulture, culture.id);
      return null;
    }

    case "regions_settled": {
      if (effect.cultureId === null) {
        for (const region of effect.regions) regionCulture.delete(region);
        return null;
      }
      const culture = cultures.get(effect.cultureId);
      if (!isActive(culture)) return unavailable("culture", culture);
      for (const region of effect.regions) regionCulture.set(region, culture.id);
      return null;
    }

    case "faction_created":
      if (factions.has(effect.factionId)) {
        return `The faction "${effect.name}" already exists`;
      }
      if (effect.cultureId !== null && !cultures.has(effect.cultureId)) {
        return unavailable("culture", undefined);
      }
      factions.set(effect.factionId, {
        id: effect.factionId,
        kind: effect.kind,
        color: effect.color,
        cultureId: effect.cultureId,
        capital: null,
        name: effect.name,
        description: effect.description,
        goals: [...effect.goals],
        resources: new Map(),
        standings: new Map(),
        createdOn: date,
        endedOn: null,
      });
      return null;

    case "faction_updated": {
      const faction = factions.get(effect.factionId);
      if (!isActive(faction)) return unavailable("faction", faction);
      if (effect.cultureId != null && !cultures.has(effect.cultureId)) {
        return unavailable("culture", undefined);
      }
      if (effect.name !== undefined) faction.name = effect.name;
      if (effect.color !== undefined) faction.color = effect.color;
      if (effect.cultureId !== undefined) faction.cultureId = effect.cultureId;
      if (effect.description !== undefined) faction.description = effect.description;
      if (effect.goals !== undefined) faction.goals = [...effect.goals];
      return null;
    }

    case "faction_ended": {
      const faction = factions.get(effect.factionId);
      if (!isActive(faction)) return unavailable("faction", faction);
      faction.endedOn = date;
      faction.capital = null;
      release(regionOwner, faction.id);
      return null;
    }

    case "regions_claimed": {
      if (effect.factionId !== null) {
        const faction = factions.get(effect.factionId);
        if (!isActive(faction)) return unavailable("faction", faction);
      }
      for (const region of effect.regions) {
        const loser = factions.get(regionOwner.get(region) ?? "");
        if (loser && loser.id !== effect.factionId && loser.capital === region) {
          loser.capital = null;
        }
        if (effect.factionId === null) regionOwner.delete(region);
        else regionOwner.set(region, effect.factionId);
      }
      return null;
    }

    case "capital_moved": {
      const faction = factions.get(effect.factionId);
      if (!isActive(faction)) return unavailable("faction", faction);
      if (effect.region !== null && regionOwner.get(effect.region) !== faction.id) {
        return `"${faction.name}" doesn't hold the region of its new capital`;
      }
      faction.capital = effect.region;
      return null;
    }

    case "resource_changed": {
      const faction = factions.get(effect.factionId);
      if (!isActive(faction)) return unavailable("faction", faction);
      faction.resources.set(
        effect.resource,
        (faction.resources.get(effect.resource) ?? 0) + effect.delta
      );
      return null;
    }

    case "standing_changed": {
      const faction = factions.get(effect.factionId);
      const other = factions.get(effect.otherFactionId);
      if (!isActive(faction)) return unavailable("faction", faction);
      if (!isActive(other)) return unavailable("faction", other);
      if (other === faction) return "A faction can't have a standing with itself";
      faction.standings.set(other.id, effect.standing);
      other.standings.set(faction.id, effect.standing);
      return null;
    }
  }
}

function isActive<T extends Culture | Faction>(item: T | undefined): item is T {
  return item !== undefined && item.endedOn === null;
}

function unavailable(kind: string, item: Culture | Faction | undefined): string {
  return item
    ? `"${item.name}" had already ended`
    : `It involves a ${kind} that doesn't exist yet`;
}

function release(holders: Map<number, string>, id: string): void {
  for (const [region, holder] of holders) {
    if (holder === id) holders.delete(region);
  }
}
