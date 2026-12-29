import { clamp, interpolate } from "./grid";
import { createSeededNoise, fbm } from "./noise";
import { removePonds, type Tectonics } from "./tectonics";
import type { GenerationParams } from "./types";

/**
 * Enlarge a coarse map to full size. Bending where each cell is read from by
 * fine noise turns smooth enlarged coasts into detailed ones.
 */
export function refine(
  params: GenerationParams,
  coarseParams: GenerationParams,
  coarse: Tectonics
): Tectonics {
  const { width, height, seed } = params;
  const w = coarseParams.width;
  const h = coarseParams.height;
  const bendX = createSeededNoise(seed + 1010);
  const bendY = createSeededNoise(seed + 1111);
  const total = width * height;
  const elevation = new Float32Array(total);
  const uplift = new Float32Array(total);
  const rift = new Float32Array(total);
  const sea = new Uint8Array(total);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const cell = y * width + x;
      const cx = ((x + 0.5) * w) / width - 0.5 + 2.2 * fbm(bendX, x, y, 4, 0.6, 2, 18);
      const cy = ((y + 0.5) * h) / height - 0.5 + 2.2 * fbm(bendY, x, y, 4, 0.6, 2, 18);
      elevation[cell] = interpolate(coarse.elevation, w, h, cx, cy);
      rift[cell] = interpolate(coarse.rift, w, h, cx, cy);
      const nearest =
        clamp(Math.round(cy), 0, h - 1) * w + clamp(Math.round(cx), 0, w - 1);
      sea[cell] = elevation[cell] <= 0 ? 1 : 0;
      // Uplift is 0 at sea, so blending it would sink the coast
      uplift[cell] = coarse.sea[nearest]
        ? interpolate(coarse.uplift, w, h, cx, cy)
        : coarse.uplift[nearest];
    }
  }
  removePonds(elevation, sea, width, height);
  return { elevation, sea, uplift, rift };
}
