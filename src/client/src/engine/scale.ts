import type { GenerationParams } from "./types";

const KM_PER_DEGREE = 111;

export function cellKm(params: GenerationParams): number {
  return params.sizeKm / params.height;
}

/** Degrees north; negative is south. */
export function latitudeAt(params: GenerationParams, y: number): number {
  const kmNorth = params.sizeKm * (0.5 - (y + 0.5) / params.height);
  return params.latitude + kmNorth / KM_PER_DEGREE;
}

/** Warmth from the sun alone at sea level, in °C. */
export function sunTemperature(params: GenerationParams, latitude: number): number {
  return 27 - 0.0078 * latitude ** 2 + params.temperature;
}
