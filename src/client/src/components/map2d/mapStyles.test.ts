import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_SKIN, SKINS, parseSkin } from "../../skins";
import { distanceTo } from "./fields";
import { MAP_STYLES, PATTERN_COUNT, patternInk } from "./mapStyles";

test("a missing or unknown stored skin falls back to the default", () => {
  assert.equal(DEFAULT_SKIN, "relief");
  for (const value of [null, undefined, "", "neon"]) assert.equal(parseSkin(value), "relief");
  for (const { id } of SKINS) assert.equal(parseSkin(id), id);
});

test("every skin has its own map background", () => {
  const backgrounds = SKINS.map(({ id }) => MAP_STYLES[id].background);
  assert.equal(new Set(backgrounds).size, SKINS.length);
});

test("one-ink patterns all differ, so holders can be told apart", () => {
  const drawn = Array.from({ length: PATTERN_COUNT }, (_, pattern) => {
    let ink = "";
    for (let y = 0; y < 45; y++) for (let x = 0; x < 45; x++) ink += patternInk(pattern, x, y) + ",";
    return ink;
  });
  assert.equal(new Set(drawn).size, PATTERN_COUNT);
});

test("distances spread out from their sources", () => {
  const distance = distanceTo(5, 4, (cell) => cell === 0);
  assert.equal(distance[0], 0);
  assert.equal(distance[4], 4);
  assert.ok(Math.abs(distance[5 * 3 + 3] - 3 * Math.SQRT2) < 1e-5);
});
