import { accumulate, findDrainage } from "./drainage";
import { bell, eachGroup, smoothstep } from "./grid";
import { createSeededNoise, fbm } from "./noise";
import { cellKm } from "./scale";
import type { Climate } from "./climate";
import type { GenerationParams, River } from "./types";

/** Smallest flow counted as a river, in cubic meters per second. Closer maps show smaller ones. */
export function minRiverFlow(sizeKm: number): number {
  return (120 * sizeKm) / 5500;
}

const MIN_LAKE_DEPTH = 8;
const MIN_LAKE_SIZE = 4;

export interface Hydrology {
  rivers: River[];
  /** 1 for lake cells. */
  lake: Uint8Array;
  /** Cubic meters per second through each land cell. */
  flow: Float32Array;
}

/**
 * Scrape hollows where ice-age glaciers were, and deepen rifts. River erosion
 * alone leaves no lakes; these are how most real ones formed. Changes `elevation`.
 */
export function carveLakeBasins(
  params: GenerationParams,
  elevation: Float32Array,
  sea: Uint8Array,
  rift: Float32Array,
  climate: Climate
): void {
  const { width, seed } = params;
  const km = cellKm(params);
  const scrape = createSeededNoise(seed + 909);
  for (let cell = 0; cell < elevation.length; cell++) {
    if (sea[cell]) continue;
    const x = cell % width;
    const y = Math.floor(cell / width);
    const glacier = 1 - smoothstep(-1, 6, climate.temperature[cell]);
    const hollow = smoothstep(0.12, 0.5, fbm(scrape, x * km, y * km, 4, 0.5, 2, 120));
    const depth = 90 * glacier * hollow + 260 * bell(rift[cell], 1, 0.45) * hollow;
    elevation[cell] = Math.max(1, elevation[cell] - depth);
  }
}

/** Route rain that doesn't evaporate downhill. Fills lakes, changing `elevation`. */
export function generateRivers(
  params: GenerationParams,
  elevation: Float32Array,
  sea: Uint8Array,
  climate: Climate,
  isDry: (cell: number) => boolean
): Hydrology {
  const { width, height } = params;
  const drainage = findDrainage(elevation, sea, width, height);
  const { filled, downstream, order } = drainage;

  const lake = new Uint8Array(elevation.length);
  eachGroup(
    width,
    height,
    (cell) => !sea[cell] && filled[cell] - elevation[cell] > MIN_LAKE_DEPTH && !isDry(cell),
    (cells) => {
      if (cells.length < MIN_LAKE_SIZE) return;
      for (const cell of cells) {
        lake[cell] = 1;
        elevation[cell] = filled[cell];
      }
    }
  );

  // 1 mm a year over 1 square km is 1,000 cubic meters a year
  const toFlow = (cellKm(params) ** 2 * 1000) / (365.25 * 86400);
  const flow = accumulate(drainage, (cell) => runoff(climate, cell) * toFlow);

  const smallest = minRiverFlow(params.sizeKm);

  // Trace each river up from its mouth along the largest branch
  const upstream = new Map<number, number[]>();
  const mouths: number[] = [];
  for (const cell of order) {
    if (flow[cell] < smallest) continue;
    // Rivers fill the hollows they cross with sediment
    elevation[cell] = filled[cell];
    const next = downstream[cell];
    if (next === -1 || sea[next]) mouths.push(cell);
    else if (upstream.has(next)) upstream.get(next)!.push(cell);
    else upstream.set(next, [cell]);
  }
  const rivers: River[] = [];
  const starts = mouths;
  for (let i = 0; i < starts.length; i++) {
    const river: River = { cells: [], flow: [] };
    const outlet = downstream[starts[i]];
    if (outlet !== -1) {
      river.cells.push(outlet);
      river.flow.push(flow[starts[i]]);
    }
    let cell: number | undefined = starts[i];
    while (cell !== undefined) {
      river.cells.push(cell);
      river.flow.push(flow[cell]);
      const branches: number[] = (upstream.get(cell) ?? []).sort((a, b) => flow[b] - flow[a]);
      starts.push(...branches.slice(1));
      cell = branches[0];
    }
    if (river.cells.length >= 4) rivers.push(river);
  }
  return { rivers, lake, flow };
}

/** mm a year left after evaporation, from rain and temperature (Turc's formula). */
function runoff(climate: Climate, cell: number): number {
  const rain = climate.rainJuly[cell] + climate.rainJanuary[cell];
  const t = Math.max(0, climate.temperature[cell]);
  const limit = 300 + 25 * t + 0.05 * t ** 3;
  return Math.max(0, rain - rain / Math.sqrt(0.9 + (rain / limit) ** 2));
}
