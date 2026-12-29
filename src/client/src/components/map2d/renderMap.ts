import { isWater } from "../../engine/regions";
import type { MapData } from "../../engine/types";
import type { MapLayer } from "../../hooks/useEditorStore";
import { biomeToColor } from "../../utils/colormap";
import type { WorldState } from "../../world/types";

export interface MapLabel {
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

/** Draw the terrain and a layer's territory at one pixel per cell. */
export function renderMap(
  map: MapData,
  state: WorldState,
  layer: MapLayer,
  selectedId: string | null
): HTMLCanvasElement {
  const { width, height, biomes, regionMap } = map;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(width, height);
  const territory = layerHolders(state, layer);
  const fills = regionMap.regions.map(({ id }) => {
    const holderId = territory?.holderOf.get(id);
    const holder = holderId === undefined ? undefined : territory?.holders.get(holderId);
    if (!holder) return null;
    return { holderId, rgb: parseColor(holder.color), selected: holder.id === selectedId };
  });

  /** Undefined for water, null for land nobody holds. */
  const holderAt = (cell: number) =>
    isWater(biomes[cell]) ? undefined : (fills[regionMap.regionAt[cell]]?.holderId ?? null);

  for (let cell = 0; cell < biomes.length; cell++) {
    const light = shading(map, cell);
    const base = biomeToColor(biomes[cell]).map((v) => v * light);
    let [r, g, b] = base;
    const fill = isWater(biomes[cell]) ? null : fills[regionMap.regionAt[cell]];
    if (fill) {
      const right = cell % width < width - 1 ? holderAt(cell + 1) : undefined;
      const below = cell < biomes.length - width ? holderAt(cell + width) : undefined;
      const border =
        (right !== undefined && right !== fill.holderId) ||
        (below !== undefined && below !== fill.holderId);
      const strength = fill.selected ? 0.85 : 0.6;
      const shade = border ? 0.45 : 1;
      [r, g, b] = base.map(
        (v, i) => (v * (1 - strength) + fill.rgb[i] * strength) * shade
      );
    }
    image.data.set([r, g, b, 255], cell * 4);
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/** Brightness of a cell: slopes lit from the northwest, and darker deep sea. */
function shading({ width, height, elevation, biomes }: MapData, cell: number): number {
  const here = elevation[cell];
  if (biomes[cell] === "lake") return 1;
  if (isWater(biomes[cell])) return 1.08 - 0.3 * Math.min(1, -here / 6000);
  const x = cell % width;
  const at = (next: number) => Math.max(0, elevation[next]);
  const west = x > 0 ? at(cell - 1) : here;
  const east = x < width - 1 ? at(cell + 1) : here;
  const north = cell >= width ? at(cell - width) : here;
  const south = cell < width * (height - 1) ? at(cell + width) : here;
  const slope = (east - west + south - north) / 2200;
  return 1 + Math.max(-0.45, Math.min(0.4, slope));
}

/** Rivers as smooth curves in map cells, grouped by how wide to draw them. */
export function riverPaths({ width, rivers }: MapData): { path: Path2D; width: number }[] {
  const paths = new Map<number, Path2D>();
  const point = (cell: number) => ({ x: (cell % width) + 0.5, y: Math.floor(cell / width) + 0.5 });
  for (const { cells, flow } of rivers) {
    for (let i = 0; i < cells.length - 1; i++) {
      // From the middle of one step to the middle of the next, bending at the cell
      const here = point(cells[i]);
      const next = point(cells[i + 1]);
      const last = i === 0 ? here : point(cells[i - 1]);
      const lineWidth = Math.min(1.8, Math.round(Math.sqrt(flow[i]) / 9) * 0.15 + 0.3);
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
    return [{ text, x: middle.x, y: middle.y, size }];
  });
}

function parseColor(hex: string): [number, number, number] {
  const value = parseInt(hex.slice(1), 16);
  return [value >> 16, (value >> 8) & 255, value & 255];
}
