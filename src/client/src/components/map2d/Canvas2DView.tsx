import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MapData } from "../../engine/types";
import { isWater } from "../../engine/regions";
import { useEditorStore } from "../../hooks/useEditorStore";
import { useMapPending, useMapStore } from "../../hooks/useMapStore";
import { useWorldState, useWorldStore } from "../../hooks/useWorldStore";
import { replayEvents } from "../../world/replay";
import { layerHolders, layerLabels, renderMap, riverPaths } from "./renderMap";

/** Mouse travel, in pixels, before a press counts as a drag instead of a click. */
const CLICK_SLOP = 4;

export default function Canvas2DView() {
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

  // Pan/zoom state as refs to avoid re-renders during drag
  const offset = useRef({ x: 0, y: 0 });
  const zoom = useRef(1);
  const [panning, setPanning] = useState(false);

  const image = useMemo(
    () => mapData && renderMap(mapData, state, layer, selectedId),
    [mapData, state, layer, selectedId]
  );
  const rivers = useMemo(() => (mapData ? riverPaths(mapData) : []), [mapData]);
  const labels = useMemo(
    () => (mapData ? layerLabels(mapData, state, layer) : []),
    [mapData, state, layer]
  );

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || !mapData || !image) return;

    const { scale, left, top } = placement(canvas, mapData, zoom.current, offset.current);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(image, left, top, mapData.width * scale, mapData.height * scale);

    ctx.save();
    ctx.translate(left, top);
    ctx.scale(scale, scale);
    ctx.lineCap = "round";
    ctx.strokeStyle = "#39699f";
    for (const { path, width } of rivers) {
      ctx.lineWidth = Math.max(width, 0.6 / scale);
      ctx.stroke(path);
    }
    ctx.restore();

    // Markers and names are drawn at screen size so they stay readable
    const toScreen = (p: { x: number; y: number }) =>
      [left + (p.x + 0.5) * scale, top + (p.y + 0.5) * scale] as const;
    ctx.lineJoin = "round";
    if (layer === "states") {
      for (const { capital } of state.factions.values()) {
        const region = capital === null ? undefined : mapData.regionMap.regions[capital];
        if (!region) continue;
        ctx.beginPath();
        ctx.arc(...toScreen(region), 4, 0, Math.PI * 2);
        ctx.fillStyle = "#fff";
        ctx.strokeStyle = "#1a1a2e";
        ctx.lineWidth = 2;
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillStyle = "#fff";
    ctx.strokeStyle = "rgba(15, 15, 30, 0.85)";
    ctx.lineWidth = 3;
    for (const label of labels) {
      const size = Math.max(11, Math.min(26, Math.sqrt(label.size) * scale * 0.12));
      ctx.font = `600 ${size}px Georgia, serif`;
      const [x, y] = toScreen(label);
      ctx.strokeText(label.text, x, y - 6);
      ctx.fillText(label.text, x, y - 6);
    }
  }, [mapData, image, rivers, labels, layer, state]);

  // Keep a stable ref to draw for listeners that outlive a render
  const drawRef = useRef(draw);
  useEffect(() => {
    drawRef.current = draw;
    draw();
  }, [draw]);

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
      zoom.current = Math.max(0.1, Math.min(10, zoom.current * (e.deltaY > 0 ? 0.9 : 1.1)));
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
    const { scale, left, top } = placement(canvas, mapData, zoom.current, offset.current);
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
        style={{
          display: "block",
          width: "100%",
          height: "100%",
          touchAction: "none",
          cursor: panning ? "grabbing" : tool === "select" ? "grab" : "crosshair",
        }}
        onPointerDown={handlePointerDown}
      />
      {(pending || error) && (
        <div
          role={error ? "alert" : "status"}
          aria-label="Map status"
          style={{
            position: "absolute",
            top: 12,
            left: "50%",
            transform: "translateX(-50%)",
            padding: "6px 14px",
            borderRadius: 4,
            background: "rgba(22, 22, 42, 0.9)",
            fontSize: 13,
            pointerEvents: "none",
          }}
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

function placement(canvas: HTMLCanvasElement, map: MapData, zoom: number, offset: Point) {
  const scale = zoom * Math.min(canvas.width / map.width, canvas.height / map.height);
  return {
    scale,
    left: canvas.width / 2 + offset.x - (map.width * scale) / 2,
    top: canvas.height / 2 + offset.y - (map.height * scale) / 2,
  };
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
