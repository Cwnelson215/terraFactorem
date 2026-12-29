import type { Climate } from "./climate";
import type { BiomeType } from "./types";

/** Rain, in mm a year, below which a place counts as dry (Köppen's rule). */
export function drynessLimit(climate: Climate, cell: number): number {
  const { temperature, rainJuly, rainJanuary } = climate;
  const total = rainJuly[cell] + rainJanuary[cell];
  const summerShare = summerRain(climate, cell) / Math.max(1, total);
  const extra = summerShare > 0.7 ? 280 : summerShare > 0.3 ? 140 : 0;
  return Math.max(0, 20 * temperature[cell] + extra);
}

export function isDry(climate: Climate, cell: number): boolean {
  return climate.rainJuly[cell] + climate.rainJanuary[cell] < drynessLimit(climate, cell);
}

/** Whichever half of the year is hot depends on the hemisphere; see `northern`. */
function summerRain(climate: Climate, cell: number): number {
  return climate.northern(cell) ? climate.rainJuly[cell] : climate.rainJanuary[cell];
}

/**
 * Land biome from climate, following the Köppen system, which geographers use to
 * predict real vegetation.
 */
export function landBiome(climate: Climate, cell: number, elevation: number): BiomeType {
  const mean = climate.temperature[cell];
  const warmest = mean + climate.seasonality[cell];
  const coldest = mean - climate.seasonality[cell];
  const rain = climate.rainJuly[cell] + climate.rainJanuary[cell];

  if (warmest < 0) return "ice";
  if (warmest < 10) return elevation > 1500 ? "mountain" : "tundra";

  const limit = drynessLimit(climate, cell);
  if (rain < limit * 0.5) return "desert";
  if (rain < limit) return "steppe";

  if (coldest >= 18) {
    const driestMonth = Math.min(climate.rainJuly[cell], climate.rainJanuary[cell]) / 6;
    if (driestMonth >= 60) return "rainforest";
    return driestMonth >= 100 - rain / 25 ? "tropical_forest" : "savanna";
  }
  if (coldest < -3 && warmest < 17) return "taiga";
  if (coldest >= -3) {
    const summer = summerRain(climate, cell);
    if (summer < (rain - summer) / 2 && warmest > 20) return "shrubland";
    if (rain > 1500) return "temperate_rainforest";
  }
  return rain < limit * 1.3 ? "grassland" : "forest";
}
