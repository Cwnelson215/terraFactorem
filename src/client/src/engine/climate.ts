import { carry } from "./carry";
import { bell, blur, clamp, interpolate } from "./grid";
import type { Ocean } from "./ocean";
import { cellKm, latitudeAt, sunTemperature } from "./scale";
import type { GenerationParams } from "./types";
import { prevailingWind } from "./wind";

export interface Climate {
  /** Yearly average, in °C. */
  temperature: Float32Array;
  /** How much warmer the warmest month is than the average. */
  seasonality: Float32Array;
  /** mm per half-year, for the half centered on July and on January. */
  rainJuly: Float32Array;
  rainJanuary: Float32Array;
  /** Whether July is summer at a cell. */
  northern: (cell: number) => boolean;
}

/** °C lost per meter climbed. */
const LAPSE_RATE = 0.0065;
/** Climate is worked out on a grid this wide: weather is smoother than terrain. */
const CLIMATE_WIDTH = 128;
/** The wind and rain belts follow the sun north and south by this many degrees. */
const BELT_SHIFT = 8;
/** Enough for the water balance to settle. */
const PASSES = 8;
const HALF_YEAR_DAYS = 182.5;
/** Air rising this many meters loses most of its water. */
const VAPOR_HEIGHT = 2500;
/** Share of rain on land that evaporates again and travels on. */
const RECYCLED = 0.4;

/**
 * Temperature comes from latitude, height, and distance from the sea. Rain comes
 * from following water in the air: it evaporates from warm sea, blows along the
 * prevailing winds, and falls where air rises, which leaves land behind
 * mountains and deep inland dry. Air also carries the warmth or chill of ocean
 * currents ashore, and chilled air rarely rains.
 */
export function generateClimate(
  params: GenerationParams,
  elevation: Float32Array,
  sea: Uint8Array,
  ocean: Ocean
): Climate {
  const { width, height } = params;
  const total = width * height;
  const km = cellKm(params);
  const coarseness = Math.max(1, Math.round(width / CLIMATE_WIDTH));

  const inland = blur(
    Float32Array.from(sea, (s) => 1 - s),
    width,
    height,
    Math.round(250 / km)
  );
  const temperature = new Float32Array(total);
  const seasonality = new Float32Array(total);
  for (let cell = 0; cell < total; cell++) {
    const latitude = latitudeAt(params, Math.floor(cell / width));
    temperature[cell] =
      sunTemperature(params, latitude) -
      LAPSE_RATE * Math.max(0, elevation[cell]);
    seasonality[cell] = (2 + 0.36 * Math.abs(latitude)) * (0.3 + 0.7 * inland[cell]);
  }

  // Average down to the coarse grid
  const w = Math.ceil(width / coarseness);
  const h = Math.ceil(height / coarseness);
  const coarse = (source: ArrayLike<number>) => {
    const sum = new Float32Array(w * h);
    const count = new Float32Array(w * h);
    for (let cell = 0; cell < total; cell++) {
      const target =
        Math.floor(Math.floor(cell / width) / coarseness) * w +
        Math.floor((cell % width) / coarseness);
      sum[target] += source[cell];
      count[target]++;
    }
    return sum.map((value, i) => value / count[i]);
  };
  const ground = coarse(elevation.map((e) => Math.max(0, e)));
  const wet = coarse(sea);
  const coarseKm = km * coarseness;
  const seaAnomaly = Float32Array.from({ length: w * h }, (_, cell) =>
    ocean.anomalyAt(((cell % w) + 0.5) * coarseKm, (Math.floor(cell / w) + 0.5) * coarseKm)
  );
  const rowLatitude = (y: number) =>
    latitudeAt(params, y * coarseness + (coarseness - 1) / 2);
  const airAnomaly = carrySeaAir(w, h, coarseKm, rowLatitude, wet, seaAnomaly);
  const toFine = (data: Float32Array, x: number, y: number) =>
    interpolate(data, w, h, (x + 0.5) / coarseness - 0.5, (y + 0.5) / coarseness - 0.5);
  for (let cell = 0; cell < total; cell++) {
    temperature[cell] += toFine(airAnomaly, cell % width, Math.floor(cell / width));
  }
  const meanTemperature = coarse(temperature);
  const swing = coarse(seasonality);

  const season = (sign: 1 | -1): Float32Array => {
    const rain = simulateRain({
      width: w,
      height: h,
      cellKm: coarseKm,
      ground,
      wet,
      latitude: rowLatitude,
      airAnomaly,
      beltShift: sign * BELT_SHIFT,
      temperature: meanTemperature.map((t, cell) => {
        const latitude = latitudeAt(params, Math.floor(cell / w) * coarseness);
        return t + sign * clamp(latitude / 10, -1, 1) * swing[cell] * 0.7;
      }),
    });
    const fine = new Float32Array(total);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        fine[y * width + x] =
          params.rainfall *
          HALF_YEAR_DAYS *
          toFine(rain, x, y);
      }
    }
    return fine;
  };
  return {
    temperature,
    seasonality,
    rainJuly: season(1),
    rainJanuary: season(-1),
    northern: (cell) => latitudeAt(params, Math.floor(cell / width)) >= 0,
  };
}

interface RainInput {
  width: number;
  height: number;
  cellKm: number;
  ground: Float32Array;
  /** Share of each cell that is sea. */
  wet: Float32Array;
  temperature: Float32Array;
  latitude: (y: number) => number;
  /** °C that ocean currents warm or chill the air. */
  airAnomaly: Float32Array;
  beltShift: number;
}

/** Steady balance of water carried by the wind. Returns mm of rain per day. */
function simulateRain(input: RainInput): Float32Array {
  const { width, height, ground, wet, temperature, latitude, beltShift, airAnomaly } = input;
  const total = width * height;

  // The most water the air can hold, in mm; doubles about every 11°C
  const capacity = temperature.map((t) => 8 * Math.exp(0.065 * clamp(t, -40, 35)));
  const { u, v, mixing } = windField(width, height, input.cellKm, (y) => latitude(y) - beltShift);
  const rainRate = new Float32Array(total);
  for (let y = 0; y < height; y++) {
    const rising = risingAir(latitude(y) - beltShift);
    for (let x = 0; x < width; x++) {
      const cell = y * width + x;
      const west = ground[x > 0 ? cell - 1 : cell];
      const east = ground[x < width - 1 ? cell + 1 : cell];
      const north = ground[y > 0 ? cell - width : cell];
      const south = ground[y < height - 1 ? cell + width : cell];
      // Air chilled from below stays low, which is how coastal deserts form
      const lifted = rising * clamp(Math.exp(0.14 * airAnomaly[cell]), 0.2, 1.5);
      // Meters per day the wind is pushed up (or lets down) by the ground
      const climb = (u[cell] * (east - west) + v[cell] * (south - north)) / 2;
      const orographic = (0.5 * climb) / VAPOR_HEIGHT;
      rainRate[cell] =
        climb > 0 ? lifted + orographic : lifted * Math.max(0.25, 1 + orographic * 3);
    }
  }

  const { value: water, excess } = carry({
    width,
    height,
    u,
    v,
    mixing,
    pull: wet.map((share) => share / 3),
    target: capacity.map((c) => 0.8 * c),
    loss: rainRate.map((rate, cell) => rate * (1 - RECYCLED * (1 - wet[cell]))),
    // Air entering the map comes from open sea
    outside: capacity.map((c) => 0.55 * c),
    limit: capacity,
    passes: PASSES,
  });
  // Cold air drops what it can't hold, though much of that is carried on
  const rain = water.map((w, cell) => w * rainRate[cell] + Math.min(excess[cell] * 0.15, 12));
  return blur(rain, width, height, 1);
}

/** Spread the warmth or chill of the sea downwind, fading over land. */
function carrySeaAir(
  width: number,
  height: number,
  km: number,
  latitude: (y: number) => number,
  wet: Float32Array,
  seaAnomaly: Float32Array
): Float32Array {
  return carry({
    width,
    height,
    ...windField(width, height, km, latitude),
    pull: wet.map((share) => share / 1.5),
    target: seaAnomaly,
    loss: wet.map((share) => (1 - share) / 2.5),
    outside: seaAnomaly,
    passes: PASSES,
  }).value;
}

/** Prevailing wind in cells per day, and mixing by storms. */
function windField(
  width: number,
  height: number,
  km: number,
  latitude: (y: number) => number
) {
  const u = new Float32Array(width * height);
  const v = new Float32Array(width * height);
  const mixing = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const lat = latitude(y);
    const wind = prevailingWind(lat);
    const row = [y * width, (y + 1) * width] as const;
    u.fill((wind.east * 86.4) / km, ...row);
    v.fill((-wind.north * 86.4) / km, ...row); // map y points south
    mixing.fill((5500 + 13_000 * bell(Math.abs(lat), 50, 18)) / km ** 2, ...row);
  }
  return { u, v, mixing };
}

/**
 * Share of the air's water that falls per day on flat ground. Air rises near the
 * equator and in mid-latitude storms, and sinks around 28°, where the great deserts are.
 */
function risingAir(latitude: number): number {
  const size = Math.abs(latitude);
  return 0.015 + 0.26 * bell(size, 0, 10.5) + 0.26 * bell(size, 53, 13);
}
