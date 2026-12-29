import type { GenerationParams } from "./types";

/** The map covers this much latitude from top to bottom: about 5,500 km. */
export const LATITUDE_SPAN = 50;
const KM_PER_DEGREE = 111;

export function cellKm(params: GenerationParams): number {
  return (LATITUDE_SPAN * KM_PER_DEGREE) / params.height;
}

/** Degrees north; negative is south. */
export function latitudeAt(params: GenerationParams, y: number): number {
  return params.latitude + LATITUDE_SPAN * (0.5 - (y + 0.5) / params.height);
}
