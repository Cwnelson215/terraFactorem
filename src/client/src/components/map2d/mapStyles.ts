import { BIOMES, biomeCode, isWater, type BiomeType, type MapData } from "../../engine/types";
import type { SkinId } from "../../skins";
import { distanceTo, soften } from "./fields";

export type RGB = [number, number, number];

/** How a skin draws the map. Colors are before shading unless they are for lines. */
export interface MapStyle {
  /** Around the map, and what the sea fades to at its edges. */
  background: string;
  /** Color per cell: three bytes each. */
  terrain: (map: MapData) => Uint8ClampedArray;
  /** The same, for under cultures and states. */
  political: (map: MapData) => Uint8ClampedArray;
  /** Slopes lit from the northwest: how strongly, and the darkest and brightest change. */
  shading: { gain: number; min: number; max: number };
  /** How much of a holder's color covers its land, inside and along its edge. */
  tint: { inside: number; edge: number; edgeWidth: number };
  /** Adapt a holder's own color to the skin. */
  recolor?: (rgb: RGB) => RGB;
  /** Draw land in this one color on white, with patterns in place of holders' colors. */
  ink?: RGB;
  contours?: { rgb: RGB; every: number; strength: number };
  coast?: { rgb: RGB; strength: number };
  border: { rgb: RGB; strength: number };
  /** Around the selected culture or state. */
  outline: RGB;
  river: string;
  label: { font: string; color: string; halo?: string; plate?: string };
  capital: { fill: string; stroke: string; square?: boolean };
  /** Lines of latitude, if the skin shows them. */
  graticule?: { line: string; text: string; font: string };
}

type Stops = [value: number, color: RGB][];

export function hex(value: string): RGB {
  const n = parseInt(value.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}

export function mix(a: RGB, b: RGB, share: number): RGB {
  return [
    a[0] + (b[0] - a[0]) * share,
    a[1] + (b[1] - a[1]) * share,
    a[2] + (b[2] - a[2]) * share,
  ];
}

function stops(...pairs: [number, string][]): Stops {
  return pairs.map(([value, color]) => [value, hex(color)]);
}

function along(ramp: Stops, value: number): RGB {
  if (value <= ramp[0][0]) return ramp[0][1];
  for (let i = 1; i < ramp.length; i++) {
    const [end, color] = ramp[i];
    if (value > end) continue;
    const [start, before] = ramp[i - 1];
    return mix(before, color, (value - start) / (end - start));
  }
  return ramp[ramp.length - 1][1];
}

/** The last stop at or below a value, for flat bands of color. */
function band(ramp: Stops, value: number): RGB {
  let color = ramp[0][1];
  for (const [start, next] of ramp) if (value >= start) color = next;
  return color;
}

/** Share of the map's width over which open sea fades into the background. */
const FADE = 0.08;

function paintCells(
  map: MapData,
  background: RGB,
  water: (cell: number, cellsToLand: number) => RGB,
  land: (cell: number) => RGB
): Uint8ClampedArray {
  const { width, height, biomes } = map;
  const toLand = distanceTo(width, height, (cell) => !isWater(biomes[cell]));
  const colors = new Uint8ClampedArray(biomes.length * 3);
  // Distances are for a 1024-wide map, so finer maps look the same
  const unit = 1024 / width;
  for (let cell = 0; cell < biomes.length; cell++) {
    let color: RGB;
    if (isWater(biomes[cell])) {
      const x = cell % width;
      const y = Math.floor(cell / width);
      const toEdge = Math.min(x, y, width - 1 - x, height - 1 - y) / (width * FADE);
      color = water(cell, toLand[cell] * unit);
      if (toEdge < 1) color = mix(background, color, toEdge);
    } else {
      color = land(cell);
    }
    colors.set(color, cell * 3);
  }
  return colors;
}

const WOODS: BiomeType[] = [
  "taiga",
  "forest",
  "temperate_rainforest",
  "tropical_forest",
  "rainforest",
];
const woodCodes = new Set(WOODS.map((biome) => biomeCode[biome]));
export const isWooded = (code: number) => woodCodes.has(code);

const WHITE: RGB = [255, 255, 255];
const depth = (map: MapData, cell: number) => Math.max(0, -map.elevation[cell]);

// ---- Open relief

const RELIEF_BIOMES: Partial<Record<BiomeType, string>> = {
  wetland: "#4f7a5c",
  ice: "#dfe9ee",
  tundra: "#8d978a",
  mountain: "#857f78",
  taiga: "#3f6452",
  forest: "#4d7a45",
  temperate_rainforest: "#2f6a52",
  shrubland: "#8a8a55",
  grassland: "#7f9a54",
  steppe: "#a89a66",
  desert: "#c9ad78",
  savanna: "#a3964e",
  tropical_forest: "#4c8040",
  rainforest: "#2a6a3a",
};
const reliefPalette = BIOMES.map((biome) => hex(RELIEF_BIOMES[biome] ?? "#7f9a54"));
const RELIEF_SEA = stops([0, "#1f5058"], [150, "#17424b"], [1500, "#0f2e37"], [5000, "#0a2029"]);

function reliefCells(map: MapData, muted: boolean) {
  const { width, height, biomes } = map;
  // Softened, because climate zones blend into each other
  const channels = [0, 1, 2].map((channel) =>
    soften(
      Float32Array.from(biomes, (code) => reliefPalette[code][channel]),
      width,
      height,
      2
    )
  );
  return paintCells(
    map,
    hex("#0a2029"),
    (cell) => (biomes[cell] === biomeCode.lake ? RELIEF_SEA[0][1] : along(RELIEF_SEA, depth(map, cell))),
    (cell) => {
      const color: RGB = [channels[0][cell], channels[1][cell], channels[2][cell]];
      if (!muted) return color;
      const gray = (color[0] + color[1] + color[2]) / 3;
      return mix([0, 0, 0], mix(color, [gray, gray, gray], 0.55), 0.72);
    }
  );
}

// ---- Survey sheet

const SURVEY_SEA = stops([0, "#d3eaf2"], [200, "#bfe0ec"], [2500, "#a9d3e4"], [5000, "#98c8dc"]);
const SURVEY_LAND = stops(
  [0, "#f7f9f3"],
  [400, "#f3f4e6"],
  [1200, "#efe7cf"],
  [2500, "#e6d3b4"],
  [4500, "#dcc4a6"]
);

function surveyCells(map: MapData, faded: boolean) {
  const { width, height, biomes, elevation } = map;
  const woods = soften(
    Float32Array.from(biomes, (code) => (isWooded(code) ? 1 : 0)),
    width,
    height,
    2
  );
  return paintCells(
    map,
    hex("#9ccadd"),
    (cell) =>
      biomes[cell] === biomeCode.lake ? hex("#bfe0ec") : along(SURVEY_SEA, depth(map, cell)),
    (cell) => {
      let color = along(SURVEY_LAND, elevation[cell]);
      color = mix(color, hex("#bcd9a4"), woods[cell] * 0.75);
      if (biomes[cell] === biomeCode.ice) color = WHITE;
      return faded ? mix(color, hex("#fbfcf9"), 0.5) : color;
    }
  );
}

// ---- One-ink module

const INK = hex("#1b4fd6");

function moduleCells(map: MapData) {
  return paintCells(
    map,
    INK,
    (cell, toLand) => {
      if (map.biomes[cell] === biomeCode.lake) return INK;
      // Lines that echo the coast, fainter further out
      for (const [at, strength] of [[6, 0.6], [12, 0.45], [19, 0.3]]) {
        const closeness = 1.1 - Math.abs(toLand - at);
        if (closeness > 0) return mix(INK, WHITE, Math.min(1, closeness) * strength);
      }
      return INK;
    },
    () => WHITE
  );
}

// ---- Gazetteer

const GAZETTEER_LAND = stops(
  [0, "#b9dca4"],
  [300, "#dbe8a8"],
  [800, "#f6e3a1"],
  [1600, "#edc083"],
  [2800, "#d79a6c"]
);
const GAZETTEER_SEA = stops([0, "#9cc5e3"], [9, "#b1d2ea"], [18, "#c3ddef"], [28, "#d2e6f3"]);

function gazetteerCells(map: MapData, plain: boolean) {
  return paintCells(
    map,
    hex("#d2e6f3"),
    (cell, toLand) =>
      map.biomes[cell] === biomeCode.lake ? GAZETTEER_SEA[0][1] : band(GAZETTEER_SEA, toLand),
    (cell) => {
      if (plain) return hex("#f4f4ee");
      const color = band(GAZETTEER_LAND, map.elevation[cell]);
      return map.biomes[cell] === biomeCode.ice ? mix(color, WHITE, 0.85) : color;
    }
  );
}

export const MAP_STYLES: Record<SkinId, MapStyle> = {
  relief: {
    background: "#0a2029",
    terrain: (map) => reliefCells(map, false),
    political: (map) => reliefCells(map, true),
    shading: { gain: 2.6, min: -0.62, max: 0.5 },
    tint: { inside: 0.55, edge: 0.8, edgeWidth: 9 },
    border: { rgb: hex("#071418"), strength: 0.85 },
    outline: WHITE,
    river: "#4f9aa6",
    label: {
      font: "600 {size}px 'Instrument Sans', sans-serif",
      color: "#ffffff",
      halo: "rgba(4, 16, 15, 0.8)",
    },
    capital: { fill: "#ffffff", stroke: "#071418" },
  },
  survey: {
    background: "#9ccadd",
    terrain: (map) => surveyCells(map, false),
    political: (map) => surveyCells(map, true),
    shading: { gain: 0.9, min: -0.22, max: 0.1 },
    tint: { inside: 0.25, edge: 0.95, edgeWidth: 13 },
    contours: { rgb: hex("#9c5f34"), every: 500, strength: 0.45 },
    coast: { rgb: hex("#17637f"), strength: 0.8 },
    border: { rgb: hex("#b0125b"), strength: 0.8 },
    outline: hex("#1c2b31"),
    river: "#1f7fa6",
    label: {
      font: "600 {size}px Barlow, sans-serif",
      color: "#1c2b31",
      halo: "rgba(255, 255, 255, 0.85)",
    },
    capital: { fill: "#ffffff", stroke: "#1c2b31", square: true },
    graticule: {
      line: "rgba(23, 99, 127, 0.35)",
      text: "#123f50",
      font: "500 13px Barlow, sans-serif",
    },
  },
  module: {
    background: "#1b4fd6",
    terrain: moduleCells,
    political: moduleCells,
    shading: { gain: 2.5, min: -1, max: 0 },
    tint: { inside: 0, edge: 0, edgeWidth: 0 },
    ink: INK,
    border: { rgb: INK, strength: 1 },
    outline: INK,
    river: "#1b4fd6",
    label: { font: "750 {size}px Archivo, sans-serif", color: "#1b4fd6", plate: "#ffffff" },
    capital: { fill: "#1b4fd6", stroke: "#ffffff", square: true },
  },
  gazetteer: {
    background: "#d2e6f3",
    terrain: (map) => gazetteerCells(map, false),
    political: (map) => gazetteerCells(map, true),
    shading: { gain: 1.15, min: -0.2, max: 0.1 },
    tint: { inside: 1, edge: 1, edgeWidth: 1 },
    recolor: (rgb) => mix(rgb, WHITE, 0.45),
    coast: { rgb: hex("#3f7fae"), strength: 0.7 },
    border: { rgb: WHITE, strength: 1 },
    outline: hex("#1d2f5c"),
    river: "#4b8fc0",
    label: {
      font: "700 {size}px 'Bricolage Grotesque', sans-serif",
      color: "#14224a",
      halo: "rgba(255, 255, 255, 0.6)",
    },
    capital: { fill: "#14224a", stroke: "#ffffff" },
  },
};

/** Patterns that stand in for colors in a one-ink skin; the CSS swatches match. */
export const PATTERN_COUNT = 16;

/** How much ink a pattern puts at a point, from 0 to 1. The second eight are denser. */
export function patternInk(pattern: number, x: number, y: number): number {
  const gap = pattern % PATTERN_COUNT < 8 ? 9 : 5;
  const line = (at: number) => (((at % gap) + gap) % gap < 1.6 ? 1 : 0);
  const slant = Math.SQRT1_2;
  switch (pattern % 8) {
    case 0:
      return line((x + y) * slant);
    case 1: {
      const dx = (((x % gap) + gap) % gap) - gap / 2;
      const dy = (((y % gap) + gap) % gap) - gap / 2;
      return dx * dx + dy * dy < 3.2 ? 1 : 0;
    }
    case 2:
      return line((x - y) * slant);
    case 3:
      return line(y);
    case 4:
      return Math.max(line(x), line(y));
    case 5:
      return gap === 9 ? 0 : 0.45;
    case 6:
      return line(x);
    default:
      return Math.max(line((x + y) * slant), line((x - y) * slant));
  }
}
