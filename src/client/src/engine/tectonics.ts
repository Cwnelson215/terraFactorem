import alea from "../../alea";
import { bell, blur, clamp, eachGroup, smoothstep } from "./grid";
import { createSeededNoise, fbm } from "./noise";
import { cellKm } from "./scale";
import type { GenerationParams } from "./types";

export interface Tectonics {
  /** Meters above sea level before erosion. Sea cells are below 0. */
  elevation: Float32Array;
  /** 1 for sea, 0 for land. */
  sea: Uint8Array;
  /** How fast the land is rising, in meters per year. */
  uplift: Float32Array;
  /** How much a rift is pulling the land apart, from 0 to 1. */
  rift: Float32Array;
}

interface Plate {
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: number;
}

/** Rise of a fast continental collision, in meters per year. */
const MAX_UPLIFT = 4.5e-4;
/** Slow rise of old, quiet land. */
const BASE_UPLIFT = 2.5e-5;
/** Enclosed water smaller than this share of the map isn't a sea. */
const MIN_SEA_SHARE = 1 / 650;

/**
 * Lay out moving plates and continental crust, then raise land where plates meet:
 * wide ranges where continents collide, coastal ranges and trenches where sea
 * floor dives under a continent, island arcs where it dives under sea floor,
 * and rifts and ocean ridges where plates part.
 */
export function generateTectonics(params: GenerationParams): Tectonics {
  const { width, height, seed } = params;
  const total = width * height;
  const km = cellKm(params);
  const rng = alea(seed + 101);
  const plates = createPlates(params, rng);
  const plateAt = assignPlates(params, plates);
  const crust = generateCrust(params);
  const { source, other } = nearestBoundary(plateAt, width, height);

  // Threshold for continental crust: a bit more than the land, leaving a shelf
  const crustEdge = percentile(crust, 1 - Math.min(0.95, params.landShare * 1.1));
  const crustSpread = Math.max(1e-6, percentile(crust, 0.98) - crustEdge);
  const isContinent = (cell: number) => crust[cell] > crustEdge;

  const rough = createSeededNoise(seed + 202);
  const lift = new Float32Array(total);
  const shift = new Float32Array(total);
  const riftRaw = new Float32Array(total);
  for (let cell = 0; cell < total; cell++) {
    const from = source[cell];
    if (from === -1) continue;
    const x = cell % width;
    const y = Math.floor(cell / width);
    const boundaryX = from % width;
    const boundaryY = Math.floor(from / width);
    const distance = Math.hypot(x - boundaryX, y - boundaryY) * km;
    const mine = plateAt[cell];
    const theirs = plateAt[from] === mine ? other[from] : plateAt[from];
    const closing = closingSpeed(plates[mine], plates[theirs], boundaryX, boundaryY, height);
    const vary = 0.65 + 0.7 * (0.5 + 0.5 * fbm(rough, x * km, y * km, 3, 0.5, 2, 490));

    const here = isContinent(cell);
    const farSide = clampCell(
      boundaryX + (boundaryX - x) * 0.3,
      boundaryY + (boundaryY - y) * 0.3,
      width,
      height
    );
    const there = isContinent(farSide);
    if (closing > 0) {
      if (here && there) {
        lift[cell] = closing * vary * bell(distance, 0, 330);
      } else if (here) {
        lift[cell] = closing * vary * 0.85 * bell(distance, 170, 170);
      } else if (there) {
        shift[cell] = -3000 * closing * bell(distance, 40, 90);
      } else if (mine < theirs) {
        // Volcanoes, so islands instead of a continuous wall
        const islands = smoothstep(-0.15, 0.45, fbm(rough, x * km, y * km, 4, 0.55, 2, 300));
        shift[cell] = 5600 * closing * islands * bell(distance, 130, 90);
        lift[cell] = closing * 0.6 * islands * bell(distance, 130, 90);
      } else {
        shift[cell] = -3000 * closing * bell(distance, 40, 90);
      }
    } else if (here) {
      riftRaw[cell] = -closing * bell(distance, 0, 90);
    } else {
      shift[cell] = -1500 * closing * bell(distance, 0, 300);
    }
  }
  const liftSmooth = blur(lift, width, height, Math.round(35 / km));
  const shiftSmooth = blur(shift, width, height, Math.round(20 / km));
  const rift = blur(riftRaw, width, height, Math.round(20 / km));

  const elevation = new Float32Array(total);
  for (let cell = 0; cell < total; cell++) {
    const depth = (crust[cell] - crustEdge) / crustSpread;
    // Thick continental crust floats high and sea floor sits low, with a steep
    // slope between them
    const base = depth > 0 ? 20 + 480 * depth : -4200 * smoothstep(0, 0.55, -depth);
    elevation[cell] =
      base + shiftSmooth[cell] + 1800 * liftSmooth[cell] - 350 * rift[cell];
  }
  const seaLevel = percentile(elevation, 1 - params.landShare);
  const sea = new Uint8Array(total);
  for (let cell = 0; cell < total; cell++) {
    elevation[cell] -= seaLevel;
    sea[cell] = elevation[cell] <= 0 ? 1 : 0;
  }
  removePonds(elevation, sea, width, height);

  // Worn-down ranges from older collisions, away from today's boundaries
  const old = createSeededNoise(seed + 303);
  const uplift = new Float32Array(total);
  for (let cell = 0; cell < total; cell++) {
    if (sea[cell]) continue;
    const x = cell % width;
    const y = Math.floor(cell / width);
    const ridge = 1 - Math.abs(fbm(old, x * km, y * km, 3, 0.5, 2, 1900));
    const ancient = 0.13 * smoothstep(0.86, 1, ridge);
    uplift[cell] =
      BASE_UPLIFT * (0.6 + 0.8 * (0.5 + 0.5 * fbm(rough, x * km, y * km, 3, 0.5, 2, 870))) +
      MAX_UPLIFT * Math.max(ancient, liftSmooth[cell]);
  }
  return { elevation, sea, uplift, rift };
}

/** Turn small enclosed patches of sea into land. */
export function removePonds(
  elevation: Float32Array,
  sea: Uint8Array,
  width: number,
  height: number
): void {
  const smallest = width * height * MIN_SEA_SHARE;
  eachGroup(width, height, (cell) => sea[cell] === 1, (cells, touchesEdge) => {
    if (touchesEdge || cells.length >= smallest) return;
    for (const cell of cells) {
      sea[cell] = 0;
      elevation[cell] = 1;
    }
  });
}

function createPlates({ plates, width, height }: GenerationParams, rng: () => number): Plate[] {
  return Array.from({ length: plates }, () => {
    const heading = rng() * Math.PI * 2;
    const speed = 0.4 + rng() * 0.6;
    return {
      x: rng() * width,
      y: rng() * height,
      vx: Math.cos(heading) * speed,
      vy: Math.sin(heading) * speed,
      spin: (rng() - 0.5) * 1.2,
    };
  });
}

/** Each cell joins the nearest plate, with the space bent so borders curve. */
function assignPlates(params: GenerationParams, plates: Plate[]): Int32Array {
  const { width, height, seed } = params;
  const bendX = createSeededNoise(seed + 404);
  const bendY = createSeededNoise(seed + 505);
  const result = new Int32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const px = x + width * 0.12 * fbm(bendX, x, y, 4, 0.5, 2, width * 0.4);
      const py = y + width * 0.12 * fbm(bendY, x, y, 4, 0.5, 2, width * 0.4);
      let best = 0;
      let bestDistance = Infinity;
      plates.forEach((plate, i) => {
        const distance = (px - plate.x) ** 2 + (py - plate.y) ** 2;
        if (distance < bestDistance) {
          best = i;
          bestDistance = distance;
        }
      });
      result[y * width + x] = best;
    }
  }
  return result;
}

/** Where the light, thick rock of continents is. Higher is more continental. */
function generateCrust(params: GenerationParams): Float32Array {
  const { width, height, seed, mapType, oceanEdges } = params;
  const rng = alea(seed + 606);
  const noise = createSeededNoise(seed + 707);
  const coast = createSeededNoise(seed + 717);
  const islands = Array.from({ length: 6 + Math.floor(rng() * 5) }, () => ({
    x: 0.15 + rng() * 0.7,
    y: 0.15 + rng() * 0.7,
    size: 0.08 + rng() * 0.12,
  }));
  const middle = { x: 0.42 + rng() * 0.16, y: 0.42 + rng() * 0.16 };
  const noiseScale = width * (mapType === "archipelago" ? 0.22 : 0.42);

  const crust = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = x / width;
      const v = y / height;
      let shape: number;
      if (mapType === "archipelago") {
        shape = Math.max(
          ...islands.map((i) => bell(Math.hypot(u - i.x, v - i.y), 0, i.size * 1.6))
        );
      } else {
        const reach = mapType === "pangaea" ? 0.55 : 0.36;
        shape = 1.3 * bell(Math.hypot(u - middle.x, v - middle.y), 0, reach);
      }
      let value = shape + 1.15 * fbm(noise, x, y, 7, 0.52, 2.05, noiseScale);
      if (oceanEdges) {
        // A rounded square, bent by noise so that coasts don't follow it
        const edge = Math.cbrt(Math.abs(2 * u - 1) ** 3 + Math.abs(2 * v - 1) ** 3);
        const bent = edge + 0.3 * fbm(coast, x, y, 4, 0.55, 2, width * 0.3);
        value -= 2.4 * smoothstep(0.55, 1.05, bent) + 4 * smoothstep(0.88, 0.98, edge);
      }
      crust[y * width + x] = value;
    }
  }
  return crust;
}

/** For each cell, the closest cell on a plate border, and the plate across it. */
function nearestBoundary(plateAt: Int32Array, width: number, height: number) {
  const total = plateAt.length;
  const source = new Int32Array(total).fill(-1);
  const other = new Int32Array(total).fill(-1);
  const queue: number[] = [];
  for (let cell = 0; cell < total; cell++) {
    const x = cell % width;
    const near = [
      x > 0 ? cell - 1 : cell,
      x < width - 1 ? cell + 1 : cell,
      cell >= width ? cell - width : cell,
      cell < total - width ? cell + width : cell,
    ].find((next) => plateAt[next] !== plateAt[cell]);
    if (near === undefined) continue;
    source[cell] = cell;
    other[cell] = plateAt[near];
    queue.push(cell);
  }
  for (let i = 0; i < queue.length; i++) {
    const cell = queue[i];
    const x = cell % width;
    const y = Math.floor(cell / width);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const next = ny * width + nx;
        if (source[next] !== -1 || plateAt[next] !== plateAt[cell]) continue;
        source[next] = source[cell];
        queue.push(next);
      }
    }
  }
  return { source, other };
}

/** How fast two plates approach at a point, from -1 (parting) to 1 (colliding). */
function closingSpeed(a: Plate, b: Plate, x: number, y: number, size: number): number {
  const velocity = (plate: Plate) => ({
    x: plate.vx - (plate.spin * (y - plate.y)) / size,
    y: plate.vy + (plate.spin * (x - plate.x)) / size,
  });
  const va = velocity(a);
  const vb = velocity(b);
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const closing = ((va.x - vb.x) * (b.x - a.x) + (va.y - vb.y) * (b.y - a.y)) / length;
  return clamp(closing / 1.2, -1, 1);
}

function clampCell(x: number, y: number, width: number, height: number): number {
  return (
    clamp(Math.round(y), 0, height - 1) * width + clamp(Math.round(x), 0, width - 1)
  );
}

function percentile(values: Float32Array, share: number): number {
  const sorted = Float32Array.from(values).sort();
  return sorted[clamp(Math.floor(share * sorted.length), 0, sorted.length - 1)];
}
