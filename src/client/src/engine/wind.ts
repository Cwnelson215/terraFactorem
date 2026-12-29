import { bell } from "./grid";

/** Trade winds to 30°, westerlies to 60°, then polar easterlies, in m/s. */
export function prevailingWind(latitude: number): { east: number; north: number } {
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
