// A ready-made drawing as a color-by-number page. The drawing is drawn on a grid without
// smoothing, so every pixel is exactly one of its paint colors; each connected patch of one
// color is a shape, numbered by its color. The page is the same kind as a photo's, so it's
// drawn, printed and keyed the same way; only the ink details are added on top.

import { drawPage, minLabelRadius, type Page } from "@/lib/page";
import { boundaryDistance, labelPoints } from "@/lib/pipeline/distance";
import { labelComponents } from "@/lib/pipeline/regions";
import { rgbToLab } from "@/lib/pipeline/color";
import type { PipelineResult, RGB } from "@/lib/pipeline";
import { INK, SIZE, type HalloweenDesign } from "./designs";

/** Grid the drawing is cut into shapes on (pixels a side). */
const GRID = 1200;
/** Patches smaller than this many grid pixels (where shapes just touch) join a neighbor. */
const MIN_PATCH = 80;

export interface HalloweenPage {
  design: HalloweenDesign;
  page: Page;
  /** Shapes too small to hold a readable number (should be none). */
  unnumbered: number;
}

const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

function svg(body: string, px: number, crisp: boolean, h = SIZE) {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${h}" width="${px}" height="${Math.round((px * h) / SIZE)}"` +
    `${crisp ? ' shape-rendering="crispEdges"' : ""}>${body}</svg>`
  );
}

function loadSvg(markup: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Couldn't draw the picture"));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
  });
}

/** Paint colors used in the drawing, in order of first use. */
function paints(design: HalloweenDesign): string[] {
  const found = [...design.shapes.matchAll(/(?:fill|stroke)="(#[0-9A-Fa-f]{6})"/g)].map((m) => m[1].toUpperCase());
  return [...new Set(found)];
}

/**
 * Patches smaller than MIN_PATCH take the color most of their border touches, until none
 * are left (slivers where two shapes just meet, a corner of a star).
 */
function joinSpecks(map: Uint8Array, w: number, h: number) {
  for (let round = 0; round < 4; round++) {
    const { labels, count, area } = labelComponents(map, w, h);
    const small = (l: number) => area[l] < MIN_PATCH;
    let changed = false;
    const votes = new Map<number, Map<number, number>>();
    for (let p = 0; p < w * h; p++) {
      const l = labels[p];
      if (!small(l)) continue;
      const x = p % w;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) {
        if (q < 0 || q >= w * h || labels[q] === l) continue;
        const v = votes.get(l) ?? new Map<number, number>();
        v.set(map[q], (v.get(map[q]) ?? 0) + 1);
        votes.set(l, v);
      }
    }
    const to = new Int16Array(count).fill(-1);
    for (const [l, v] of votes) to[l] = [...v.entries()].sort((a, b) => b[1] - a[1])[0][0];
    for (let p = 0; p < w * h; p++) {
      const t = to[labels[p]];
      if (t >= 0 && t !== map[p]) {
        map[p] = t;
        changed = true;
      }
    }
    if (!changed) break;
  }
}

/**
 * Shapes too thin to hold a number (where a background line just grazes a shape) take the
 * color of the neighbor they share the most border with. Paper and ink are left as they are,
 * and so is a hole of background inside one shape (the middle of an "o" or a "B"): without it
 * the letter would be a blob, so it stays, outlined, even with no room for its number.
 */
function joinThin(map: Uint8Array, w: number, h: number, minRadius: number) {
  // The background: the color covering the most of the drawing.
  const area = new Map<number, number>();
  for (let p = 0; p < w * h; p++) if (map[p]) area.set(map[p], (area.get(map[p]) ?? 0) + 1);
  const bg = [...area.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  for (let round = 0; round < 3; round++) {
    const { labels, count, color } = labelComponents(map, w, h);
    const { radius } = labelPoints(labels, count, w, h, boundaryDistance(labels, w, h));
    const thin = (l: number) => color[l] !== 0 && radius[l] < minRadius;
    const votes = new Map<number, Map<number, number>>();
    for (let p = 0; p < w * h; p++) {
      const l = labels[p];
      if (!thin(l)) continue;
      const x = p % w;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) {
        if (q < 0 || q >= w * h || map[q] === 0 || labels[q] === l) continue;
        const v = votes.get(l) ?? new Map<number, number>();
        v.set(map[q], (v.get(map[q]) ?? 0) + 1);
        votes.set(l, v);
      }
    }
    // A hole: background enclosed by a single other color.
    for (const [l, v] of votes) if (color[l] === bg && v.size === 1) votes.delete(l);
    if (!votes.size) break;
    const to = new Int16Array(count).fill(-1);
    for (const [l, v] of votes) to[l] = [...v.entries()].sort((a, b) => b[1] - a[1])[0][0];
    for (let p = 0; p < w * h; p++) if (to[labels[p]] >= 0) map[p] = to[labels[p]];
  }
}

/** The color-by-number page of `design`, with numbers at least `fontFrac` of the page width. */
export async function makeHalloweenPage(design: HalloweenDesign, fontFrac: number): Promise<HalloweenPage> {
  const colors = paints(design);
  // Palette: 0 is the paper (and the ink, both left uncolored), then the paints.
  const rgbs = colors.map(hex);
  const ink = hex(INK);

  // A taller drawing (a 5 × 7 card) is cut on a grid as much taller.
  const GH = Math.round((GRID * (design.height ?? SIZE)) / SIZE);
  const img = await loadSvg(svg(design.shapes + design.ink, GRID, true, design.height));
  const canvas = document.createElement("canvas");
  canvas.width = GRID;
  canvas.height = GH;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, GRID, GH);
  ctx.drawImage(img, 0, 0, GRID, GH);
  const data = ctx.getImageData(0, 0, GRID, GH).data;

  // Each pixel to its nearest paint (0 for paper or ink; ink is 255 until specks are joined,
  // so a fleck of ink inside a shape doesn't split it).
  const INK_ID = 255;
  const choices: [number, RGB][] = [[0, [255, 255, 255]], [INK_ID, ink], ...rgbs.map((c, i): [number, RGB] => [i + 1, c])];
  const map = new Uint8Array(GRID * GH);
  const memo = new Map<number, number>();
  for (let p = 0; p < map.length; p++) {
    const r = data[p * 4], g = data[p * 4 + 1], b = data[p * 4 + 2];
    const k = (r << 16) | (g << 8) | b;
    let best = memo.get(k);
    if (best === undefined) {
      let bd = Infinity;
      for (const [id, c] of choices) {
        const d = (c[0] - r) ** 2 + (c[1] - g) ** 2 + (c[2] - b) ** 2;
        if (d < bd) {
          bd = d;
          best = id;
        }
      }
      memo.set(k, best!);
    }
    map[p] = best!;
  }
  joinSpecks(map, GRID, GH);
  for (let p = 0; p < map.length; p++) if (map[p] === INK_ID) map[p] = 0;
  const minRadius = minLabelRadius(GRID, 1, fontFrac);
  joinThin(map, GRID, GH, minRadius);

  const comps = labelComponents(map, GRID, GH);
  const labels = Uint16Array.from(comps.labels);
  const pts = labelPoints(labels, comps.count, GRID, GH, boundaryDistance(labels, GRID, GH));
  const palette: RGB[] = [[255, 255, 255], ...rgbs];
  const result: PipelineResult = {
    width: GRID,
    height: GH,
    palette,
    regionCount: comps.count,
    labels,
    regionColor: comps.color,
    regionArea: comps.area,
    labelX: pts.x,
    labelY: pts.y,
    labelRadius: pts.radius,
    background: 0,
    timings: {},
  };

  // Numbered dark to light, like photo pages; only the colors still on the page.
  const used = new Set(comps.color);
  const lab = new Float32Array(3);
  const order = rgbs
    .map((rgb, i) => {
      rgbToLab(rgb[0], rgb[1], rgb[2], lab, 0);
      return { index: i + 1, rgb, L: lab[0] };
    })
    .filter((c) => used.has(c.index))
    .sort((a, b) => a.L - b.L);
  const numbers = new Uint8Array(palette.length);
  const key = order.map((c, i) => {
    numbers[c.index] = i + 1;
    return { n: i + 1, rgb: c.rgb };
  });

  let shapes = 0;
  let unnumbered = 0;
  for (let i = 0; i < comps.count; i++) {
    if (comps.color[i] === 0) continue;
    shapes++;
    if (pts.radius[i] < minRadius) unnumbered++;
  }

  const page: Page = {
    width: GRID,
    height: GH,
    layers: [{ result, x: 0, y: 0, scale: 1, outlineBlank: true }],
    numbers: [numbers],
    key,
    shapes,
    fontFrac,
  };
  return { design, page, unnumbered };
}

/** Ink drawings already made, by design and size. */
const inkCache = new Map<string, Promise<HTMLImageElement>>();

/** Draws the page (see drawPage), then its ink details on top, crisp at any size. */
export async function drawHalloweenPage(canvas: HTMLCanvasElement, hp: HalloweenPage, view: "outline" | "colored", pxScale = 1) {
  drawPage(canvas, hp.page, view, pxScale);
  const px = canvas.width;
  const id = `${hp.design.id}@${px}`;
  let ink = inkCache.get(id);
  if (!ink) inkCache.set(id, (ink = loadSvg(svg(hp.design.ink, px, false, hp.design.height))));
  canvas.getContext("2d")!.drawImage(await ink, 0, 0, px, canvas.height);
}

/** The drawing in full color, as an SVG (for the gallery). */
export const previewSvg = (design: HalloweenDesign) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${design.height ?? SIZE}">${design.shapes}${design.ink}</svg>`;

/** Biggest number in a math problem (addition and subtraction within 20). */
const MATH_MAX = 20;

/** A small repeatable random number generator, so a page's problems are the same every time. */
function seeded(seed: string) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

/**
 * An addition or subtraction problem whose answer is `n` (all numbers 1 to MATH_MAX). A
 * `short` one (for a small shape) keeps to single digits where it can, so it fits.
 */
function problem(n: number, rand: () => number, short = false): string {
  const between = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));
  if (short) {
    if (n === 1) {
      const a = between(2, 9);
      return `${a} − ${a - 1}`;
    }
    if (n <= 10) {
      const a = between(Math.max(1, n - 9), Math.min(9, n - 1));
      return `${a} + ${n - a}`;
    }
    const b = between(n - 9, 9);
    return `${n - b} + ${b}`;
  }
  // Addition needs two parts of at least 1, so 1 is always a subtraction.
  if (n >= 2 && rand() < 0.5) {
    const a = between(1, n - 1);
    return `${a} + ${n - a}`;
  }
  const b = between(1, Math.max(1, MATH_MAX - n));
  return `${n + b} − ${b}`;
}

/** Shapes narrower than this many of the smallest number's radius get a short problem. */
const SHORT_PROBLEM_RADIUS = 1.8;

/**
 * The page with a math problem on every shape instead of its number (addition and
 * subtraction; the answer is the color number). The same design always gets the same problems.
 */
export function withMath(hp: HalloweenPage): HalloweenPage {
  const rand = seeded(hp.design.id);
  const small = minLabelRadius(hp.page.width, 1, hp.page.fontFrac) * SHORT_PROBLEM_RADIUS;
  const labels = hp.page.layers.map(({ result }, li) =>
    Array.from({ length: result.regionCount }, (_, i) => {
      const n = hp.page.numbers[li][result.regionColor[i]];
      return n ? problem(n, rand, result.labelRadius[i] < small) : undefined;
    }),
  );
  return { ...hp, page: { ...hp.page, labels } };
}

/** Biggest factor in a multiplication problem (times tables up to 10 × 10). */
const TIMES_MAX = 10;

/**
 * The page with a multiplication problem on every shape (older kids). Each color's number in
 * the key becomes an answer from the times tables (12, 18, 24…, different for every color,
 * smallest for color 1), and each shape asks for it (3 × 6). The same design always gets the
 * same problems.
 */
export function withTimes(hp: HalloweenPage): HalloweenPage {
  const rand = seeded(`${hp.design.id}×`);
  const pairs = new Map<number, [number, number][]>();
  for (let a = 2; a <= TIMES_MAX; a++) for (let b = a; b <= TIMES_MAX; b++) pairs.set(a * b, [...(pairs.get(a * b) ?? []), [a, b]]);
  // Answers that can be asked more than one way (24 = 3 × 8 = 4 × 6) first, so problems vary.
  const pool = [...pairs.keys()].map((v) => ({ v, r: rand() })).sort((x, y) => pairs.get(y.v)!.length - pairs.get(x.v)!.length || x.r - y.r).map(({ v }) => v);
  const answers = pool.slice(0, hp.page.key.length).sort((x, y) => x - y);
  const labels = hp.page.layers.map(({ result }, li) =>
    Array.from({ length: result.regionCount }, (_, i) => {
      const n = hp.page.numbers[li][result.regionColor[i]];
      if (!n) return undefined;
      const ways = pairs.get(answers[n - 1])!;
      const [a, b] = ways[Math.floor(rand() * ways.length)];
      return rand() < 0.5 ? `${a} × ${b}` : `${b} × ${a}`;
    }),
  );
  return { ...hp, page: { ...hp.page, labels, answers } };
}

/** Fractions for fraction problems: ones Arial draws as one character, so problems stay short. */
const FRACTIONS: [string, number][] = [["½", 0.5], ["¼", 0.25], ["¾", 0.75], ["1½", 1.5], ["2½", 2.5]];
/** Decimals for decimal problems. */
const DECIMALS: [string, number][] = [["0.2", 0.2], ["0.3", 0.3], ["0.4", 0.4], ["0.5", 0.5], ["0.6", 0.6], ["0.8", 0.8], ["1.5", 1.5], ["2.5", 2.5]];
/** Biggest whole number a fraction or decimal is multiplied by. */
const PART_TIMES_MAX = 40;

/**
 * The page with a problem multiplying a fraction or a decimal by a whole number on every
 * shape (ages 10 and up): ¾ × 12, 0.4 × 6. Each color's number in the key becomes its answer
 * (different for every color, smallest for color 1); fraction problems have whole-number
 * answers, decimal ones may have a decimal (2.4). The same design always gets the same problems.
 */
function withParts(hp: HalloweenPage, parts: [string, number][], wholeOnly: boolean, tag: string): HalloweenPage {
  const rand = seeded(`${hp.design.id}${tag}`);
  const ways = new Map<number, [string, number][]>();
  for (const [label, v] of parts) {
    for (let b = 2; b <= (v >= 1 ? 12 : PART_TIMES_MAX); b++) {
      const ans = Math.round(v * b * 10) / 10;
      if (wholeOnly && !Number.isInteger(ans)) continue;
      if (ans < 1 || ans > 40) continue;
      ways.set(ans, [...(ways.get(ans) ?? []), [label, b]]);
    }
  }
  // Answers that can be asked more than one way first, so problems vary.
  const pool = [...ways.keys()].map((v) => ({ v, r: rand() })).sort((x, y) => ways.get(y.v)!.length - ways.get(x.v)!.length || x.r - y.r).map(({ v }) => v);
  const answers = pool.slice(0, hp.page.key.length).sort((x, y) => x - y);
  const labels = hp.page.layers.map(({ result }, li) =>
    Array.from({ length: result.regionCount }, (_, i) => {
      const n = hp.page.numbers[li][result.regionColor[i]];
      if (!n) return undefined;
      const options = ways.get(answers[n - 1])!;
      const [part, b] = options[Math.floor(rand() * options.length)];
      return rand() < 0.5 ? `${part} × ${b}` : `${b} × ${part}`;
    }),
  );
  return { ...hp, page: { ...hp.page, labels, answers } };
}

/** Fraction problems (¾ × 12): whole-number answers in the key. */
export const withFractions = (hp: HalloweenPage) => withParts(hp, FRACTIONS, true, "½");
/** Decimal problems (0.4 × 6): answers in the key, some of them decimals. */
export const withDecimals = (hp: HalloweenPage) => withParts(hp, DECIMALS, false, ".");
