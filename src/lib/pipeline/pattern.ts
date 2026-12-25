export interface PaleDiamondPattern {
  data: Uint8ClampedArray;
  /** Right/down source-edge strengths for each pixel, in [0, 1]. */
  edgeBarriers: Float32Array;
  /** Alternating diamond color for pale-paper pixels; 255 marks foreground. */
  diamondColor: Uint8Array;
  /** Unique grid cell for each paper pixel, or -1 outside the pattern. */
  diamondCell: Int32Array;
  colors: [[number, number, number], [number, number, number]];
}

const luminance = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;

function isPalePaper(data: Uint8ClampedArray, i: number): boolean {
  const r = data[i], g = data[i + 1], b = data[i + 2];
  return Math.min(r, g, b) >= 170 && Math.max(r, g, b) - Math.min(r, g, b) <= 90;
}

function dilate(mask: Uint8Array, w: number, h: number, radius: number): Uint8Array {
  const horizontal = new Uint8Array(mask.length);
  const out = new Uint8Array(mask.length);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let count = 0;
    for (let x = 0; x <= radius && x < w; x++) count += mask[row + x];
    for (let x = 0; x < w; x++) {
      horizontal[row + x] = count > 0 ? 1 : 0;
      const remove = x - radius;
      const add = x + radius + 1;
      if (remove >= 0) count -= mask[row + remove];
      if (add < w) count += mask[row + add];
    }
  }
  for (let x = 0; x < w; x++) {
    let count = 0;
    for (let y = 0; y <= radius && y < h; y++) count += horizontal[y * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = count > 0 ? 1 : 0;
      const remove = y - radius;
      const add = y + radius + 1;
      if (remove >= 0) count -= horizontal[remove * w + x];
      if (add < h) count += horizontal[add * w + x];
    }
  }
  return out;
}

/**
 * Detects a repeated diamond grid in the clear top margin, then restores that same two-tone
 * grid in pale paper pixels. Foreground colors and the people-shaped mask are left as supplied.
 */
export function clarifyPaleDiamondPattern(
  data: Uint8ClampedArray,
  w: number,
  h: number,
): PaleDiamondPattern | null {
  const top0 = Math.max(0, Math.round(h * 0.02));
  const top1 = Math.max(top0 + 1, Math.round(h * 0.22));
  let mean = 0;
  let samples = 0;
  for (let y = top0; y < top1; y += 2) {
    for (let x = 0; x < w; x += 2) {
      const i = (y * w + x) * 4;
      if (!isPalePaper(data, i)) continue;
      mean += luminance(data[i], data[i + 1], data[i + 2]);
      samples++;
    }
  }
  if (samples < w * h * 0.01) return null;
  mean /= samples;

  const correlation = (dx: number, dy: number) => {
    let dot = 0, aa = 0, bb = 0;
    let n = 0;
    for (let y = top0; y < top1 - dy; y += 2) {
      for (let x = 0; x < w - dx; x += 2) {
        const p = (y * w + x) * 4;
        const q = ((y + dy) * w + x + dx) * 4;
        if (!isPalePaper(data, p) || !isPalePaper(data, q)) continue;
        const a = luminance(data[p], data[p + 1], data[p + 2]) - mean;
        const b = luminance(data[q], data[q + 1], data[q + 2]) - mean;
        dot += a * b;
        aa += a * a;
        bb += b * b;
        n++;
      }
    }
    return n > samples * 0.25 && aa && bb ? dot / Math.sqrt(aa * bb) : -1;
  };
  const periodMin = Math.max(24, Math.round(Math.min(w, h) * 0.025));
  const periodMax = Math.min(Math.round(Math.min(w, h) * 0.12), Math.round((top1 - top0) * 0.42));
  let periodX = 0, periodY = 0, bestX = -1, bestY = -1;
  for (let p = periodMin; p <= periodMax; p++) {
    const xScore = correlation(p, 0);
    const yScore = correlation(0, p);
    if (xScore > bestX) { bestX = xScore; periodX = p; }
    if (yScore > bestY) { bestY = yScore; periodY = p; }
  }
  if (bestX < 0.5 || bestY < 0.5 || Math.abs(periodX - periodY) > Math.max(4, periodX * 0.12)) return null;
  const period = Math.round((periodX + periodY) / 2);

  const points: { x: number; y: number; l: number; r: number; g: number; b: number }[] = [];
  for (let y = top0; y < top1; y += 3) {
    for (let x = 0; x < w; x += 3) {
      const i = (y * w + x) * 4;
      if (!isPalePaper(data, i)) continue;
      points.push({ x, y, l: luminance(data[i], data[i + 1], data[i + 2]), r: data[i], g: data[i + 1], b: data[i + 2] });
    }
  }
  const scorePhase = (phaseA: number, phaseB: number) => {
    let sum0 = 0, sum1 = 0, n0 = 0, n1 = 0;
    for (const point of points) {
      const parity = (Math.floor((2 * point.x + point.y - phaseA) / period) + Math.floor((2 * point.x - point.y - phaseB) / period)) & 1;
      if (parity) { sum1 += point.l; n1++; } else { sum0 += point.l; n0++; }
    }
    if (n0 < points.length * 0.15 || n1 < points.length * 0.15) return -1;
    const delta = Math.abs(sum0 / n0 - sum1 / n1);
    return delta * Math.sqrt((n0 * n1) / (points.length * points.length));
  };
  const step = Math.max(1, Math.round(period / 8));
  let phaseA = 0, phaseB = 0, bestScore = -1;
  for (let a = 0; a < period; a += step) {
    for (let b = 0; b < period; b += step) {
      const score = scorePhase(a, b);
      if (score > bestScore) { bestScore = score; phaseA = a; phaseB = b; }
    }
  }
  const coarseA = phaseA, coarseB = phaseB;
  for (let da = -step; da <= step; da += 2) {
    for (let db = -step; db <= step; db += 2) {
      const a = (coarseA + da + period) % period;
      const b = (coarseB + db + period) % period;
      const score = scorePhase(a, b);
      if (score > bestScore) { bestScore = score; phaseA = a; phaseB = b; }
    }
  }
  if (bestScore < 2) return null;

  const sums = [new Float64Array(3), new Float64Array(3)];
  const counts = [0, 0];
  for (const point of points) {
    const parity = (Math.floor((2 * point.x + point.y - phaseA) / period) + Math.floor((2 * point.x - point.y - phaseB) / period)) & 1;
    const target = sums[parity];
    target[0] += point.r; target[1] += point.g; target[2] += point.b; counts[parity]++;
  }
  const centers = sums.map((sum, group) => sum.map((v) => v / Math.max(1, counts[group])));

  const foreground = new Uint8Array(w * h);
  for (let p = 0; p < w * h; p++) if (!isPalePaper(data, p * 4)) foreground[p] = 1;
  const protectedPixels = dilate(foreground, w, h, Math.max(4, Math.round(period * 0.12)));
  const out = Uint8ClampedArray.from(data);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      const i = p * 4;
      if (protectedPixels[p] || !isPalePaper(data, i)) continue;
      const parity = (Math.floor((2 * x + y - phaseA) / period) + Math.floor((2 * x - y - phaseB) / period)) & 1;
      for (let c = 0; c < 3; c++) out[i + c] = Math.round(centers[parity][c] * 0.88 + data[i + c] * 0.12);
    }
  }

  const edgeBarriers = new Float32Array(w * h * 2);
  const diamondColor = new Uint8Array(w * h);
  diamondColor.fill(255);
  const diamondCell = new Int32Array(w * h).fill(-1);
  const cellStride = Math.ceil((2 * w + h) / period) + 5;
  const cellOffset = Math.ceil(h / period) + 2;
  const cell = (x: number, y: number) => [
    Math.floor((2 * x + y - phaseA) / period),
    Math.floor((2 * x - y - phaseB) / period),
  ];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x, i = p * 4;
      if (!isPalePaper(out, i)) continue;
      const [a, b] = cell(x, y);
      diamondColor[p] = (a + b) & 1;
      diamondCell[p] = (a + 2) * cellStride + b + cellOffset;
      if (x + 1 < w && isPalePaper(out, (p + 1) * 4)) {
        const [ra, rb] = cell(x + 1, y);
        if (a !== ra || b !== rb) edgeBarriers[p * 2] = 1;
      }
      if (y + 1 < h && isPalePaper(out, (p + w) * 4)) {
        const [da, db] = cell(x, y + 1);
        if (a !== da || b !== db) edgeBarriers[p * 2 + 1] = 1;
      }
    }
  }
  return {
    data: out,
    edgeBarriers,
    diamondColor,
    diamondCell,
    colors: [
      [Math.round(centers[0][0]), Math.round(centers[0][1]), Math.round(centers[0][2])],
      [Math.round(centers[1][0]), Math.round(centers[1][1]), Math.round(centers[1][2])],
    ],
  };
}
