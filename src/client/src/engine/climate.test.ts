import assert from "node:assert/strict";
import { test } from "node:test";
import { generateClimate } from "./climate";
import { generateOcean } from "./ocean";
import { DEFAULT_PARAMS } from "./types";

test("windward slopes are wetter than land behind the mountains", () => {
  const width = 128;
  const params = { ...DEFAULT_PARAMS, width, height: width, latitude: 48 };
  const sea = new Uint8Array(width * width);
  const elevation = new Float32Array(width * width);
  for (let cell = 0; cell < sea.length; cell++) {
    const x = cell % width;
    sea[cell] = x < 40 ? 1 : 0;
    elevation[cell] = x < 40 ? -3000 : x >= 52 && x < 60 ? 3000 : 200;
  }
  const { rainJuly, rainJanuary } = generateClimate(
    params,
    elevation,
    sea,
    generateOcean(params, sea)
  );
  const rainAt = (x: number) => rainJuly[64 * width + x] + rainJanuary[64 * width + x];
  assert.ok(rainAt(51) > 1.5 * rainAt(70), `${rainAt(51)} vs ${rainAt(70)}`);
});

test("currents warm east coasts and chill west coasts, as on Earth", () => {
  const width = 128;
  for (const latitude of [30, -30]) {
    const params = { ...DEFAULT_PARAMS, width, height: width, latitude };
    const sea = new Uint8Array(width * width).fill(1);
    for (let y = 10; y < 118; y++) sea.fill(0, y * width + 40, y * width + 88);
    const ocean = generateOcean(params, sea);
    const cell = params.sizeKm / width;
    // The latitude of 20 degrees, on the equator side of the map's middle
    const y = params.sizeKm / 2 + Math.sign(latitude) * 10 * 111;
    const west = ocean.anomalyAt(38.5 * cell, y);
    const east = ocean.anomalyAt(89.5 * cell, y);
    assert.ok(west < -0.5 && east > 0.3, `${latitude}: west ${west}, east ${east}`);
  }
});
