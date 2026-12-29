/** Helpers for maps stored as one number per cell, row by row. */

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** 0 below `from`, 1 above `to`, and a smooth curve between. */
export function smoothstep(from: number, to: number, value: number): number {
  const t = clamp((value - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
}

/** A bell curve: 1 at the center, falling off over `width`. */
export function bell(value: number, center: number, width: number): number {
  const t = (value - center) / width;
  return Math.exp(-t * t);
}

/** Average over a square, twice, which is close to a Gaussian blur. */
export function blur(
  source: ArrayLike<number>,
  width: number,
  height: number,
  radius: number
): Float32Array {
  let data: Float32Array = Float32Array.from(source);
  if (radius < 1) return data;
  for (let pass = 0; pass < 2; pass++) {
    data = blurLines(data, width, height, radius, 1, width);
    data = blurLines(data, height, width, radius, width, 1);
  }
  return data;
}

function blurLines(
  source: Float32Array,
  length: number,
  lines: number,
  radius: number,
  step: number,
  lineStep: number
): Float32Array {
  const result = new Float32Array(source.length);
  for (let line = 0; line < lines; line++) {
    const start = line * lineStep;
    let sum = 0;
    let count = 0;
    for (let i = 0; i < Math.min(radius, length); i++) {
      sum += source[start + i * step];
      count++;
    }
    for (let i = 0; i < length; i++) {
      if (i + radius < length) {
        sum += source[start + (i + radius) * step];
        count++;
      }
      if (i - radius - 1 >= 0) {
        sum -= source[start + (i - radius - 1) * step];
        count--;
      }
      result[start + i * step] = sum / count;
    }
  }
  return result;
}

/** Call `visit` for each connected group of cells that pass `test`. */
export function eachGroup(
  width: number,
  height: number,
  test: (cell: number) => boolean,
  visit: (cells: number[], touchesEdge: boolean) => void
): void {
  const total = width * height;
  const seen = new Uint8Array(total);
  for (let start = 0; start < total; start++) {
    if (seen[start] || !test(start)) continue;
    seen[start] = 1;
    const cells = [start];
    let touchesEdge = false;
    const add = (cell: number) => {
      if (seen[cell] || !test(cell)) return;
      seen[cell] = 1;
      cells.push(cell);
    };
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      const x = cell % width;
      if (x > 0) add(cell - 1);
      else touchesEdge = true;
      if (x < width - 1) add(cell + 1);
      else touchesEdge = true;
      if (cell >= width) add(cell - width);
      else touchesEdge = true;
      if (cell < total - width) add(cell + width);
      else touchesEdge = true;
    }
    visit(cells, touchesEdge);
  }
}

/** Read between cells. Positions past the edge give the edge. */
export function interpolate(
  data: Float32Array,
  width: number,
  height: number,
  x: number,
  y: number
): number {
  const cx = clamp(x, 0, width - 1);
  const cy = clamp(y, 0, height - 1);
  const x0 = Math.floor(cx);
  const y0 = Math.floor(cy);
  const x1 = Math.min(width - 1, x0 + 1);
  const y1 = Math.min(height - 1, y0 + 1);
  const tx = cx - x0;
  const ty = cy - y0;
  return (
    (data[y0 * width + x0] * (1 - tx) + data[y0 * width + x1] * tx) * (1 - ty) +
    (data[y1 * width + x0] * (1 - tx) + data[y1 * width + x1] * tx) * ty
  );
}
