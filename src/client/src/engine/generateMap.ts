import { isDry, landBiome } from "./biomes";
import { generateClimate } from "./climate";
import { buildDeltas } from "./deltas";
import { erode } from "./erosion";
import { generateOcean } from "./ocean";
import { refine } from "./refine";
import { generateRegions } from "./regions";
import { carveLakeBasins, generateRivers } from "./rivers";
import { generateTectonics } from "./tectonics";
import { biomeCode, type GenerationParams, type MapData } from "./types";

/** Depth of the shallow sea around continents, in meters. */
const SHELF_DEPTH = 200;
/** Plates and early erosion are worked out on a map about this wide, to save time. */
const COARSE_WIDTH = 512;

/**
 * Generate a complete map. Each step uses the results of the ones before, in the
 * order nature does it: plates raise land, rivers wear it down, land and sea
 * shape the currents and climate, and the climate decides what grows and where
 * water flows.
 *
 * Saved worlds keep only the settings, so a change to the output here alters
 * existing maps; see WORLD_FORMAT_VERSION.
 */
export function generateMap(params: GenerationParams): MapData {
  const { width, height, seed, sizeKm } = params;
  const shrink = Math.max(1, Math.round(width / COARSE_WIDTH));
  const coarseParams = {
    ...params,
    width: Math.ceil(width / shrink),
    height: Math.ceil(height / shrink),
  };
  const coarse = generateTectonics(coarseParams);
  erode(coarseParams, coarse.elevation, coarse, 26);
  const land = shrink > 1 ? refine(params, coarseParams, coarse) : coarse;
  const { elevation, sea, rift } = land;

  const ocean = generateOcean(params, sea);
  // Rainier slopes wear down faster, so finish eroding with real rainfall
  const firstClimate = generateClimate(params, elevation, sea, ocean);
  const relativeRain = firstClimate.rainJuly.map((rain, cell) =>
    Math.max(0.1, (rain + firstClimate.rainJanuary[cell]) / 800)
  );
  erode(params, elevation, land, 10, relativeRain);

  const climate = generateClimate(params, elevation, sea, ocean);
  carveLakeBasins(params, elevation, sea, rift, climate);
  const { rivers, lake, flow } = generateRivers(params, elevation, sea, climate, (cell) =>
    isDry(climate, cell)
  );
  const delta = buildDeltas(params, elevation, sea, rivers, flow);

  const biomes = new Uint8Array(width * height);
  for (let cell = 0; cell < biomes.length; cell++) {
    if (sea[cell]) {
      biomes[cell] =
        elevation[cell] > -SHELF_DEPTH ? biomeCode.shallow_water : biomeCode.deep_water;
    } else if (lake[cell]) {
      biomes[cell] = biomeCode.lake;
    } else {
      const biome = landBiome(climate, cell, elevation[cell]);
      const frozen = biome === "ice" || biome === "tundra";
      biomes[cell] = biomeCode[delta[cell] && !frozen ? "wetland" : biome];
    }
  }
  return {
    width,
    height,
    sizeKm,
    elevation,
    biomes,
    rivers,
    regionMap: generateRegions(biomes, flow, width, height, seed),
  };
}
