import assert from "node:assert/strict";
import { test } from "node:test";
import { generateMap } from "../engine/generateMap";
import { generatePeoples } from "../engine/peoples";
import { DEFAULT_PARAMS } from "../engine/types";
import { createWorld } from "./createWorld";
import { parseWorld, parseWorldFile, serializeWorld, WorldFormatError } from "./parseWorld";
import { replayEvents } from "./replay";
import { amendSetup, peoplesToEffects, replaceSetup } from "./setup";
import type { Effect, WorldEvent } from "./types";

function event(id: string, date: number, effects: Effect[], causes: string[] = []): WorldEvent {
  return {
    id,
    date,
    title: id,
    description: "",
    causes,
    effects,
    source: "game_master",
    hidden: true,
  };
}

const found = (factionId: string): Effect => ({
  type: "faction_created",
  factionId,
  kind: "state",
  color: "#aa3344",
  cultureId: null,
  name: factionId,
  description: "",
  goals: ["Survive"],
});
const gold = (factionId: string, delta: number): Effect => ({
  type: "resource_changed",
  factionId,
  resource: "gold",
  delta,
});

const history = [
  event("war", 20, [
    { type: "standing_changed", factionId: "elves", otherFactionId: "orcs", standing: "war" },
    gold("elves", -30),
  ], ["founding"]),
  event("founding", 0, [found("elves"), found("orcs"), gold("elves", 100)]),
  event("fall", 30, [{ type: "faction_ended", factionId: "orcs" }], ["war"]),
];

test("replay gives the world as it stood on a date", () => {
  const before = replayEvents(history, 19);
  assert.equal(before.factions.get("elves")?.resources.get("gold"), 100);
  assert.equal(before.factions.get("elves")?.standings.size, 0);

  const during = replayEvents(history, 20);
  assert.equal(during.factions.get("elves")?.resources.get("gold"), 70);
  assert.equal(during.factions.get("elves")?.standings.get("orcs"), "war");
  assert.equal(during.factions.get("orcs")?.standings.get("elves"), "war");
  assert.equal(during.factions.get("orcs")?.endedOn, null);

  const after = replayEvents(history, 99);
  assert.equal(after.factions.get("orcs")?.endedOn, 30);
  assert.deepEqual(after.conflicts, []);
});

test("replay doesn't change the events and is repeatable", () => {
  const copy = structuredClone(history);
  assert.deepEqual(replayEvents(history, 99), replayEvents(history, 99));
  assert.deepEqual(history, copy);
});

test("events on the same date apply in array order", () => {
  const rename = (name: string): Effect => ({ type: "faction_updated", factionId: "elves", name });
  const state = replayEvents(
    [event("a", 0, [found("elves")]), event("b", 0, [rename("B")]), event("c", 0, [rename("C")])],
    0
  );
  assert.equal(state.factions.get("elves")?.name, "C");
  assert.deepEqual(state.conflicts, []);
});

test("removing an event reports what no longer makes sense", () => {
  const state = replayEvents(history.filter((e) => e.id !== "founding"), 99);
  assert.equal(state.factions.size, 0);
  // war: missing cause and two effects; fall: one effect, its cause still exists
  assert.deepEqual(state.conflicts.map((c) => c.eventId), ["war", "war", "war", "fall"]);
});

test("changes to an ended faction and causes from the future are conflicts", () => {
  const state = replayEvents(
    [...history, event("late", 40, [gold("orcs", 5)]), event("odd", 5, [], ["war"])],
    99
  );
  assert.deepEqual(state.conflicts.map((c) => c.eventId), ["odd", "late"]);
  assert.equal(state.factions.get("orcs")?.resources.size, 0);
});

test("a world survives export and import", () => {
  const world = {
    ...createWorld({ ...DEFAULT_PARAMS, seed: 7, mapType: "archipelago" as const }, "Ærth"),
    currentDate: 25,
    events: history,
    moves: [
      {
        id: "m1",
        factionId: "elves",
        suggestedOn: 25,
        title: "Raid",
        description: "",
        causes: ["war"],
        effects: [gold("elves", 10)],
        status: "suggested" as const,
        eventId: null,
      },
    ],
    rumors: [{ id: "r1", eventId: "war", heardOn: 21, text: "Smoke in the east" }],
  };
  assert.deepEqual(parseWorldFile(serializeWorld(world)), world);
});

test("bad files are rejected with a readable error", () => {
  const good = createWorld(DEFAULT_PARAMS);
  const bad: [unknown, RegExp][] = [
    [null, /should be an object/],
    [{}, /isn't a Terrafactorem world/],
    [{ ...good, formatVersion: 2 }, /older map generator/],
    [{ ...good, formatVersion: 4 }, /newer version/],
    [{ ...good, terrain: { ...DEFAULT_PARAMS, width: 1e9 } }, /terrain\.width/],
    [{ ...good, terrain: { ...DEFAULT_PARAMS, landShare: 2 } }, /terrain\.landShare/],
    [{ ...good, events: [event("a", 0.5, [])] }, /events\[0\]\.date/],
    [{ ...good, events: [event("a", 0, []), event("a", 1, [])] }, /duplicate ids/],
    [{ ...good, events: [{ ...event("a", 0, []), effects: [{ type: "boom" }] }] }, /effects\[0\]\.type/],
  ];
  for (const [data, message] of bad) {
    assert.throws(() => parseWorld(data), (e: unknown) => {
      assert.ok(e instanceof WorldFormatError);
      assert.match(e.message, message);
      return true;
    });
  }
  assert.throws(() => parseWorldFile("{nope"), WorldFormatError);
});

const { regionMap } = generateMap({ ...DEFAULT_PARAMS, width: 256, height: 256 });
const peoples = generatePeoples(regionMap, { seed: 1, cultures: 5, states: 8 });
const settled = replaceSetup([], peoplesToEffects(peoples));

test("generated peoples replay without conflicts", () => {
  const state = replayEvents(settled, 0);
  assert.deepEqual(state.conflicts, []);
  assert.equal(state.regionCulture.size, regionMap.regions.length);
  for (const { id, capital } of peoples.states) {
    assert.equal(state.factions.get(id)?.capital, capital);
    assert.equal(state.regionOwner.get(capital), id);
  }
});

test("editing the setup keeps one setup event and everything else in it", () => {
  const [a, b] = peoples.states;
  const before = replayEvents(settled, 0);
  const edited = amendSetup(settled, [
    { type: "regions_claimed", regions: [b.capital], factionId: a.id },
    { type: "faction_updated", factionId: a.id, name: "Newland" },
    gold(a.id, 5),
    { type: "standing_changed", factionId: a.id, otherFactionId: b.id, standing: "rival" },
  ]);
  assert.equal(edited.length, 1);
  const after = replayEvents(edited, 0);
  assert.deepEqual(after.conflicts, []);
  assert.equal(after.factions.get(a.id)?.name, "Newland");
  assert.equal(after.regionOwner.get(b.capital), a.id);
  assert.equal(after.factions.get(b.id)?.capital, null);
  assert.equal(after.factions.get(b.id)?.standings.get(a.id), "rival");
  assert.deepEqual(after.regionCulture, before.regionCulture);
  // An edit that changes nothing gives back the same world
  assert.deepEqual(replayEvents(amendSetup(edited, []), 0), after);

  const world = { ...createWorld(DEFAULT_PARAMS), events: edited };
  assert.deepEqual(parseWorldFile(serializeWorld(world)), world);
});

test("deleting from the setup frees land and flags later events", () => {
  const { id, regions } = peoples.states[0];
  const culture = peoples.states[0].cultureId!;
  const later = event("tax", 5, [gold(id, 1)]);
  const edited = amendSetup([...settled, later], [
    { type: "faction_ended", factionId: id },
    { type: "culture_ended", cultureId: culture },
  ]);
  const state = replayEvents(edited, 9);
  assert.ok(!state.factions.has(id) && !state.cultures.has(culture));
  assert.ok(regions.every((region) => !state.regionOwner.has(region)));
  assert.ok([...state.factions.values()].every((f) => f.cultureId !== culture));
  assert.deepEqual(state.conflicts.map((c) => c.eventId), ["tax"]);
  assert.deepEqual(replaceSetup(edited, []), [later]);
});
