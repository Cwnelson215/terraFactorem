import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isWater, type MapData } from "../../engine/types";
import { useEditorStore } from "../../hooks/useEditorStore";
import { useMapPending, useMapStore } from "../../hooks/useMapStore";
import { useSettingsStore } from "../../hooks/useSettingsStore";
import { useWorldState, useWorldStore } from "../../hooks/useWorldStore";
import { replayEvents } from "../../world/replay";
import { MAP_STYLES, type MapStyle } from "./mapStyles";
import {
  layerHolders,
  layerLabels,
  mapColors,
  renderCloseUp,
  renderOverview,
  riverPaths,
} from "./renderMap";

/** Mouse travel, in pixels, before a press counts as a drag instead of a click. */
const CLICK_SLOP = 4;
/** Cells larger than this many pixels are redrawn smoothly once the view settles. */
const CLOSE_UP_SCALE = 1.2;
const SETTLE_MS = 120;
const MAX_ZOOM = 20;

/** Space, in pixels, that controls cover around the map when it's fitted to the screen. */
export interface Insets {
  top?: number;
  bottom?: number;
}

const NO_INSETS: Insets = {};

export default function Canvas2DView({ insets = NO_INSETS }: { insets?: Insets }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mapData = useMapStore((s) => s.mapData);
  const error = useMapStore((s) => s.error);
  const pending = useMapPending();
  const chosenLayer = useEditorStore((s) => s.layer);
  // Territory belongs to the coming map, so don't draw it on the old one
  const layer = pending ? "terrain" : chosenLayer;
  const tool = useEditorStore((s) => s.tool);
  const selectedId = useEditorStore((s) => s.selectedId);
  const state = useWorldState();
  const style = MAP_STYLES[useSettingsStore((s) => s.skin)];
  const latitude = useMapStore((s) => s.mapParams?.latitude ?? 0);

  // Pan/zoom state as refs to avoid re-renders during drag
  const offset = useRef({ x: 0, y: 0 });
  const zoom = useRef(1);
  const [panning, setPanning] = useState(false);

  const colors = useMemo(
    () => mapData && mapColors(mapData, state, layer, selectedId, style),
    [mapData, state, layer, selectedId, style]
  );
  const image = useMemo(() => colors && renderOverview(colors), [colors]);
  const rivers = useMemo(() => (mapData ? riverPaths(mapData) : []), [mapData]);
  const labels = useMemo(
    () => (mapData ? layerLabels(mapData, state, layer) : []),
    [mapData, state, layer]
  );

  const settleTimer = useRef<ReturnType<typeof setTimeout>>();
  const drawAt = useCallback((closeUp: boolean) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || !mapData || !image || !colors) return;

    const { scale, left, top } = placement(canvas, mapData, zoom.current, offset.current, insets);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (closeUp) {
      renderCloseUp(colors, ctx, { scale, left, top });
    } else {
      ctx.imageSmoothingEnabled = scale < 1;
      ctx.drawImage(image, left, top, mapData.width * scale, mapData.height * scale);
    }

    ctx.save();
    ctx.translate(left, top);
    ctx.scale(scale, scale);
    ctx.lineCap = "round";
    ctx.strokeStyle = style.river;
    for (const { path, width } of rivers) {
      // Widen more slowly than the map does, or rivers would swallow close-ups
      ctx.lineWidth = Math.max(0.6, width * Math.min(scale, scale ** 0.5)) / scale;
      ctx.stroke(path);
    }
    ctx.restore();

    // Markers and names are drawn at screen size so they stay readable
    const toScreen = (p: { x: number; y: number }) =>
      [left + (p.x + 0.5) * scale, top + (p.y + 0.5) * scale] as const;
    ctx.lineJoin = "round";
    if (style.graticule) drawLatitudes(ctx, mapData, style.graticule, latitude, { scale, top });
    if (layer === "states") {
      for (const { capital } of state.factions.values()) {
        const region = capital === null ? undefined : mapData.regionMap.regions[capital];
        if (!region) continue;
        const [x, y] = toScreen(region);
        ctx.beginPath();
        if (style.capital.square) ctx.rect(x - 4, y - 4, 8, 8);
        else ctx.arc(x, y, 4, 0, Math.PI * 2);
        ctx.fillStyle = style.capital.fill;
        ctx.strokeStyle = style.capital.stroke;
        ctx.lineWidth = 2;
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 3;
    for (const label of labels) {
      const size = Math.max(13, Math.min(26, Math.sqrt(label.size) * scale * 0.12));
      ctx.font = labelFont(style, size);
      const [x, y] = toScreen(label);
      const middle = y - 6 - size / 2;
      const { color, halo, plate } = style.label;
      if (plate) {
        // The selected name is reversed, as there are no colors to pick it out
        const chosen = label.id === selectedId;
        const width = ctx.measureText(label.text).width + 12;
        ctx.fillStyle = chosen ? color : plate;
        ctx.fillRect(x - width / 2, middle - size * 0.7, width, size * 1.4);
        ctx.fillStyle = chosen ? plate : color;
      } else {
        ctx.fillStyle = color;
      }
      if (halo) {
        ctx.strokeStyle = halo;
        ctx.strokeText(label.text, x, middle);
      }
      ctx.fillText(label.text, x, middle);
    }
  }, [mapData, image, colors, rivers, labels, layer, state, style, latitude, selectedId, insets]);

  // Draw quickly while things move, then sharply once they stop
  const draw = useCallback(() => {
    drawAt(false);
    clearTimeout(settleTimer.current);
    const canvas = canvasRef.current;
    if (!canvas || !mapData) return;
    const { scale } = placement(canvas, mapData, zoom.current, offset.current, insets);
    // Fine patterns blur when scaled at all
    if (scale > CLOSE_UP_SCALE || style.ink) {
      settleTimer.current = setTimeout(() => drawAt(true), SETTLE_MS);
    }
  }, [drawAt, mapData, style, insets]);
  useEffect(() => () => clearTimeout(settleTimer.current), []);

  // Keep a stable ref to draw for listeners that outlive a render
  const insetsRef = useRef(insets);
  insetsRef.current = insets;
  const drawRef = useRef(draw);
  useEffect(() => {
    drawRef.current = draw;
    draw();
  }, [draw]);

  // Canvas text doesn't wait for web fonts, so draw again once the skin's has loaded
  useEffect(() => {
    let current = true;
    document.fonts.load(labelFont(style, 16)).then(
      () => current && drawRef.current(),
      () => {} // the fallback font is already showing
    );
    return () => {
      current = false;
    };
  }, [style]);

  // Resize observer — stable, does not depend on draw
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const observer = new ResizeObserver(() => {
      canvas.width = canvas.clientWidth;
      canvas.height = canvas.clientHeight;
      drawRef.current();
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  // Attach non-passive wheel listener to avoid passive listener warnings
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const handler = (e: WheelEvent) => {
      e.preventDefault();
      const before = zoom.current;
      zoom.current = Math.max(0.1, Math.min(MAX_ZOOM, before * (e.deltaY > 0 ? 0.9 : 1.1)));
      // Keep the point under the mouse where it is
      const rect = canvas.getBoundingClientRect();
      const { top = 0, bottom = 0 } = insetsRef.current;
      const mouseX = e.clientX - rect.left - canvas.width / 2;
      const mouseY = e.clientY - rect.top - (canvas.height + top - bottom) / 2;
      const change = zoom.current / before;
      offset.current = {
        x: mouseX - (mouseX - offset.current.x) * change,
        y: mouseY - (mouseY - offset.current.y) * change,
      };
      drawRef.current();
    };
    canvas.addEventListener("wheel", handler, { passive: false });
    return () => canvas.removeEventListener("wheel", handler);
  }, []);

  /** The land regions under a line on screen, so fast strokes leave no gaps. */
  const regionsAlong = (from: Point, to: Point): number[] => {
    const canvas = canvasRef.current;
    if (!canvas || !mapData || pending) return [];
    const rect = canvas.getBoundingClientRect();
    const { scale, left, top } = placement(canvas, mapData, zoom.current, offset.current, insets);
    const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / scale));
    const found = new Set<number>();
    for (let i = 0; i <= steps; i++) {
      const screenX = from.x + ((to.x - from.x) * i) / steps - rect.left;
      const screenY = from.y + ((to.y - from.y) * i) / steps - rect.top;
      const x = Math.floor((screenX - left) / scale);
      const y = Math.floor((screenY - top) / scale);
      if (x < 0 || y < 0 || x >= mapData.width || y >= mapData.height) continue;
      const cell = y * mapData.width + x;
      const region = mapData.regionMap.regionAt[cell];
      if (region >= 0 && !isWater(mapData.biomes[cell])) found.add(region);
    }
    return [...found];
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button > 1) return;
    e.preventDefault(); // stops middle-click scrolling
    (document.activeElement as HTMLElement | null)?.blur(); // so Ctrl+Z reaches the map
    const canvas = e.currentTarget;
    canvas.setPointerCapture(e.pointerId);
    const start = { x: e.clientX, y: e.clientY };
    const stroke = crypto.randomUUID();
    const painting = e.button === 0 && !e.shiftKey && (tool === "paint" || tool === "erase");
    let last = start;
    let moved = false;

    const paint = (to: Point) => paintRegions(regionsAlong(last, to), stroke);
    if (painting) paint(start);
    else setPanning(true);

    const onMove = (e: PointerEvent) => {
      const to = { x: e.clientX, y: e.clientY };
      moved ||= Math.hypot(to.x - start.x, to.y - start.y) >= CLICK_SLOP;
      if (painting) {
        paint(to);
      } else {
        if (!moved) return;
        offset.current = {
          x: offset.current.x + to.x - last.x,
          y: offset.current.y + to.y - last.y,
        };
        drawRef.current();
      }
      last = to;
    };
    const onEnd = (e: PointerEvent) => {
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onEnd);
      canvas.removeEventListener("pointercancel", onEnd);
      setPanning(false);
      if (!painting && !moved && e.type === "pointerup" && e.button === 0) {
        clickRegion(regionsAlong(start, start)[0]);
      }
    };
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onEnd);
    canvas.addEventListener("pointercancel", onEnd);
  };

  return (
    <>
      <canvas
        ref={canvasRef}
        className="map-canvas"
        style={{
          background: style.background,
          cursor: panning ? "grabbing" : tool === "select" ? "grab" : "crosshair",
        }}
        onPointerDown={handlePointerDown}
      />
      {(pending || error) && (
        <div
          role={error ? "alert" : "status"}
          aria-label="Map status"
          className="map-status"
        >
          {error ?? "Shaping the land…"}
        </div>
      )}
    </>
  );
}

interface Point {
  x: number;
  y: number;
}

function placement(
  canvas: HTMLCanvasElement,
  map: MapData,
  zoom: number,
  offset: Point,
  { top: above = 0, bottom: below = 0 }: Insets
) {
  const space = Math.max(1, canvas.height - above - below);
  const scale = zoom * Math.min(canvas.width / map.width, space / map.height);
  return {
    scale,
    left: canvas.width / 2 + offset.x - (map.width * scale) / 2,
    top: above + space / 2 + offset.y - (map.height * scale) / 2,
  };
}

function labelFont(style: MapStyle, size: number): string {
  return style.label.font.replace("{size}", String(Math.round(size)));
}

const KM_PER_DEGREE = 111.2;

/** Lines of latitude across the whole view, as close together as leaves room to read them. */
function drawLatitudes(
  ctx: CanvasRenderingContext2D,
  map: MapData,
  look: NonNullable<MapStyle["graticule"]>,
  middle: number,
  { scale, top }: { scale: number; top: number }
) {
  const { width, height } = ctx.canvas;
  const perDegree = ((KM_PER_DEGREE * map.height) / map.sizeKm) * scale;
  const step = [1, 2, 5, 10, 20].find((degrees) => degrees * perDegree >= 80) ?? 30;
  const center = top + (map.height * scale) / 2;
  const latitudeAt = (y: number) => middle + (center - y) / perDegree;
  ctx.save();
  ctx.lineWidth = 1;
  ctx.strokeStyle = look.line;
  ctx.fillStyle = look.text;
  ctx.font = look.font;
  ctx.textAlign = "left";
  ctx.textBaseline = "bottom";
  const first = Math.max(-90, Math.ceil(latitudeAt(height) / step) * step);
  for (let degrees = first; degrees <= Math.min(90, latitudeAt(0)); degrees += step) {
    const y = Math.round(center - (degrees - middle) * perDegree) + 0.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
    const side = degrees > 0 ? "N" : degrees < 0 ? "S" : "";
    ctx.fillText(`${Math.abs(degrees)}°${side}`, 8, y - 3);
  }
  ctx.restore();
}

/** Read straight from the stores: strokes outlive the render that started them. */
function current() {
  const { world, editSetup } = useWorldStore.getState();
  const { layer, tool, selectedId, select } = useEditorStore.getState();
  const state = replayEvents(world.events, world.currentDate);
  const territory = layerHolders(state, layer);
  const holder = selectedId === null ? undefined : territory?.holders.get(selectedId);
  return { editSetup, layer, tool, select, territory, holder };
}

function paintRegions(regions: number[], stroke: string) {
  if (regions.length === 0) return;
  const { editSetup, layer, tool, territory, holder } = current();
  if (!territory || (tool === "paint" && !holder)) return;
  const id = tool === "erase" ? null : (holder?.id ?? null);
  const changed = regions.filter((region) => (territory.holderOf.get(region) ?? null) !== id);
  if (changed.length === 0) return;
  editSetup(
    [
      layer === "cultures"
        ? { type: "regions_settled", regions: changed, cultureId: id }
        : { type: "regions_claimed", regions: changed, factionId: id },
    ],
    stroke
  );
}

function clickRegion(region: number | undefined) {
  const { editSetup, tool, select, territory, holder } = current();
  if (!territory) return;
  if (tool === "select") {
    select(region === undefined ? null : (territory.holderOf.get(region) ?? null));
  } else if (tool === "capital" && holder && region !== undefined) {
    // Moving a capital onto someone else's land takes that region too
    editSetup([
      { type: "regions_claimed", regions: [region], factionId: holder.id },
      { type: "capital_moved", factionId: holder.id, region },
    ]);
    useEditorStore.getState().setTool("select");
  }
}
