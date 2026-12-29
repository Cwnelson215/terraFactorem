import alea from "../../alea";
import { MinHeap } from "./heap";
import { createNamer, paletteColor, stateName } from "./names";
import type { BiomeType, Region, RegionMap } from "./types";

export interface PeoplesParams {
  seed: number;
  cultures: number;
  states: number;
}

export interface GeneratedCulture {
  id: string;
  name: string;
  color: string;
  language: number;
  regions: number[];
}

export interface GeneratedState {
  id: string;
  name: string;
  color: string;
  /** Null when there are no cultures. */
  cultureId: string | null;
  capital: number;
  regions: number[];
}

export interface Peoples {
  cultures: GeneratedCulture[];
  states: GeneratedState[];
}

/** How well land supports people, and how hard it is to spread across. */
const LAND: Record<BiomeType, { value: number; travel: number }> = {
  deep_water: { value: 0, travel: 1 },
  shallow_water: { value: 0, travel: 1 },
  lake: { value: 0, travel: 1 },
  wetland: { value: 12, travel: 1.2 },
  ice: { value: 0.2, travel: 6 },
  tundra: { value: 1, travel: 2.5 },
  mountain: { value: 0.5, travel: 5 },
  taiga: { value: 3, travel: 1.8 },
  forest: { value: 9, travel: 1.3 },
  temperate_rainforest: { value: 6, travel: 1.7 },
  shrubland: { value: 9, travel: 1 },
  grassland: { value: 10, travel: 1 },
  steppe: { value: 4, travel: 1 },
  desert: { value: 1, travel: 2.2 },
  savanna: { value: 6, travel: 1.1 },
  tropical_forest: { value: 6, travel: 1.6 },
  rainforest: { value: 3, travel: 2.4 },
};

/** Place cultures and states on the map. The same inputs always give the same result. */
export function generatePeoples(map: RegionMap, params: PeoplesParams): Peoples {
  const { regions, spacing } = map;
  const rng = alea(params.seed);
  const usedNames = new Set<string>();
  const unique = (make: () => string) => {
    let name = make();
    for (let i = 0; i < 20 && usedNames.has(name); i++) name = make();
    usedNames.add(name);
    return name;
  };
  const vary = () => 0.75 + rng() * 0.6;

  const homes = pickSpread(map, params.cultures, rng);
  const cultureColors = rng();
  const cultures: GeneratedCulture[] = homes.map((_, i) => {
    const language = Math.floor(rng() * 1e9);
    return {
      id: `culture-${params.seed}-${i + 1}`,
      name: unique(createNamer(language, rng)),
      color: paletteColor(i, cultureColors),
      language,
      regions: [],
    };
  });
  const cultureStrength = homes.map(vary);
  // Cultures settle everywhere, more slowly in land unlike their homeland.
  const cultureOf = spread(map, homes, Infinity, (i, to) => {
    const familiar = to.biome === regions[homes[i]].biome ? 1 : 1.6;
    return (LAND[to.biome].travel * familiar) / cultureStrength[i];
  });
  cultureOf.forEach((i, region) => i >= 0 && cultures[i].regions.push(region));

  const capitals = pickSpread(map, params.states, rng);
  const stateColors = rng();
  const states: GeneratedState[] = capitals.map((capital, i) => {
    const culture: GeneratedCulture | undefined = cultures[cultureOf[capital]];
    const language = culture?.language ?? Math.floor(rng() * 1e9);
    return {
      id: `state-${params.seed}-${i + 1}`,
      name: stateName(unique(createNamer(language, rng)), rng),
      color: paletteColor(i, stateColors),
      cultureId: culture?.id ?? null,
      capital,
      regions: [],
    };
  });
  const stateStrength = capitals.map(vary);
  // States have a limited reach, which leaves some wilderness between them.
  const land = regions.reduce((sum, region) => sum + region.size, 0);
  const reach =
    (1.6 * Math.sqrt(land / Math.max(1, capitals.length) / Math.PI)) / spacing;
  const stateOf = spread(map, capitals, reach, (i, to) => {
    const foreign = cultureOf[to.id] === cultureOf[capitals[i]] ? 1 : 2.5;
    return (LAND[to.biome].travel * foreign) / stateStrength[i];
  });
  stateOf.forEach((i, region) => i >= 0 && states[i].regions.push(region));

  return { cultures, states };
}

/** Pick good regions that aren't crowded together. */
function pickSpread(map: RegionMap, count: number, rng: () => number): number[] {
  const { regions, spacing } = map;
  const wanted = Math.min(count, regions.length);
  if (wanted <= 0) return [];
  const land = regions.reduce((sum, region) => sum + region.size, 0);
  const ranked = regions
    .map((region) => ({
      region,
      score:
        LAND[region.biome].value *
        Math.min(1, region.size / spacing ** 2) *
        (region.links.some((link) => link.sea) ? 1.3 : 1) *
        // Rivers bring water, food, and trade, most of all through dry land
        (1 + Math.min(1.5, Math.sqrt(region.river / 1500))) *
        (0.6 + rng() * 0.8),
    }))
    .sort((a, b) => b.score - a.score || a.region.id - b.region.id)
    .map(({ region }) => region);

  const chosen: Region[] = [];
  for (let gap = Math.sqrt(land / wanted); chosen.length < wanted; gap *= 0.8) {
    for (const region of ranked) {
      if (chosen.length === wanted) break;
      if (chosen.every((c) => Math.hypot(c.x - region.x, c.y - region.y) >= gap)) {
        if (!chosen.includes(region)) chosen.push(region);
      }
    }
  }
  return chosen.map((region) => region.id);
}

/**
 * Spread outward from each source at once; the cheapest arrival takes a region.
 * Returns the source index per region, or -1 where nothing got within `reach`.
 */
function spread(
  { regions, spacing }: RegionMap,
  sources: number[],
  reach: number,
  landCost: (source: number, to: Region) => number
): number[] {
  const owner = regions.map(() => -1);
  const heap = new MinHeap<{ source: number; region: number }>();
  sources.forEach((region, source) => heap.push(0, { source, region }));
  while (heap.size > 0) {
    const { priority, value } = heap.pop()!;
    if (owner[value.region] !== -1) continue;
    owner[value.region] = value.source;
    for (const link of regions[value.region].links) {
      if (owner[link.to] !== -1) continue;
      const crossing = link.sea ? 1 + (1.5 * link.distance) / spacing : link.distance / spacing;
      const cost = priority + crossing * landCost(value.source, regions[link.to]);
      if (cost <= reach) heap.push(cost, { source: value.source, region: link.to });
    }
  }
  return owner;
}
