/** Distance in cells to the nearest cell where `isSource`, close to straight-line. */
export function distanceTo(
  width: number,
  height: number,
  isSource: (cell: number) => boolean
): Float32Array {
  const DIAGONAL = Math.SQRT2;
  const distance = new Float32Array(width * height);
  for (let cell = 0; cell < distance.length; cell++) distance[cell] = isSource(cell) ? 0 : 1e6;
  return spread(distance, width, height, DIAGONAL);
}

/** Two sweeps, each passing distances on from the neighbors already visited. */
export function spread(
  distance: Float32Array,
  width: number,
  height: number,
  diagonal = Math.SQRT2
): Float32Array {
  for (let y = 0, cell = 0; y < height; y++) {
    for (let x = 0; x < width; x++, cell++) {
      let best = distance[cell];
      if (best === 0) continue;
      if (x > 0) best = Math.min(best, distance[cell - 1] + 1);
      if (y > 0) {
        best = Math.min(best, distance[cell - width] + 1);
        if (x > 0) best = Math.min(best, distance[cell - width - 1] + diagonal);
        if (x < width - 1) best = Math.min(best, distance[cell - width + 1] + diagonal);
      }
      distance[cell] = best;
    }
  }
  for (let y = height - 1, cell = distance.length - 1; y >= 0; y--) {
    for (let x = width - 1; x >= 0; x--, cell--) {
      let best = distance[cell];
      if (best === 0) continue;
      if (x < width - 1) best = Math.min(best, distance[cell + 1] + 1);
      if (y < height - 1) {
        best = Math.min(best, distance[cell + width] + 1);
        if (x < width - 1) best = Math.min(best, distance[cell + width + 1] + diagonal);
        if (x > 0) best = Math.min(best, distance[cell + width - 1] + diagonal);
      }
      distance[cell] = best;
    }
  }
  return distance;
}

/** Average each cell with the 3x3 around it, `times` over. */
export function soften(values: Float32Array, width: number, height: number, times: number) {
  let from = values;
  for (let pass = 0; pass < times * 2; pass++) {
    const step = pass % 2 === 0 ? 1 : width;
    const to = new Float32Array(from.length);
    for (let cell = 0; cell < from.length; cell++) {
      const at = step === 1 ? cell % width : Math.floor(cell / width);
      const last = step === 1 ? width - 1 : height - 1;
      const before = at > 0 ? from[cell - step] : from[cell];
      const after = at < last ? from[cell + step] : from[cell];
      to[cell] = (before + from[cell] + after) / 3;
    }
    from = to;
  }
  return from;
}
