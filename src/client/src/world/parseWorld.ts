import { MAP_TYPES, type GenerationParams } from "../engine/types";
import {
  FACTION_KINDS,
  STANDINGS,
  WORLD_FORMAT_VERSION,
  type Effect,
  type Move,
  type Rumor,
  type World,
  type WorldEvent,
} from "./types";

/** Thrown when data isn't a usable world. The message is fit to show the user. */
export class WorldFormatError extends Error {}

/** Large enough for any map we make, small enough not to freeze the browser. */
const MAX_MAP_SIZE = 2048;

export function serializeWorld(world: World): string {
  return JSON.stringify(world, null, 2);
}

export function parseWorldFile(text: string): World {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new WorldFormatError("This file isn't valid JSON");
  }
  return parseWorld(data);
}

/** Check untrusted data and copy only the known fields into a World. */
export function parseWorld(data: unknown): World {
  const o = object(data, "world");
  const version = o.formatVersion;
  if (typeof version === "number" && version > WORLD_FORMAT_VERSION) {
    throw new WorldFormatError("This world was saved by a newer version of Terrafactorem");
  }
  if (version === 1 || version === 2) {
    throw new WorldFormatError(
      "This world was made with an older map generator, which can't recreate its map anymore"
    );
  }
  if (version !== WORLD_FORMAT_VERSION) {
    throw new WorldFormatError("This isn't a Terrafactorem world");
  }

  return {
    formatVersion: WORLD_FORMAT_VERSION,
    id: id(o.id, "id"),
    name: string(o.name, "name"),
    createdAt: timestamp(o.createdAt, "createdAt"),
    updatedAt: timestamp(o.updatedAt, "updatedAt"),
    terrain: terrain(o.terrain, "terrain"),
    currentDate: integer(o.currentDate, "currentDate"),
    events: oneSetup(uniqueById(list(o.events, "events", event), "events")),
    moves: uniqueById(list(o.moves, "moves", move), "moves"),
    rumors: uniqueById(list(o.rumors, "rumors", rumor), "rumors"),
  };
}

function terrain(value: unknown, path: string): GenerationParams {
  const o = object(value, path);
  return {
    seed: number(o.seed, `${path}.seed`),
    width: integer(o.width, `${path}.width`, 1, MAX_MAP_SIZE),
    height: integer(o.height, `${path}.height`, 1, MAX_MAP_SIZE),
    mapType: oneOf(o.mapType, MAP_TYPES, `${path}.mapType`),
    landShare: within(o.landShare, `${path}.landShare`, 0.05, 0.9),
    oceanEdges: boolean(o.oceanEdges, `${path}.oceanEdges`),
    plates: integer(o.plates, `${path}.plates`, 2, 40),
    erosion: within(o.erosion, `${path}.erosion`, 0.1, 10),
    sizeKm: within(o.sizeKm, `${path}.sizeKm`, 500, 8000),
    latitude: within(o.latitude, `${path}.latitude`, -65, 65),
    temperature: within(o.temperature, `${path}.temperature`, -30, 30),
    rainfall: within(o.rainfall, `${path}.rainfall`, 0, 5),
  };
}

function event(value: unknown, path: string): WorldEvent {
  const o = object(value, path);
  return {
    id: id(o.id, `${path}.id`),
    date: integer(o.date, `${path}.date`),
    title: string(o.title, `${path}.title`),
    description: string(o.description, `${path}.description`),
    causes: list(o.causes, `${path}.causes`, id),
    effects: list(o.effects, `${path}.effects`, effect),
    source: oneOf(o.source, ["setup", "game_master", "simulation"], `${path}.source`),
    hidden: boolean(o.hidden, `${path}.hidden`),
  };
}

function oneSetup(events: WorldEvent[]): WorldEvent[] {
  if (events.filter((e) => e.source === "setup").length > 1) {
    fail("events", "a list with one setup event at most");
  }
  return events;
}

function move(value: unknown, path: string): Move {
  const o = object(value, path);
  return {
    id: id(o.id, `${path}.id`),
    factionId: id(o.factionId, `${path}.factionId`),
    suggestedOn: integer(o.suggestedOn, `${path}.suggestedOn`),
    title: string(o.title, `${path}.title`),
    description: string(o.description, `${path}.description`),
    causes: list(o.causes, `${path}.causes`, id),
    effects: list(o.effects, `${path}.effects`, effect),
    status: oneOf(o.status, ["suggested", "accepted", "rejected"], `${path}.status`),
    eventId: nullable(o.eventId, `${path}.eventId`, id),
  };
}

function rumor(value: unknown, path: string): Rumor {
  const o = object(value, path);
  return {
    id: id(o.id, `${path}.id`),
    eventId: id(o.eventId, `${path}.eventId`),
    heardOn: integer(o.heardOn, `${path}.heardOn`),
    text: string(o.text, `${path}.text`),
  };
}

const EFFECT_TYPES = [
  "culture_created",
  "culture_updated",
  "culture_ended",
  "regions_settled",
  "regions_claimed",
  "capital_moved",
  "faction_created",
  "faction_updated",
  "faction_ended",
  "resource_changed",
  "standing_changed",
] as const satisfies readonly Effect["type"][];

function effect(value: unknown, path: string): Effect {
  const o = object(value, path);
  const type = oneOf(o.type, EFFECT_TYPES, `${path}.type`);

  switch (type) {
    case "culture_created":
      return {
        type,
        cultureId: id(o.cultureId, `${path}.cultureId`),
        name: string(o.name, `${path}.name`),
        color: color(o.color, `${path}.color`),
        language: number(o.language, `${path}.language`),
      };
    case "culture_updated":
      return {
        type,
        cultureId: id(o.cultureId, `${path}.cultureId`),
        ...(o.name !== undefined && { name: string(o.name, `${path}.name`) }),
        ...(o.color !== undefined && { color: color(o.color, `${path}.color`) }),
      };
    case "culture_ended":
      return { type, cultureId: id(o.cultureId, `${path}.cultureId`) };
    case "regions_settled":
      return {
        type,
        regions: list(o.regions, `${path}.regions`, region),
        cultureId: nullable(o.cultureId, `${path}.cultureId`, id),
      };
    case "regions_claimed":
      return {
        type,
        regions: list(o.regions, `${path}.regions`, region),
        factionId: nullable(o.factionId, `${path}.factionId`, id),
      };
  }

  const factionId = id(o.factionId, `${path}.factionId`);
  switch (type) {
    case "capital_moved":
      return { type, factionId, region: nullable(o.region, `${path}.region`, region) };
    case "faction_created":
      return {
        type,
        factionId,
        kind: oneOf(o.kind, FACTION_KINDS, `${path}.kind`),
        color: color(o.color, `${path}.color`),
        cultureId: nullable(o.cultureId, `${path}.cultureId`, id),
        name: string(o.name, `${path}.name`),
        description: string(o.description, `${path}.description`),
        goals: list(o.goals, `${path}.goals`, string),
      };
    case "faction_updated":
      return {
        type,
        factionId,
        ...(o.name !== undefined && { name: string(o.name, `${path}.name`) }),
        ...(o.color !== undefined && { color: color(o.color, `${path}.color`) }),
        ...(o.cultureId !== undefined && {
          cultureId: nullable(o.cultureId, `${path}.cultureId`, id),
        }),
        ...(o.description !== undefined && {
          description: string(o.description, `${path}.description`),
        }),
        ...(o.goals !== undefined && { goals: list(o.goals, `${path}.goals`, string) }),
      };
    case "faction_ended":
      return { type, factionId };
    case "resource_changed":
      return {
        type,
        factionId,
        resource: string(o.resource, `${path}.resource`),
        delta: number(o.delta, `${path}.delta`),
      };
    case "standing_changed":
      return {
        type,
        factionId,
        otherFactionId: id(o.otherFactionId, `${path}.otherFactionId`),
        standing: oneOf(o.standing, STANDINGS, `${path}.standing`),
      };
  }
}

function fail(path: string, expected: string): never {
  throw new WorldFormatError(`This world is damaged: "${path}" should be ${expected}`);
}

function object(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    fail(path, "an object");
  }
  return value as Record<string, unknown>;
}

function list<T>(
  value: unknown,
  path: string,
  parse: (item: unknown, path: string) => T
): T[] {
  if (!Array.isArray(value)) fail(path, "a list");
  return value.map((item, i) => parse(item, `${path}[${i}]`));
}

function uniqueById<T extends { id: string }>(items: T[], path: string): T[] {
  if (new Set(items.map((item) => item.id)).size !== items.length) {
    fail(path, "free of duplicate ids");
  }
  return items;
}

function string(value: unknown, path: string): string {
  if (typeof value !== "string") fail(path, "text");
  return value;
}

function id(value: unknown, path: string): string {
  if (typeof value !== "string" || value === "") fail(path, "an id");
  return value;
}

function nullable<T>(
  value: unknown,
  path: string,
  parse: (value: unknown, path: string) => T
): T | null {
  return value === null ? null : parse(value, path);
}

function region(value: unknown, path: string): number {
  return integer(value, path, 0);
}

function color(value: unknown, path: string): string {
  if (typeof value !== "string" || !/^#[0-9a-f]{6}$/i.test(value)) {
    fail(path, 'a color like "#3a7bd5"');
  }
  return value;
}

function timestamp(value: unknown, path: string): string {
  if (typeof value !== "string" || Number.isNaN(Date.parse(value))) {
    fail(path, "a date and time");
  }
  return value;
}

function boolean(value: unknown, path: string): boolean {
  if (typeof value !== "boolean") fail(path, "true or false");
  return value;
}

function number(value: unknown, path: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) fail(path, "a number");
  return value;
}

function within(value: unknown, path: string, min: number, max: number): number {
  const n = number(value, path);
  if (n < min || n > max) fail(path, `between ${min} and ${max}`);
  return n;
}

function integer(
  value: unknown,
  path: string,
  min = Number.MIN_SAFE_INTEGER,
  max = Number.MAX_SAFE_INTEGER
): number {
  const n = number(value, path);
  if (!Number.isInteger(n)) fail(path, "a whole number");
  if (n < min || n > max) fail(path, `between ${min} and ${max}`);
  return n;
}

function oneOf<const T extends string>(
  value: unknown,
  options: readonly T[],
  path: string
): T {
  if (!options.includes(value as T)) fail(path, `one of: ${options.join(", ")}`);
  return value as T;
}
