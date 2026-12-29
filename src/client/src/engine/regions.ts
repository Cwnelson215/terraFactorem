import alea from "../../alea";
import { MinHeap } from "./heap";
import type { BiomeType, RegionLink, RegionMap } from "./types";

/** Land smaller than this many cells joins the nearest region instead of being one. */
const MIN_ISLAND_SIZE = 12;

export function isWater(biome: BiomeType): boolean {
  return biome === "deep_water" || biome === "shallow_water" || biome === "lake";
}

/**
 * Split the land into small regions that cultures and states can hold.
 *
 * Saved worlds refer to regions by number, so any change to this algorithm
 * scrambles their territory; see WORLD_FORMAT_VERSION.
 */
export function generateRegions(
  biomes: readonly BiomeType[],
  flow: Float32Array,
  width: number,
  height: number,
  seed: number
): RegionMap {
  const total = width * height;
  const rng = alea(seed + 4242);
  const spacing = Math.max(4, Math.round(Math.sqrt(total) / 32));
  const regionAt = new Int32Array(total).fill(-1);

  const neighbors = (cell: number): number[] => {
    const x = cell % width;
    const result: number[] = [];
    if (x > 0) result.push(cell - 1);
    if (x < width - 1) result.push(cell + 1);
    if (cell >= width) result.push(cell - width);
    if (cell < total - width) result.push(cell + width);
    return result;
  };

  // Landmasses big enough to hold regions
  const landmass = new Int32Array(total).fill(-1);
  const landmasses: { firstCell: number; big: boolean; seeded: boolean }[] = [];
  for (let start = 0; start < total; start++) {
    if (landmass[start] !== -1 || isWater(biomes[start])) continue;
    const id = landmasses.length;
    const cells = [start];
    landmass[start] = id;
    for (let i = 0; i < cells.length; i++) {
      for (const next of neighbors(cells[i])) {
        if (landmass[next] === -1 && !isWater(biomes[next])) {
          landmass[next] = id;
          cells.push(next);
        }
      }
    }
    landmasses.push({ firstCell: start, big: cells.length >= MIN_ISLAND_SIZE, seeded: false });
  }

  // One region per jittered grid point on land, plus one for each island missed
  const heap = new MinHeap<number>();
  let count = 0;
  const addSeed = (cell: number) => {
    if (regionAt[cell] !== -1) return;
    regionAt[cell] = count++;
    heap.push(0, cell);
  };
  for (let gy = 0; gy < height; gy += spacing) {
    for (let gx = 0; gx < width; gx += spacing) {
      const x = Math.min(width - 1, gx + Math.floor(rng() * spacing));
      const y = Math.min(height - 1, gy + Math.floor(rng() * spacing));
      const mass = landmasses[landmass[y * width + x]];
      if (!mass?.big) continue;
      mass.seeded = true;
      addSeed(y * width + x);
    }
  }
  for (const mass of landmasses) {
    if (mass.big && !mass.seeded) addSeed(mass.firstCell);
  }

  // Grow over land. Random step costs keep the borders from being straight.
  const stepCost = Float32Array.from({ length: total }, () => 0.5 + rng());
  while (heap.size > 0) {
    const { priority, value: cell } = heap.pop()!;
    for (const next of neighbors(cell)) {
      if (regionAt[next] !== -1 || isWater(biomes[next])) continue;
      regionAt[next] = regionAt[cell];
      heap.push(priority + stepCost[next], next);
    }
  }

  // Centers and main biomes, from land cells only
  const sums = Array.from({ length: count }, () => ({
    x: 0,
    y: 0,
    size: 0,
    river: 0,
    biomes: new Map<BiomeType, number>(),
  }));
  const landCells: number[] = [];
  for (let cell = 0; cell < total; cell++) {
    if (regionAt[cell] === -1) continue;
    landCells.push(cell);
    const sum = sums[regionAt[cell]];
    sum.x += cell % width;
    sum.y += Math.floor(cell / width);
    sum.size++;
    sum.river = Math.max(sum.river, flow[cell]);
    sum.biomes.set(biomes[cell], (sum.biomes.get(biomes[cell]) ?? 0) + 1);
  }
  const nearest = sums.map(() => ({ cell: 0, distance: Infinity }));
  for (const cell of landCells) {
    const region = regionAt[cell];
    const sum = sums[region];
    const distance = Math.hypot(
      (cell % width) - sum.x / sum.size,
      Math.floor(cell / width) - sum.y / sum.size
    );
    if (distance < nearest[region].distance) nearest[region] = { cell, distance };
  }

  // Grow over water, so every cell has a nearest region and coasts can meet
  const seaDistance = new Int32Array(total);
  const queue = landCells;
  for (let i = 0; i < queue.length; i++) {
    for (const next of neighbors(queue[i])) {
      if (regionAt[next] !== -1) continue;
      regionAt[next] = regionAt[queue[i]];
      seaDistance[next] = seaDistance[queue[i]] + 1;
      queue.push(next);
    }
  }

  const center = nearest.map(({ cell }) => ({
    x: cell % width,
    y: Math.floor(cell / width),
  }));
  const links = Array.from({ length: count }, () => new Map<number, RegionLink>());
  const connect = (a: number, b: number) => {
    const from = regionAt[a];
    const to = regionAt[b];
    if (from === to) return;
    const sea = seaDistance[a] > 0 || seaDistance[b] > 0;
    const known = links[from].get(to);
    if (known && !known.sea) return;
    const distance = sea
      ? seaDistance[a] + seaDistance[b] + 1
      : Math.hypot(center[from].x - center[to].x, center[from].y - center[to].y);
    if (known && sea && known.distance <= distance) return;
    links[from].set(to, { to, distance, sea });
    links[to].set(from, { to: from, distance, sea });
  };
  if (count > 0) {
    for (let cell = 0; cell < total; cell++) {
      if (cell % width < width - 1) connect(cell, cell + 1);
      if (cell < total - width) connect(cell, cell + width);
    }
  }

  return {
    spacing,
    regionAt,
    regions: sums.map((sum, id) => ({
      id,
      ...center[id],
      size: sum.size,
      biome: [...sum.biomes].reduce((a, b) => (b[1] > a[1] ? b : a))[0],
      river: sum.river,
      links: [...links[id].values()],
    })),
  };
}
