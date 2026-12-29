import type { BiomeType } from "../engine/types";

const BIOME_COLORS: Record<BiomeType, [number, number, number]> = {
  deep_water: [38, 70, 120],
  shallow_water: [88, 138, 178],
  lake: [82, 134, 178],
  ice: [236, 242, 246],
  tundra: [158, 162, 142],
  mountain: [142, 134, 126],
  taiga: [74, 108, 86],
  forest: [88, 134, 72],
  temperate_rainforest: [52, 110, 78],
  shrubland: [158, 158, 92],
  grassland: [146, 172, 92],
  steppe: [190, 178, 118],
  desert: [220, 198, 146],
  savanna: [182, 172, 86],
  tropical_forest: [82, 138, 58],
  rainforest: [40, 104, 52],
};

export function biomeToColor(biome: BiomeType): [number, number, number] {
  return BIOME_COLORS[biome];
}
