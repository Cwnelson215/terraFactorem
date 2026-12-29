import { carry } from "./carry";
import { blur, clamp, interpolate } from "./grid";
import { latitudeAt, sunTemperature } from "./scale";
import type { GenerationParams } from "./types";
import { prevailingWind } from "./wind";

/** Grid step for the ocean, which needs less detail than land. */
const STEP_KM = 50;
/** Open ocean added around the map, because currents need whole basins to form. */
const MARGIN_KM = 3000;
const SECONDS_PER_DAY = 86_400;
const WATER_DENSITY = 1025;
/** Depth that wind-driven currents reach, in meters. */
const CURRENT_DEPTH = 400;
/** Width of the fast currents along western shores, in km. */
const BOUNDARY_WIDTH_KM = 100;
/** Days for surface water to return to the temperature the sun would give it. */
const WARMING_DAYS = 200;
/** How much colder water welling up from below is, in °C. */
const DEEP_WATER_CHILL = 9;

export interface Ocean {
  /** °C above or below normal for the latitude. Filled in over land from nearby sea. */
  anomalyAt: (kmEast: number, kmSouth: number) => number;
}

/**
 * Work out ocean currents and the heat they move.
 *
 * Winds and the Earth's rotation drive circular currents, found with Stommel's
 * 1948 model. They run warm toward the poles along the east side of continents
 * and cold toward the equator along the west side. Wind along a shore can also
 * push surface water away, drawing up cold water from below.
 */
export function generateOcean(params: GenerationParams, sea: Uint8Array): Ocean {
  const { width, height, sizeKm } = params;
  const mapWidthKm = (sizeKm * width) / height;
  const w = Math.ceil((mapWidthKm + 2 * MARGIN_KM) / STEP_KM);
  const h = Math.ceil((sizeKm + 2 * MARGIN_KM) / STEP_KM);
  const total = w * h;
  const step = STEP_KM * 1000;

  const land = new Uint8Array(total);
  for (let y = 0; y < h; y++) {
    const row = Math.floor((((y + 0.5) * STEP_KM - MARGIN_KM) / sizeKm) * height);
    for (let x = 0; x < w; x++) {
      const column = Math.floor((((x + 0.5) * STEP_KM - MARGIN_KM) / mapWidthKm) * width);
      // Land that runs off the map is taken to continue
      const cell = clamp(row, 0, height - 1) * width + clamp(column, 0, width - 1);
      land[y * w + x] = 1 - sea[cell];
    }
  }

  const rowLatitude = (y: number) =>
    clamp(latitudeAt(params, (((y + 0.5) * STEP_KM - MARGIN_KM) / sizeKm) * height - 0.5), -85, 85);
  const stress = (metersPerSecond: number, speed: number) =>
    1.2 * 0.0014 * speed * metersPerSecond;
  const rows = Array.from({ length: h }, (_, y) => {
    const latitude = rowLatitude(y);
    const wind = prevailingWind(latitude);
    const speed = Math.hypot(wind.east, wind.north);
    const radians = (latitude * Math.PI) / 180;
    return {
      latitude,
      stressEast: stress(wind.east, speed),
      stressNorth: stress(wind.north, speed),
      /** Effect of the Earth's rotation, and how it changes going north. */
      rotation: 1.458e-4 * Math.sin(radians),
      rotationChange: 2.29e-11 * Math.cos(radians),
    };
  });

  // Stream function: water flows along its contours
  const stream = new Float32Array(total);
  const spread = (BOUNDARY_WIDTH_KM * 1000) / step ** 2;
  const drift = 1 / step;
  const force = rows.map(({ rotationChange }, y) => {
    const north = rows[Math.max(0, y - 1)];
    const south = rows[Math.min(h - 1, y + 1)];
    const curl = -(north.stressEast - south.stressEast) / (2 * step);
    return curl / (WATER_DENSITY * CURRENT_DEPTH * rotationChange);
  });
  const relax = (x: number, y: number) => {
    const cell = y * w + x;
    if (land[cell]) return;
    const around = stream[cell - 1] + stream[cell + 1] + stream[cell - w] + stream[cell + w];
    stream[cell] =
      (spread * around + drift * stream[cell + 1] - force[y]) / (4 * spread + drift);
  };
  for (let pass = 0; pass < 60; pass++) {
    for (let y = 1; y < h - 1; y++) for (let x = w - 2; x > 0; x--) relax(x, y);
    for (let y = h - 2; y > 0; y--) for (let x = w - 2; x > 0; x--) relax(x, y);
  }

  const u = new Float32Array(total);
  const v = new Float32Array(total);
  const pull = new Float32Array(total);
  const target = new Float32Array(total);
  const normal = new Float32Array(total);
  const cellsPerDay = SECONDS_PER_DAY / step;
  for (let y = 0; y < h; y++) {
    const { latitude, stressEast, stressNorth, rotation } = rows[y];
    const warmth = Math.max(-2, sunTemperature(params, latitude));
    // Rotation turns wind-pushed water aside: right of the wind in the north
    const turning = Math.sign(rotation || 1) * Math.max(Math.abs(rotation), 1.3e-5);
    const pushEast = stressNorth / turning;
    const pushNorth = -stressEast / turning;
    for (let x = 0; x < w; x++) {
      const cell = y * w + x;
      normal[cell] = warmth;
      const edge = x === 0 || y === 0 || x === w - 1 || y === h - 1;
      let upwelling = 0;
      if (!edge && !land[cell]) {
        u[cell] = (-(stream[cell - w] - stream[cell + w]) / (2 * step)) * cellsPerDay;
        v[cell] = (-(stream[cell + 1] - stream[cell - 1]) / (2 * step)) * cellsPerDay;
        const awayFromShore =
          pushEast * (land[cell - 1] - land[cell + 1]) +
          pushNorth * (land[cell + w] - land[cell - w]);
        // Square meters per second, over the cell and a 50 m deep surface layer
        const rise = Math.max(0, awayFromShore) / WATER_DENSITY / step / 50;
        upwelling = rise * SECONDS_PER_DAY;
      }
      pull[cell] = 1 / WARMING_DAYS + upwelling;
      target[cell] = warmth - (DEEP_WATER_CHILL * upwelling) / pull[cell];
    }
  }
  const { value } = carry({
    width: w,
    height: h,
    u,
    v,
    mixing: new Float32Array(total).fill((1000 / step ** 2) * SECONDS_PER_DAY),
    pull,
    target,
    loss: new Float32Array(total),
    outside: normal,
    blocked: land,
    passes: 20,
  });

  // Extend the sea's values a little way over land, so that coasts can use them
  const open = Float32Array.from(land, (l) => 1 - l);
  const near = blur(open, w, h, 2);
  const sum = blur(
    value.map((t, cell) => (land[cell] ? 0 : t - normal[cell])),
    w,
    h,
    2
  );
  const anomaly = sum.map((s, cell) =>
    clamp(land[cell] ? s / Math.max(0.05, near[cell]) : value[cell] - normal[cell], -10, 10)
  );
  return {
    anomalyAt: (kmEast, kmSouth) =>
      interpolate(
        anomaly,
        w,
        h,
        (kmEast + MARGIN_KM) / STEP_KM - 0.5,
        (kmSouth + MARGIN_KM) / STEP_KM - 0.5
      ),
  };
}
