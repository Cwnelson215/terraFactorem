export interface CarryInput {
  width: number;
  height: number;
  /** Flow in cells per day; positive is east (u) and south (v). */
  u: Float32Array;
  v: Float32Array;
  /** Exchange with each neighbor, per day. */
  mixing: Float32Array;
  /** How fast the value is pulled to `target`, per day. */
  pull: Float32Array;
  target: Float32Array;
  /** How fast it is lost, per day. */
  loss: Float32Array;
  /** What flows in over the edge beside each cell. */
  outside: Float32Array;
  /** The most a cell can hold. */
  limit?: Float32Array;
  /** 1 where nothing flows. */
  blocked?: Uint8Array;
  passes: number;
}

/**
 * Find the steady state of something carried by a flow, such as water in the
 * wind or heat in the sea. `excess` is what arrives per day above the limit.
 */
export function carry(input: CarryInput): { value: Float32Array; excess: Float32Array } {
  const { width, height, u, v, mixing, pull, target, loss, outside, limit, blocked } = input;
  // A border of extra cells holds what flows in from outside
  const stride = width + 2;
  const grid = new Float32Array(stride * (height + 2));
  const wall = new Uint8Array(grid.length);
  for (let y = 0; y < height + 2; y++) {
    for (let x = 0; x < stride; x++) {
      const cell =
        Math.min(Math.max(y - 1, 0), height - 1) * width +
        Math.min(Math.max(x - 1, 0), width - 1);
      grid[y * stride + x] = outside[cell];
      wall[y * stride + x] = blocked ? blocked[cell] : 0;
    }
  }
  const excess = new Float32Array(width * height);

  const update = (x: number, y: number) => {
    const cell = y * width + x;
    const i = (y + 1) * stride + x + 1;
    if (wall[i]) return;
    let gain = pull[cell] * target[cell];
    let flow = 0;
    const mix = mixing[cell];
    const fromX = u[cell] > 0 ? i - 1 : i + 1;
    const fromY = v[cell] > 0 ? i - stride : i + stride;
    if (!wall[fromX]) {
      gain += Math.abs(u[cell]) * grid[fromX];
      flow += Math.abs(u[cell]);
    }
    if (!wall[fromY]) {
      gain += Math.abs(v[cell]) * grid[fromY];
      flow += Math.abs(v[cell]);
    }
    if (!wall[i - 1]) { gain += mix * grid[i - 1]; flow += mix; }
    if (!wall[i + 1]) { gain += mix * grid[i + 1]; flow += mix; }
    if (!wall[i - stride]) { gain += mix * grid[i - stride]; flow += mix; }
    if (!wall[i + stride]) { gain += mix * grid[i + stride]; flow += mix; }
    let next = gain / (flow + pull[cell] + loss[cell]);
    if (limit && next > limit[cell]) {
      excess[cell] = (next - limit[cell]) * flow;
      next = limit[cell];
    } else {
      excess[cell] = 0;
    }
    grid[i] = next;
  };
  // Sweeping in every direction lets things cross the whole map in one pass
  for (let pass = 0; pass < input.passes; pass++) {
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) update(x, y);
    for (let y = height - 1; y >= 0; y--) for (let x = width - 1; x >= 0; x--) update(x, y);
    for (let y = 0; y < height; y++) for (let x = width - 1; x >= 0; x--) update(x, y);
    for (let y = height - 1; y >= 0; y--) for (let x = 0; x < width; x++) update(x, y);
  }

  const value = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    value.set(grid.subarray((y + 1) * stride + 1, (y + 1) * stride + 1 + width), y * width);
  }
  return { value, excess };
}
