import assert from "node:assert/strict";
import { test } from "node:test";
import { generateMap } from "./generateMap";
import { generatePeoples } from "./peoples";
import { DEFAULT_PARAMS, isWater } from "./types";

const mapParams = {
  ...DEFAULT_PARAMS,
  width: 512,
  height: 512,
  mapType: "archipelago" as const,
  landShare: 0.2,
};
const map = generateMap(mapParams);
const { regionMap } = map;
const peoples = generatePeoples(regionMap, { seed: 1, cultures: 5, states: 8 });

test("regions are connected pieces of land with symmetric links", () => {
  const seen = regionMap.regions.map(() => 0);
  map.biomes.forEach((biome, cell) => {
    if (!isWater(biome)) seen[regionMap.regionAt[cell]]++;
  });
  for (const region of regionMap.regions) {
    const center = region.y * map.width + region.x;
    assert.equal(regionMap.regionAt[center], region.id);
    assert.ok(!isWater(map.biomes[center]));
    assert.ok(seen[region.id] >= region.size);
    for (const link of region.links) {
      assert.ok(regionMap.regions[link.to].links.some((back) => back.to === region.id));
    }
  }
});

test("peoples are repeatable, cover the land, and hold their capitals", () => {
  assert.deepEqual(
    generatePeoples(generateMap(mapParams).regionMap, {
      seed: 1,
      cultures: 5,
      states: 8,
    }),
    peoples
  );
  const settled = peoples.cultures.flatMap((culture) => culture.regions);
  assert.equal(new Set(settled).size, regionMap.regions.length);
  assert.equal(settled.length, regionMap.regions.length);
  assert.equal(peoples.states.length, 8);
  for (const state of peoples.states) assert.ok(state.regions.includes(state.capital));
});

test("peoples cope with little or no land", () => {
  const none = { spacing: 16, regionAt: new Int32Array(4).fill(-1), regions: [] };
  assert.deepEqual(generatePeoples(none, { seed: 1, cultures: 5, states: 8 }), {
    cultures: [],
    states: [],
  });
  const one = {
    spacing: 16,
    regionAt: new Int32Array(4),
    regions: [{ id: 0, x: 0, y: 0, size: 4, biome: "ice" as const, river: 0, links: [] }],
  };
  const tiny = generatePeoples(one, { seed: 1, cultures: 5, states: 8 });
  assert.equal(tiny.cultures.length, 1);
  assert.equal(tiny.states.length, 1);
  assert.equal(generatePeoples(one, { seed: 1, cultures: 0, states: 3 }).states.length, 1);
});
