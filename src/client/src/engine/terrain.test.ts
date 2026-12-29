import assert from "node:assert/strict";
import { test } from "node:test";
import { generateMap } from "./generateMap";
import { BIOMES, DEFAULT_PARAMS, biomeCode, isWater } from "./types";

const map = generateMap(DEFAULT_PARAMS);

test("rivers run downhill and grow toward the sea", () => {
  assert.ok(map.rivers.length > 20);
  for (const { cells, flow } of map.rivers) {
    for (let i = 1; i < cells.length; i++) {
      assert.ok(map.elevation[cells[i]] >= map.elevation[cells[i - 1]]);
      if (i > 1) assert.ok(flow[i] <= flow[i - 1]);
    }
  }
});

test("land share and latitude do what they say", () => {
  const small = { ...DEFAULT_PARAMS, width: 128, height: 128 };
  const share = (biomes: Uint8Array, ...names: string[]) =>
    biomes.filter((b) => names.includes(BIOMES[b])).length / biomes.length;
  const land = (biomes: Uint8Array) => 1 - share(biomes, "deep_water", "shallow_water");
  const tropics = generateMap({ ...small, latitude: 0 }).biomes;
  const north = generateMap({ ...small, latitude: 60 }).biomes;
  assert.ok(Math.abs(land(tropics) - small.landShare) < 0.04);
  assert.ok(share(tropics, "rainforest", "savanna", "tropical_forest") > 0.08);
  assert.equal(share(north, "rainforest", "savanna", "tropical_forest"), 0);
  assert.ok(share(north, "taiga", "tundra", "ice", "mountain") > 0.1);
});

test("large rivers build deltas that branch to the sea", () => {
  const { biomes, rivers } = map;
  const wetland = biomes.filter((b) => b === biomeCode.wetland).length;
  assert.ok(wetland > 20);
  const branches = rivers.filter(({ cells }) => biomes[cells[1]] === biomeCode.wetland);
  assert.ok(branches.length >= 2);
  assert.ok(branches.some(({ cells }) => isWater(biomes[cells[0]])));
});
