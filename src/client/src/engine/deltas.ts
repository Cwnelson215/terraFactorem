import { clamp, eachGroup } from "./grid";
import { MinHeap } from "./heap";
import { createSeededNoise, fbm } from "./noise";
import { cellKm } from "./scale";
import type { GenerationParams, River } from "./types";

/** Deltas can't build out into water deeper than this, in meters. */
const MAX_DEPTH = 1000;
/** Water this deep takes twice the sediment to fill as the shallowest does. */
const DOUBLE_COST_DEPTH = 150;
const MIN_CELLS = 6;
/** The most of any one sea that all its deltas together may fill. */
const MAX_SEA_SHARE = 0.08;

/**
 * Build new land where large rivers drop their sediment in shallow sea, and split
 * the river into branches across it. Changes everything passed in, and returns
 * 1 for each delta cell.
 */
export function buildDeltas(
  params: GenerationParams,
  elevation: Float32Array,
  sea: Uint8Array,
  rivers: River[],
  flow: Float32Array
): Uint8Array {
  const { width, height } = params;
  const lobes = createSeededNoise(params.seed + 1212);
  const delta = new Uint8Array(elevation.length);
  const branches: River[] = [];
  /** Which body of water each cell is in, and how many cells of each may be filled. */
  const bodyAt = new Int32Array(elevation.length);
  const allowance: number[] = [];
  eachGroup(width, height, (cell) => sea[cell] === 1, (cells) => {
    for (const cell of cells) bodyAt[cell] = allowance.length;
    allowance.push(cells.length * MAX_SEA_SHARE);
  });

  const neighbors = (cell: number): number[] => {
    const x = cell % width;
    const y = Math.floor(cell / width);
    const result: number[] = [];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if ((dx || dy) && nx >= 0 && ny >= 0 && nx < width && ny < height) {
          result.push(ny * width + nx);
        }
      }
    }
    return result;
  };
  const apart = (a: number, b: number) =>
    Math.hypot((a % width) - (b % width), Math.floor(a / width) - Math.floor(b / width));

  // Largest first, so that small rivers don't use up a sea's allowance
  const byFlow = [...rivers].sort((a, b) => b.flow[0] - a.flow[0]);
  for (const river of byFlow) {
    const apex = river.cells[0];
    if (!sea[apex] || elevation[apex] < -MAX_DEPTH) continue;
    // Roughly fits the Po, Rhone, Mississippi, and Ganges, in square km
    const areaKm = 0.06 * river.flow[0] ** 1.37;
    const size = Math.round(
      Math.min(areaKm / cellKm(params) ** 2, allowance[bodyAt[apex]])
    );
    if (size < MIN_CELLS) continue;

    // Fan out from the mouth until the sediment runs out
    const radius = 1.3 * Math.sqrt((2 * size) / Math.PI);
    let sediment = size;
    const parent = new Map<number, number>([[apex, -1]]);
    const cells: number[] = [];
    const heap = new MinHeap<number>();
    heap.push(0, apex);
    while (heap.size > 0 && sediment > 0) {
      const { value: cell } = heap.pop()!;
      cells.push(cell);
      sediment -= 1 - elevation[cell] / DOUBLE_COST_DEPTH;
      for (const next of neighbors(cell)) {
        if (parent.has(next) || !sea[next] || elevation[next] < -MAX_DEPTH) continue;
        const distance = apart(apex, next);
        if (distance > radius) continue;
        parent.set(next, cell);
        const x = next % width;
        const y = Math.floor(next / width);
        heap.push(distance * (1 + 0.5 * fbm(lobes, x, y, 2, 0.5, 2, 3 + radius / 2)), next);
      }
    }
    if (cells.length < MIN_CELLS) continue;
    allowance[bodyAt[apex]] -= cells.length;
    cells.forEach((cell, i) => {
      sea[cell] = 0;
      delta[cell] = 1;
      elevation[cell] = 1 + 2 * (1 - i / cells.length);
    });

    // Branches run to points spread along the new shore
    const shore = cells.filter((cell) => neighbors(cell).some((next) => sea[next]));
    const wanted = clamp(Math.round(2 * Math.log10(river.flow[0]) - 4), 2, 6);
    const mouths: number[] = [];
    while (mouths.length < wanted && shore.length > 0) {
      const spread = (cell: number) => Math.min(...[apex, ...mouths].map((m) => apart(cell, m)));
      const next = shore.reduce((a, b) => (spread(b) > spread(a) ? b : a));
      if (spread(next) < 2) break;
      mouths.push(next);
    }
    for (const mouth of mouths) {
      const path = [neighbors(mouth).find((next) => sea[next])!];
      for (let cell = mouth; cell !== -1; cell = parent.get(cell)!) path.push(cell);
      const share = river.flow[0] / mouths.length;
      for (const cell of path.slice(1)) flow[cell] = Math.max(flow[cell], share);
      branches.push({ cells: path, flow: path.map(() => share) });
    }
  }

  // The new land is slightly higher than the old mouths, so raise what drains to it
  for (const { cells } of rivers) {
    for (let i = 1; i < cells.length; i++) {
      elevation[cells[i]] = Math.max(elevation[cells[i]], elevation[cells[i - 1]]);
    }
  }
  rivers.push(...branches);
  return delta;
}
