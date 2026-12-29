import { minRiverFlow } from "../../engine/rivers";
import { isWater, type MapData } from "../../engine/types";
import type { MapLayer } from "../../hooks/useEditorStore";
import type { WorldState } from "../../world/types";
import { spread } from "./fields";
import { hex, isWooded, patternInk, type MapStyle, type RGB } from "./mapStyles";

export interface MapLabel {
  id: string;
  text: string;
  /** In map cells. */
  x: number;
  y: number;
  size: number;
}

/** Who holds each region on a layer, and how to draw them. */
export function layerHolders(state: WorldState, layer: MapLayer) {
  if (layer === "terrain") return null;
  return layer === "cultures"
    ? { holderOf: state.regionCulture, holders: state.cultures }
    : { holderOf: state.regionOwner, holders: state.factions };
}

const WATER = -2;
const NOBODY = -1;

/** Everything needed to color any point of the map. */
export interface MapColors {
  map: MapData;
  style: MapStyle;
  /** Unshaded color per cell. */
  base: Uint8ClampedArray;
  /** Per cell: above 0 faces the light, below 0 faces away. */
  slope: Float32Array;
  /** Per cell, as an index into `fills`, NOBODY, or WATER; null when showing terrain. */
  holderAt: Int16Array | null;
  /** In cells, from each cell to land or water that isn't its holder's. */
  toBorder: Float32Array | null;
  fills: RGB[];
  /** Index into `fills`, or NOBODY. */
  selected: number;
}

export function mapColors(
  map: MapData,
  state: WorldState,
  layer: MapLayer,
  selectedId: string | null,
  style: MapStyle
): MapColors {
  const shared = { map, style, base: baseOf(map, style, layer !== "terrain"), slope: slopeOf(map) };
  const territory = layerHolders(state, layer);
  if (!territory) {
    return { ...shared, holderAt: null, toBorder: null, fills: [], selected: NOBODY };
  }
  const ids = [...territory.holders.keys()];
  const indexes = new Map(ids.map((id, index) => [id, index]));
  const fills = [...territory.holders.values()].map(({ color }) =>
    style.recolor ? style.recolor(hex(color)) : hex(color)
  );
  const holderOfRegion = Int16Array.from(
    map.regionMap.regions,
    ({ id }) => indexes.get(territory.holderOf.get(id) ?? "") ?? NOBODY
  );
  const holderAt = new Int16Array(map.biomes.length);
  for (let cell = 0; cell < holderAt.length; cell++) {
    holderAt[cell] = isWater(map.biomes[cell])
      ? WATER
      : holderOfRegion[map.regionMap.regionAt[cell]] ?? NOBODY;
  }
  return {
    ...shared,
    holderAt,
    toBorder: distanceToBorder(holderAt, map.width, map.height),
    fills,
    selected: indexes.get(selectedId ?? "") ?? NOBODY,
  };
}

function distanceToBorder(holderAt: Int16Array, width: number, height: number): Float32Array {
  const distance = new Float32Array(holderAt.length).fill(1e6);
  for (let cell = 0; cell < holderAt.length; cell++) {
    const holder = holderAt[cell];
    if (holder === WATER) {
      distance[cell] = 0;
      continue;
    }
    if (cell % width < width - 1 && holderAt[cell + 1] !== holder) {
      distance[cell] = 0.5;
      if (holderAt[cell + 1] !== WATER) distance[cell + 1] = 0.5;
    }
    if (cell < holderAt.length - width && holderAt[cell + width] !== holder) {
      distance[cell] = 0.5;
      if (holderAt[cell + width] !== WATER) distance[cell + width] = 0.5;
    }
  }
  return spread(distance, width, height);
}

/** One point to color. Reused for every pixel, since making a million objects is slow. */
interface Spot {
  cell: number;
  water: boolean;
  slope: number;
  holder: number;
  /** In pixels, to the edge of the holder's land. */
  toBorder: number;
  /** Whether a border between holders runs through here. */
  onBorder: boolean;
  onCoast: boolean;
  /** Strength of a contour line here, from 0 to 1. */
  contour: number;
  /** Where the point is on the map, in pixels, for patterns that keep their size. */
  x: number;
  y: number;
}

const newSpot = (): Spot => ({
  cell: 0,
  water: false,
  slope: 0,
  holder: NOBODY,
  toBorder: 1e6,
  onBorder: false,
  onCoast: false,
  contour: 0,
  x: 0,
  y: 0,
});

/** Pixels from the edge of the selected land that its outline covers. */
const OUTLINE = 3;

/** Turn the unshaded color already in `data` at `i` into the finished one. */
function finish(data: Uint8ClampedArray, i: number, spot: Spot, colors: MapColors, scale: number) {
  const { style, fills, selected, holderAt, map } = colors;
  data[i + 3] = 255;
  if (spot.water) {
    if (spot.onCoast && style.coast) blend(data, i, style.coast.rgb, style.coast.strength);
    return;
  }
  const light = Math.max(
    style.shading.min,
    Math.min(style.shading.max, spot.slope * style.shading.gain)
  );
  if (style.ink) {
    // Slopes facing away from the light get ruled strokes, wider where steeper
    const stroke = (((spot.x + spot.y) % 6) + 6) % 6;
    let ink = Math.max(0, Math.min(1, -light * 6 - stroke + 0.5));
    if (map.elevation[spot.cell] < 250) ink = 0;
    if (holderAt) {
      ink *= 0.28;
      if (spot.holder >= 0) ink = Math.max(ink, 0.55 * patternInk(spot.holder, spot.x, spot.y));
    } else if (isWooded(map.biomes[spot.cell])) {
      ink = Math.max(ink, 0.5 * patternInk(1, spot.x, spot.y));
    }
    blend(data, i, style.ink, ink);
  } else {
    if (spot.holder >= 0) {
      const { inside, edge, edgeWidth } = style.tint;
      const near = Math.max(0, 1 - spot.toBorder / (edgeWidth * scale));
      blend(data, i, fills[spot.holder], inside + (edge - inside) * near);
    }
    data[i] *= 1 + light;
    data[i + 1] *= 1 + light;
    data[i + 2] *= 1 + light;
    if (style.contours) blend(data, i, style.contours.rgb, spot.contour * style.contours.strength);
  }
  if (spot.onCoast && style.coast) blend(data, i, style.coast.rgb, style.coast.strength);
  if (spot.onBorder) blend(data, i, style.border.rgb, style.border.strength);
  if (spot.holder >= 0 && spot.holder === selected) {
    blend(data, i, style.outline, Math.max(0, Math.min(1, OUTLINE + 0.5 - spot.toBorder)));
  }
}

function blend(data: Uint8ClampedArray, i: number, rgb: RGB, share: number) {
  if (share <= 0) return;
  data[i] += (rgb[0] - data[i]) * share;
  data[i + 1] += (rgb[1] - data[i + 1]) * share;
  data[i + 2] += (rgb[2] - data[i + 2]) * share;
}

/** How much of a contour line covers a point, given how fast height changes per pixel. */
function contourAt(elevation: number, change: number, every: number): number {
  const steps = change / every;
  if (steps > 0.45 || steps < 1e-6) return 0; // too steep to tell lines apart, or flat
  const phase = elevation / every;
  return Math.max(0, Math.min(1, 1 - Math.abs(phase - Math.round(phase)) / steps));
}

/** Draw the whole map at one pixel per cell. */
export function renderOverview(colors: MapColors): HTMLCanvasElement {
  const { map, base, slope, holderAt, toBorder, style } = colors;
  const { width, height, biomes, elevation } = map;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(width, height);
  const { data } = image;
  const spot = newSpot();

  for (let cell = 0, i = 0; cell < biomes.length; cell++, i += 4) {
    data[i] = base[cell * 3];
    data[i + 1] = base[cell * 3 + 1];
    data[i + 2] = base[cell * 3 + 2];
    const x = cell % width;
    const right = x < width - 1 ? cell + 1 : cell;
    const below = cell < biomes.length - width ? cell + width : cell;
    spot.cell = cell;
    spot.x = x;
    spot.y = (cell - x) / width;
    spot.water = isWater(biomes[cell]);
    spot.slope = slope[cell];
    spot.onCoast =
      !spot.water && (isWater(biomes[right]) || isWater(biomes[below]) ||
        (x > 0 && isWater(biomes[cell - 1])) || (cell >= width && isWater(biomes[cell - width])));
    if (style.contours && !spot.water) {
      const here = elevation[cell];
      const change = Math.hypot(elevation[right] - here, elevation[below] - here);
      spot.contour = contourAt(here, change, style.contours.every);
    }
    if (holderAt && toBorder) {
      const holder = holderAt[cell];
      const next = holderAt[right];
      const under = holderAt[below];
      spot.holder = holder;
      spot.toBorder = toBorder[cell];
      spot.onBorder =
        holder !== WATER &&
        ((next !== WATER && next !== holder) || (under !== WATER && under !== holder));
    }
    finish(data, i, spot, colors, 1);
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/**
 * Draw part of the map at screen resolution, for when cells are larger than
 * pixels. Each pixel sides with land or water, and with a holder, by a vote of
 * the four cells around it, weighted by distance, which turns blocky edges into
 * smooth ones. Colors blend between the cells on the winning side.
 */
export function renderCloseUp(
  colors: MapColors,
  ctx: CanvasRenderingContext2D,
  view: { scale: number; left: number; top: number }
): void {
  const { map, base, slope, holderAt, toBorder, style } = colors;
  const { width, height, biomes, elevation } = map;
  const { scale, left, top } = view;
  const x0 = Math.max(0, Math.floor(left));
  const y0 = Math.max(0, Math.floor(top));
  const x1 = Math.min(ctx.canvas.width, Math.ceil(left + width * scale));
  const y1 = Math.min(ctx.canvas.height, Math.ceil(top + height * scale));
  if (x1 <= x0 || y1 <= y0) return;
  const image = ctx.createImageData(x1 - x0, y1 - y0);
  const { data } = image;

  const cells = [0, 0, 0, 0];
  const weights = [0, 0, 0, 0];
  const kinds = [0, 0, 0, 0];
  /** How far the winner of the last vote was ahead, from 0 to 1. */
  let lead = 1;
  const vote = (): number => {
    if (kinds[0] === kinds[1] && kinds[0] === kinds[2] && kinds[0] === kinds[3]) {
      lead = 1;
      return kinds[0];
    }
    let best = 0;
    let bestWeight = -1;
    let second = 0;
    for (let i = 0; i < 4; i++) {
      let weight = 0;
      let counted = false;
      for (let j = 0; j < 4; j++) {
        if (kinds[j] !== kinds[i]) continue;
        if (j < i) counted = true;
        weight += weights[j];
      }
      if (counted) continue;
      if (weight > bestWeight) {
        second = Math.max(0, bestWeight);
        best = kinds[i];
        bestWeight = weight;
      } else if (weight > second) {
        second = weight;
      }
    }
    lead = bestWeight - second;
    return best;
  };
  // The lead shrinks by about 2 per cell on the way to an edge
  const atEdge = () => lead < 1 && (lead / 2) * scale < 1;

  const spot = newSpot();
  let i = 0;
  for (let py = y0; py < y1; py++) {
    const fy = Math.min(height - 1, Math.max(0, (py + 0.5 - top) / scale - 0.5));
    const cy = Math.floor(fy);
    const ty = fy - cy;
    const down = cy < height - 1 ? width : 0;
    spot.y = Math.floor(py - top);
    for (let px = x0; px < x1; px++, i += 4) {
      const fx = Math.min(width - 1, Math.max(0, (px + 0.5 - left) / scale - 0.5));
      const cx = Math.floor(fx);
      const tx = fx - cx;
      const across = cx < width - 1 ? 1 : 0;
      cells[0] = cy * width + cx;
      cells[1] = cells[0] + across;
      cells[2] = cells[0] + down;
      cells[3] = cells[2] + across;
      weights[0] = (1 - tx) * (1 - ty);
      weights[1] = tx * (1 - ty);
      weights[2] = (1 - tx) * ty;
      weights[3] = tx * ty;

      for (let k = 0; k < 4; k++) kinds[k] = isWater(biomes[cells[k]]) ? 1 : 0;
      const water = vote() === 1;
      spot.water = water;
      spot.onCoast = atEdge();
      spot.x = Math.floor(px - left);
      let r = 0;
      let g = 0;
      let b = 0;
      let slopes = 0;
      let border = 0;
      let total = 0;
      let heaviest = -1;
      for (let k = 0; k < 4; k++) {
        const cell = cells[k];
        if (toBorder) border += toBorder[cell] * weights[k];
        if ((kinds[k] === 1) !== water) continue;
        const weight = weights[k];
        r += base[cell * 3] * weight;
        g += base[cell * 3 + 1] * weight;
        b += base[cell * 3 + 2] * weight;
        slopes += slope[cell] * weight;
        total += weight;
        if (weight > heaviest) {
          heaviest = weight;
          spot.cell = cell;
        }
      }
      data[i] = r / total;
      data[i + 1] = g / total;
      data[i + 2] = b / total;
      spot.slope = slopes / total;

      if (style.contours && !water) {
        const [nw, ne, sw, se] = cells;
        const north = elevation[nw] + (elevation[ne] - elevation[nw]) * tx;
        const south = elevation[sw] + (elevation[se] - elevation[sw]) * tx;
        const west = elevation[nw] + (elevation[sw] - elevation[nw]) * ty;
        const east = elevation[ne] + (elevation[se] - elevation[ne]) * ty;
        const change = Math.hypot(south - north, east - west) / scale;
        spot.contour = contourAt(north + (south - north) * ty, change, style.contours.every);
      }
      if (holderAt && !water) {
        for (let k = 0; k < 4; k++) kinds[k] = holderAt[cells[k]];
        // Water has no say in who holds the shore
        for (let k = 0; k < 4; k++) if (kinds[k] === WATER) kinds[k] = holderAt[spot.cell];
        spot.holder = vote();
        spot.onBorder = atEdge();
        spot.toBorder = border * scale;
      }
      finish(data, i, spot, colors, scale);
    }
  }
  ctx.putImageData(image, x0, y0);
}

const bases = new WeakMap<MapData, Map<string, Uint8ClampedArray>>();

/** Worked out once per map and style. */
function baseOf(map: MapData, style: MapStyle, political: boolean): Uint8ClampedArray {
  let known = bases.get(map);
  if (!known) bases.set(map, (known = new Map()));
  const key = `${style.background} ${political}`;
  let base = known.get(key);
  if (!base) known.set(key, (base = political ? style.political(map) : style.terrain(map)));
  return base;
}

const slopes = new WeakMap<MapData, Float32Array>();

/** How much each cell faces a light in the northwest. Worked out once per map. */
function slopeOf(map: MapData): Float32Array {
  const known = slopes.get(map);
  if (known) return known;
  const { width, height, sizeKm, elevation, biomes } = map;
  // Smaller cells have smaller steps between them; smaller maps have steeper ones
  const fullLight = 1500 * (1024 / height) * Math.sqrt(sizeKm / 5500);
  const slope = new Float32Array(elevation.length);
  for (let cell = 0; cell < slope.length; cell++) {
    if (isWater(biomes[cell])) continue;
    const here = elevation[cell];
    const x = cell % width;
    const west = x > 0 ? Math.max(0, elevation[cell - 1]) : here;
    const east = x < width - 1 ? Math.max(0, elevation[cell + 1]) : here;
    const north = cell >= width ? Math.max(0, elevation[cell - width]) : here;
    const south = cell < slope.length - width ? Math.max(0, elevation[cell + width]) : here;
    slope[cell] = (east - west + south - north) / fullLight;
  }
  slopes.set(map, slope);
  return slope;
}

/** Rivers as smooth curves in map cells, grouped by how wide to draw them. */
export function riverPaths({ width, rivers, sizeKm }: MapData): { path: Path2D; width: number }[] {
  const smallest = minRiverFlow(sizeKm);
  const paths = new Map<number, Path2D>();
  const point = (cell: number) => ({ x: (cell % width) + 0.5, y: Math.floor(cell / width) + 0.5 });
  for (const { cells, flow } of rivers) {
    for (let i = 0; i < cells.length - 1; i++) {
      // From the middle of one step to the middle of the next, bending at the cell
      const here = point(cells[i]);
      const next = point(cells[i + 1]);
      const last = i === 0 ? here : point(cells[i - 1]);
      const size = Math.min(10, Math.round(Math.sqrt(flow[i] / smallest)));
      const lineWidth = (0.2 + 0.15 * size) * (width / 512);
      let path = paths.get(lineWidth);
      if (!path) paths.set(lineWidth, (path = new Path2D()));
      path.moveTo((last.x + here.x) / 2, (last.y + here.y) / 2);
      path.quadraticCurveTo(here.x, here.y, (here.x + next.x) / 2, (here.y + next.y) / 2);
    }
  }
  return [...paths].map(([lineWidth, path]) => ({ path, width: lineWidth }));
}

/** One name per holder, on its region nearest the middle of its land. */
export function layerLabels(map: MapData, state: WorldState, layer: MapLayer): MapLabel[] {
  const territory = layerHolders(state, layer);
  if (!territory) return [];
  const held = new Map<string, typeof map.regionMap.regions>();
  for (const region of map.regionMap.regions) {
    const holder = territory.holderOf.get(region.id);
    if (holder === undefined) continue;
    const list = held.get(holder);
    if (list) list.push(region);
    else held.set(holder, [region]);
  }
  return [...held].flatMap(([id, regions]) => {
    const text = territory.holders.get(id)?.name;
    if (!text) return [];
    const size = regions.reduce((sum, r) => sum + r.size, 0);
    const x = regions.reduce((sum, r) => sum + r.x * r.size, 0) / size;
    const y = regions.reduce((sum, r) => sum + r.y * r.size, 0) / size;
    const distance = (r: { x: number; y: number }) => Math.hypot(r.x - x, r.y - y);
    const middle = regions.reduce((a, b) => (distance(b) < distance(a) ? b : a));
    return [{ id, text, x: middle.x, y: middle.y, size }];
  });
}
