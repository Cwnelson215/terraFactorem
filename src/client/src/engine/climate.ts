import { bell, blur, clamp } from "./grid";
import { cellKm, latitudeAt } from "./scale";
import type { GenerationParams } from "./types";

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
/** Climate is worked out on a coarser grid: weather is smoother than terrain. */
const COARSE = 4;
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
 * mountains and deep inland dry. Ocean currents aren't modeled.
 */
export function generateClimate(
  params: GenerationParams,
  elevation: Float32Array,
  sea: Uint8Array
): Climate {
  const { width, height } = params;
  const total = width * height;
  const km = cellKm(params);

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
      27 -
      0.0078 * latitude ** 2 +
      params.temperature -
      LAPSE_RATE * Math.max(0, elevation[cell]);
    seasonality[cell] = (2 + 0.36 * Math.abs(latitude)) * (0.3 + 0.7 * inland[cell]);
  }

  // Average down to the coarse grid
  const w = Math.ceil(width / COARSE);
  const h = Math.ceil(height / COARSE);
  const coarse = (source: ArrayLike<number>) => {
    const sum = new Float32Array(w * h);
    const count = new Float32Array(w * h);
    for (let cell = 0; cell < total; cell++) {
      const target =
        Math.floor(Math.floor(cell / width) / COARSE) * w +
        Math.floor((cell % width) / COARSE);
      sum[target] += source[cell];
      count[target]++;
    }
    return sum.map((value, i) => value / count[i]);
  };
  const ground = coarse(elevation.map((e) => Math.max(0, e)));
  const wet = coarse(sea);
  const meanTemperature = coarse(temperature);
  const swing = coarse(seasonality);

  const season = (sign: 1 | -1): Float32Array => {
    const rain = simulateRain({
      width: w,
      height: h,
      cellKm: km * COARSE,
      ground,
      wet,
      latitude: (y) => latitudeAt(params, y * COARSE + (COARSE - 1) / 2),
      beltShift: sign * BELT_SHIFT,
      temperature: meanTemperature.map((t, cell) => {
        const latitude = latitudeAt(params, Math.floor(cell / w) * COARSE);
        return t + sign * clamp(latitude / 10, -1, 1) * swing[cell] * 0.7;
      }),
    });
    const fine = new Float32Array(total);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        fine[y * width + x] =
          params.rainfall *
          HALF_YEAR_DAYS *
          interpolate(rain, w, h, (x + 0.5) / COARSE - 0.5, (y + 0.5) / COARSE - 0.5);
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
  beltShift: number;
}

/** Steady balance of water carried by the wind. Returns mm of rain per day. */
function simulateRain(input: RainInput): Float32Array {
  const { width, height, ground, wet, temperature, latitude, beltShift } = input;
  const total = width * height;

  // The most water the air can hold, in mm; doubles about every 11°C
  const capacity = temperature.map((t) => 8 * Math.exp(0.065 * clamp(t, -40, 35)));
  const windX = new Float32Array(height);
  const windY = new Float32Array(height);
  const rainRate = new Float32Array(total);
  /** Random weather that mixes neighboring air, per day. */
  const mixing = new Float32Array(height);

  for (let y = 0; y < height; y++) {
    const lat = latitude(y) - beltShift;
    const wind = prevailingWind(lat);
    // km per day, in cells; map y points south
    windX[y] = (wind.east * 86.4) / input.cellKm;
    windY[y] = (-wind.north * 86.4) / input.cellKm;
    mixing[y] = 3 + 7 * bell(Math.abs(lat), 50, 18);
    const rising = risingAir(lat);
    for (let x = 0; x < width; x++) {
      const cell = y * width + x;
      const west = ground[x > 0 ? cell - 1 : cell];
      const east = ground[x < width - 1 ? cell + 1 : cell];
      const north = ground[y > 0 ? cell - width : cell];
      const south = ground[y < height - 1 ? cell + width : cell];
      // Meters per day the wind is pushed up (or lets down) by the ground
      const climb = (windX[y] * (east - west) + windY[y] * (south - north)) / 2;
      const orographic = (0.5 * climb) / VAPOR_HEIGHT;
      rainRate[cell] =
        climb > 0 ? rising + orographic : rising * Math.max(0.25, 1 + orographic * 3);
    }
  }

  // A border of cells around the map holds air coming in from open sea
  const stride = width + 2;
  const water = new Float32Array(stride * (height + 2));
  for (let y = 0; y < height + 2; y++) {
    for (let x = 0; x < stride; x++) {
      const cell = clamp(y - 1, 0, height - 1) * width + clamp(x - 1, 0, width - 1);
      water[y * stride + x] = capacity[cell] * 0.55;
    }
  }
  const rain = new Float32Array(total);
  const update = (x: number, y: number) => {
    const cell = y * width + x;
    const i = (y + 1) * stride + x + 1;
    const u = windX[y];
    const v = windY[y];
    const mix = mixing[y];
    const evaporation = wet[cell] / 3;
    const loss = rainRate[cell] * (1 - RECYCLED * (1 - wet[cell]));
    const gain =
      Math.abs(u) * water[u > 0 ? i - 1 : i + 1] +
      Math.abs(v) * water[v > 0 ? i - stride : i + stride] +
      mix * (water[i - 1] + water[i + 1] + water[i - stride] + water[i + stride]) +
      evaporation * 0.8 * capacity[cell];
    const flow = Math.abs(u) + Math.abs(v) + 4 * mix;
    const next = gain / (flow + evaporation + loss);
    water[i] = Math.min(next, capacity[cell]);
    // Cold air drops what it can't hold, though much of that is carried on
    const excess = Math.max(0, next - capacity[cell]);
    rain[cell] = water[i] * rainRate[cell] + Math.min(excess * flow * 0.15, 12);
  };
  // Sweeping in every direction lets water cross the whole map in one pass
  for (let pass = 0; pass < PASSES; pass++) {
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) update(x, y);
    for (let y = height - 1; y >= 0; y--) for (let x = width - 1; x >= 0; x--) update(x, y);
    for (let y = 0; y < height; y++) for (let x = width - 1; x >= 0; x--) update(x, y);
    for (let y = height - 1; y >= 0; y--) for (let x = 0; x < width; x++) update(x, y);
  }
  return blur(rain, width, height, 1);
}

/** Trade winds to 30°, westerlies to 60°, then polar easterlies, in m/s. */
function prevailingWind(latitude: number): { east: number; north: number } {
  const size = Math.abs(latitude);
  const poleward = latitude < 0 ? -1 : 1;
  const trades = bell(size, 15, 10);
  const westerlies = bell(size, 47, 12);
  const polar = bell(size, 75, 10);
  return {
    east: -6 * trades + 8 * westerlies - 4 * polar,
    north: poleward * (-2.5 * trades + 2 * westerlies - 1.5 * polar),
  };
}

/**
 * Share of the air's water that falls per day on flat ground. Air rises near the
 * equator and in mid-latitude storms, and sinks around 28°, where the great deserts are.
 */
function risingAir(latitude: number): number {
  const size = Math.abs(latitude);
  return 0.015 + 0.26 * bell(size, 0, 10.5) + 0.26 * bell(size, 53, 13);
}

function interpolate(
  data: Float32Array,
  width: number,
  height: number,
  x: number,
  y: number
): number {
  const cx = clamp(x, 0, width - 1);
  const cy = clamp(y, 0, height - 1);
  const x0 = Math.floor(cx);
  const y0 = Math.floor(cy);
  const x1 = Math.min(width - 1, x0 + 1);
  const y1 = Math.min(height - 1, y0 + 1);
  const tx = cx - x0;
  const ty = cy - y0;
  return (
    (data[y0 * width + x0] * (1 - tx) + data[y0 * width + x1] * tx) * (1 - ty) +
    (data[y1 * width + x0] * (1 - tx) + data[y1 * width + x1] * tx) * ty
  );
}
