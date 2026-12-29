/** Water comes first, so that isWater is a quick check. */
export const BIOMES = [
  "deep_water",
  "shallow_water",
  "lake",
  "wetland",
  "ice",
  "tundra",
  "mountain",
  "taiga",
  "forest",
  "temperate_rainforest",
  "shrubland",
  "grassland",
  "steppe",
  "desert",
  "savanna",
  "tropical_forest",
  "rainforest",
] as const;
export type BiomeType = (typeof BIOMES)[number];

/** Biomes are stored as their position in BIOMES: maps have a million cells. */
export const biomeCode = Object.fromEntries(
  BIOMES.map((biome, code) => [biome, code])
) as Record<BiomeType, number>;

export function isWater(code: number): boolean {
  return code <= biomeCode.lake;
}

export const MAP_TYPES = ["continent", "archipelago", "pangaea"] as const;
export type MapType = (typeof MAP_TYPES)[number];

export interface GenerationParams {
  seed: number;
  width: number;
  height: number;
  mapType: MapType;
  /** Share of the map that is land, from 0 to 1. */
  landShare: number;
  /** Whether sea surrounds the land, rather than land running off the map. */
  oceanEdges: boolean;
  /** Number of tectonic plates. */
  plates: number;
  /** How worn down the land is; 1 is normal. */
  erosion: number;
  /** Distance from the top of the map to the bottom. */
  sizeKm: number;
  /** Degrees north of the equator at the middle of the map; negative is south. */
  latitude: number;
  /** °C warmer or colder than Earth. */
  temperature: number;
  /** Rain compared to Earth; 1 is the same. */
  rainfall: number;
}

/** A river from its mouth up to its source, following the largest branch. */
export interface River {
  cells: number[];
  /** Cubic meters per second at each cell. */
  flow: number[];
}

export interface RegionLink {
  to: number;
  /** In cells: between centers by land, between coasts by sea. */
  distance: number;
  sea: boolean;
}

/** A small piece of land, the smallest area a culture or state can hold. */
export interface Region {
  id: number;
  /** A land cell near the middle. */
  x: number;
  y: number;
  /** Land cells. */
  size: number;
  /** The most common biome. */
  biome: BiomeType;
  /** The largest river flow through it, in cubic meters per second. */
  river: number;
  links: RegionLink[];
}

export interface RegionMap {
  /** Typical distance between neighboring regions, in cells. */
  spacing: number;
  /** Region per cell. Water gets the nearest region; -1 only if there are none. */
  regionAt: Int32Array;
  regions: Region[];
}

export interface MapData {
  sizeKm: number;
  width: number;
  height: number;
  /** Meters above sea level; negative under the sea. */
  elevation: Float32Array;
  /** Positions in BIOMES. */
  biomes: Uint8Array;
  rivers: River[];
  regionMap: RegionMap;
}

/** A good share of land for each map type. */
export const LAND_SHARES: Record<MapType, number> = {
  continent: 0.36,
  archipelago: 0.2,
  pangaea: 0.55,
};

export const DEFAULT_PARAMS: GenerationParams = {
  seed: 42,
  width: 1024,
  height: 1024,
  mapType: "continent",
  landShare: LAND_SHARES.continent,
  oceanEdges: true,
  plates: 9,
  erosion: 1,
  sizeKm: 5500,
  latitude: 40,
  temperature: 0,
  rainfall: 1,
};
