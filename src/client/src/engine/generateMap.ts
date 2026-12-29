import { isDry, landBiome } from "./biomes";
import { generateClimate } from "./climate";
import { erode } from "./erosion";
import { generateRegions } from "./regions";
import { carveLakeBasins, generateRivers } from "./rivers";
import { generateTectonics } from "./tectonics";
import type { BiomeType, GenerationParams, MapData } from "./types";

/** Depth of the shallow sea around continents, in meters. */
const SHELF_DEPTH = 200;

/**
 * Generate a complete map. Each step uses the results of the ones before, in the
 * order nature does it: plates raise land, rivers wear it down, land and sea
 * shape the climate, and the climate decides what grows and where water flows.
 *
 * Saved worlds keep only the settings, so a change to the output here alters
 * existing maps; see WORLD_FORMAT_VERSION.
 */
export function generateMap(params: GenerationParams): MapData {
  const { width, height, seed } = params;
  const tectonics = generateTectonics(params);
  const { elevation, sea, rift } = tectonics;

  erode(params, elevation, tectonics, 26);
  // Rainier slopes wear down faster, so repeat with real rainfall
  const firstClimate = generateClimate(params, elevation, sea);
  const relativeRain = firstClimate.rainJuly.map((rain, cell) =>
    Math.max(0.1, (rain + firstClimate.rainJanuary[cell]) / 800)
  );
  erode(params, elevation, tectonics, 10, relativeRain);

  const climate = generateClimate(params, elevation, sea);
  carveLakeBasins(params, elevation, sea, rift, climate);
  const { rivers, lake, flow } = generateRivers(params, elevation, sea, climate, (cell) =>
    isDry(climate, cell)
  );

  const biomes: BiomeType[] = new Array(width * height);
  for (let cell = 0; cell < biomes.length; cell++) {
    if (sea[cell]) {
      biomes[cell] = elevation[cell] > -SHELF_DEPTH ? "shallow_water" : "deep_water";
    } else {
      biomes[cell] = lake[cell] ? "lake" : landBiome(climate, cell, elevation[cell]);
    }
  }
  return {
    width,
    height,
    elevation,
    biomes,
    rivers,
    regionMap: generateRegions(biomes, flow, width, height, seed),
  };
}
