/** Where water flows from each land cell. */
export interface Drainage {
  /** The surface with every hollow filled just enough to drain. */
  filled: Float32Array;
  /** The next cell downstream, or -1 at the sea or the edge of the map. */
  downstream: Int32Array;
  /** Land cells ordered so that each comes after the one it drains to. */
  order: Int32Array;
}

/** Slope given to filled hollows so that water still crosses them, in meters per cell. */
const FILL_SLOPE = 0.01;
const DIAGONAL = Math.SQRT2;

/**
 * Flood inland from the sea, always continuing from the lowest open cell
 * (the "priority-flood" method), then send each cell's water down its steepest slope.
 */
export function findDrainage(
  elevation: Float32Array,
  sea: Uint8Array,
  width: number,
  height: number
): Drainage {
  const total = elevation.length;
  const filled = Float32Array.from(elevation);
  const downstream = new Int32Array(total).fill(-1);
  const closed = Uint8Array.from(sea);
  const heap = new CellHeap(total);
  const order = new Int32Array(total);
  let count = 0;

  const onEdge = (x: number, y: number) =>
    x === 0 || y === 0 || x === width - 1 || y === height - 1;
  for (let cell = 0; cell < total; cell++) {
    if (sea[cell]) filled[cell] = 0;
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const cell = y * width + x;
      if (sea[cell]) continue;
      const coast =
        onEdge(x, y) ||
        sea[cell - 1] || sea[cell + 1] || sea[cell - width] || sea[cell + width] ||
        sea[cell - width - 1] || sea[cell - width + 1] ||
        sea[cell + width - 1] || sea[cell + width + 1];
      if (!coast) continue;
      filled[cell] = Math.max(filled[cell], FILL_SLOPE);
      closed[cell] = 1;
      heap.push(filled[cell], cell);
    }
  }

  while (heap.size > 0) {
    const cell = heap.pop();
    order[count++] = cell;
    const x = cell % width;
    const y = (cell - x) / width;
    let steepest = 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const next = ny * width + nx;
        if (!closed[next]) {
          closed[next] = 1;
          filled[next] = Math.max(filled[next], filled[cell] + FILL_SLOPE);
          heap.push(filled[next], next);
          continue;
        }
        const slope =
          ((filled[cell] - filled[next]) / (dx !== 0 && dy !== 0 ? DIAGONAL : 1)) *
          wobble(cell, next);
        if (slope > steepest) {
          steepest = slope;
          downstream[cell] = next;
        }
      }
    }
  }
  return { filled, downstream, order: order.subarray(0, count) };
}

/**
 * A fixed random factor per pair of cells. With only 8 directions to flow in,
 * rivers on plains would otherwise run in long straight lines (the "Rho8" method).
 */
function wobble(cell: number, next: number): number {
  let hash = Math.imul(cell, 0x9e3779b1) ^ Math.imul(next, 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 15), 0x2c1b3c6d);
  return 0.5 + (((hash ^ (hash >>> 13)) >>> 0) / 0x100000000);
}

/** Add up what each cell collects from itself and everything upstream. */
export function accumulate(
  { downstream, order }: Drainage,
  amount: (cell: number) => number
): Float32Array {
  const flow = new Float32Array(downstream.length);
  for (let i = order.length - 1; i >= 0; i--) {
    const cell = order[i];
    flow[cell] += amount(cell);
    if (downstream[cell] !== -1) flow[downstream[cell]] += flow[cell];
  }
  return flow;
}

/** A min-heap on flat arrays: much faster than MinHeap for whole maps. */
export class CellHeap {
  size = 0;
  private keys: Float32Array;
  private cells: Int32Array;

  constructor(capacity: number) {
    this.keys = new Float32Array(capacity);
    this.cells = new Int32Array(capacity);
  }

  /** The key pop() would remove. */
  get lowest(): number {
    return this.keys[0];
  }

  push(key: number, cell: number): void {
    const { keys, cells } = this;
    let i = this.size++;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (keys[parent] <= key) break;
      keys[i] = keys[parent];
      cells[i] = cells[parent];
      i = parent;
    }
    keys[i] = key;
    cells[i] = cell;
  }

  pop(): number {
    const { keys, cells } = this;
    const top = cells[0];
    const size = --this.size;
    const key = keys[size];
    const cell = cells[size];
    let i = 0;
    for (;;) {
      let child = 2 * i + 1;
      if (child >= size) break;
      if (child + 1 < size && keys[child + 1] < keys[child]) child++;
      if (keys[child] >= key) break;
      keys[i] = keys[child];
      cells[i] = cells[child];
      i = child;
    }
    keys[i] = key;
    cells[i] = cell;
    return top;
  }
}
