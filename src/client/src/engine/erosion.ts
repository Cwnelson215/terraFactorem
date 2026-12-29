import { accumulate, findDrainage } from "./drainage";
import { createSeededNoise, fbm } from "./noise";
import { cellKm } from "./scale";
import type { Tectonics } from "./tectonics";
import type { GenerationParams } from "./types";

/** Years per step. The method stays stable however long this is. */
const STEP_YEARS = 500_000;
/** How easily rivers cut rock, at normal erosion. */
const ERODIBILITY = 5.5e-7;

/**
 * Let the land rise while rivers cut it down, for `steps` steps. Changes `elevation`.
 *
 * This is the stream power law, the standard model of river erosion:
 * cutting speed = erodibility x sqrt(upstream water) x slope. Working upstream
 * from the sea allows an exact solution per step (Braun & Willett, 2013).
 * Hollows fill with sediment, but sediment isn't otherwise tracked.
 */
export function erode(
  params: GenerationParams,
  elevation: Float32Array,
  { sea, uplift }: Pick<Tectonics, "sea" | "uplift">,
  steps: number,
  /** Rain relative to average, per cell. Even everywhere if left out. */
  rain?: Float32Array
): void {
  const { width, height, seed } = params;
  const km = cellKm(params);
  const cellMeters = km * 1000;
  const cellArea = cellMeters ** 2;

  // Harder and softer rock, which also keeps valleys from looking too regular
  const rock = createSeededNoise(seed + 808);
  const erodibility = new Float32Array(elevation.length);
  for (let cell = 0; cell < elevation.length; cell++) {
    if (sea[cell]) continue;
    const hardness = fbm(
      rock,
      (cell % width) * km,
      Math.floor(cell / width) * km,
      5,
      0.6,
      2,
      325
    );
    erodibility[cell] = ERODIBILITY * params.erosion * Math.exp(1.1 * hardness);
  }

  for (let step = 0; step < steps; step++) {
    const drainage = findDrainage(elevation, sea, width, height);
    const { filled, downstream, order } = drainage;
    const water = accumulate(drainage, (cell) => cellArea * (rain ? rain[cell] : 1));
    for (const cell of order) {
      const next = downstream[cell];
      if (next === -1) {
        elevation[cell] = filled[cell];
        continue;
      }
      const risen = filled[cell] + uplift[cell] * STEP_YEARS;
      const dx = Math.abs((cell % width) - (next % width));
      const straight = dx === 0 || Math.abs(cell - next) === 1;
      const distance = cellMeters * (straight ? 1 : Math.SQRT2);
      const cut = (erodibility[cell] * Math.sqrt(water[cell]) * STEP_YEARS) / distance;
      const base = sea[next] ? 0 : elevation[next];
      elevation[cell] = (risen + cut * base) / (1 + cut);
    }
  }
}
