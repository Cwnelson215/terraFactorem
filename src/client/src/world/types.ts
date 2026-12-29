import type { GenerationParams } from "../engine/types";

/**
 * Bump when a saved world would no longer load correctly, and convert older
 * versions in parseWorld. Terrain is saved as settings and regenerated on load,
 * so changing what the engine produces for the same settings counts too.
 */
export const WORLD_FORMAT_VERSION = 2;

export type EventId = string;
export type FactionId = string;
export type CultureId = string;
export type MoveId = string;

/** Whole days since the world's day 0. Negative days are before it. */
export type WorldDate = number;

export const STANDINGS = ["allied", "friendly", "neutral", "rival", "war"] as const;
export type Standing = (typeof STANDINGS)[number];

/** A state holds land; a group, such as a guild or cult, doesn't need any. */
export const FACTION_KINDS = ["state", "group"] as const;
export type FactionKind = (typeof FACTION_KINDS)[number];

/** A change an event makes to the world. Replaying effects produces WorldState. */
export type Effect =
  | {
      type: "culture_created";
      cultureId: CultureId;
      name: string;
      /** "#rrggbb" */
      color: string;
      /** Seed for the sounds in its names; see engine/names.ts. */
      language: number;
    }
  | { type: "culture_updated"; cultureId: CultureId; name?: string; color?: string }
  /** Its regions become uninhabited. */
  | { type: "culture_ended"; cultureId: CultureId }
  /** Null leaves the regions uninhabited. */
  | { type: "regions_settled"; regions: number[]; cultureId: CultureId | null }
  /** Null leaves the regions unclaimed. A state that loses its capital's region has none. */
  | { type: "regions_claimed"; regions: number[]; factionId: FactionId | null }
  /** The faction must hold the region. */
  | { type: "capital_moved"; factionId: FactionId; region: number | null }
  | {
      type: "faction_created";
      factionId: FactionId;
      kind: FactionKind;
      color: string;
      cultureId: CultureId | null;
      name: string;
      description: string;
      goals: string[];
    }
  | {
      type: "faction_updated";
      factionId: FactionId;
      name?: string;
      color?: string;
      cultureId?: CultureId | null;
      description?: string;
      goals?: string[];
    }
  /** Its regions become unclaimed. */
  | { type: "faction_ended"; factionId: FactionId }
  | { type: "resource_changed"; factionId: FactionId; resource: string; delta: number }
  /** Applies in both directions. */
  | {
      type: "standing_changed";
      factionId: FactionId;
      otherFactionId: FactionId;
      standing: Standing;
    };

export interface WorldEvent {
  id: EventId;
  date: WorldDate;
  title: string;
  description: string;
  /** Earlier events that led to this one: the answer to "why is this here?" */
  causes: EventId[];
  effects: Effect[];
  /** "setup" is the starting world, of which there is at most one; see setup.ts. */
  source: "setup" | "game_master" | "simulation";
  /** Hidden events must never reach players, including through rumors by accident. */
  hidden: boolean;
}

/** Something a faction wants to do. Only becomes an event once accepted. */
export interface Move {
  id: MoveId;
  factionId: FactionId;
  suggestedOn: WorldDate;
  title: string;
  description: string;
  causes: EventId[];
  effects: Effect[];
  status: "suggested" | "accepted" | "rejected";
  /** The event created by accepting this move. */
  eventId: EventId | null;
}

/** What players hear about an event. Free text, so it may be partial or wrong. */
export interface Rumor {
  id: string;
  eventId: EventId;
  heardOn: WorldDate;
  text: string;
}

/** The saved document. Cultures and factions aren't stored here: they come from the events. */
export interface World {
  formatVersion: typeof WORLD_FORMAT_VERSION;
  id: string;
  name: string;
  /** Real-world ISO timestamps. */
  createdAt: string;
  updatedAt: string;
  terrain: GenerationParams;
  currentDate: WorldDate;
  /** Any order; events on the same date happen in array order. */
  events: WorldEvent[];
  moves: Move[];
  rumors: Rumor[];
}

export interface Culture {
  id: CultureId;
  name: string;
  color: string;
  language: number;
  endedOn: WorldDate | null;
}

export interface Faction {
  id: FactionId;
  kind: FactionKind;
  color: string;
  cultureId: CultureId | null;
  capital: number | null;
  name: string;
  description: string;
  goals: string[];
  resources: Map<string, number>;
  standings: Map<FactionId, Standing>;
  createdOn: WorldDate;
  endedOn: WorldDate | null;
}

/** Something in the event log that doesn't add up, to show the game master. */
export interface Conflict {
  eventId: EventId;
  message: string;
}

export interface WorldState {
  date: WorldDate;
  cultures: Map<CultureId, Culture>;
  factions: Map<FactionId, Faction>;
  /** Who lives in, and who rules, each region. Missing means nobody. */
  regionCulture: Map<number, CultureId>;
  regionOwner: Map<number, FactionId>;
  conflicts: Conflict[];
}
