// A printable page built from one or more pipeline results ("layers"). With the background
// kept, the people and pets are made into a paint-by-number on their own, in full detail, and
// laid over a separate, coarser paint-by-number of the scene. Each layer is placed in page
// pixels; the color key is shared, so the same color gets the same number in every layer.

import { labDist2, labInGamut, labToRgb, rgbToLab } from "@/lib/pipeline/color";
import { boundaryDistance, labelPoints } from "@/lib/pipeline/distance";
import { labelComponents } from "@/lib/pipeline/regions";
import { teethWalls } from "@/lib/pipeline/teeth";
import { traceOutlines, type Outline } from "@/lib/outlines";
import { HAIR_BAND, HAIR_NUMBER, PATCH_GROUP, type PipelineResult, type RGB } from "@/lib/pipeline";

export interface Layer {
  result: PipelineResult;
  /** Top-left of the layer on the page, in page pixels. */
  x: number;
  y: number;
  /** Page pixels per working pixel of this layer. */
  scale: number;
  /** Draw the outline where this layer meets its own blank (cut-out) area. */
  outlineBlank: boolean;
  /** Keep this layer's colors as they are (people): no cooling nudge for backgrounds. */
  natural?: boolean;
  /** The people layer: never broken up in `gentle` mode (see buildPage). */
  people?: boolean;
  /** No one's face is really in this layer (only a chin at the edge was found). */
  noFaces?: boolean;
}

export interface Page {
  width: number;
  height: number;
  /** Bottom to top. */
  layers: Layer[];
  /** Per layer: palette index -> color number (0 = not numbered). */
  numbers: Uint8Array[];
  key: { n: number; rgb: RGB; markerCode?: string }[];
  /** Number of shapes to color, over all layers. */
  shapes: number;
  /** Smallest readable number as a share of the page width, set by the print size. */
  fontFrac: number;
  /** Murals need a number in every connected shape, including small pieces on a sheet edge. */
  numberEveryShape?: boolean;
  /**
   * Per layer, per shape: text printed instead of the shape's number (a math problem whose
   * answer is the number). A shape too small for its text keeps the plain number.
   */
  labels?: (string | undefined)[][];
  /**
   * Per color number (index n − 1): what the key and the page print for it instead of n (the
   * answer of a multiplication problem: 12, 18, 24…). The colors stay numbered 1, 2, 3 inside.
   */
  answers?: number[];
  /** Source-aligned facial feature strokes for curated paintings, in page pixels. */
  faceInk?: [number, number][][];
  /** Optional source-derived linework for a repeated pale background pattern. */
  patternOverlay?: {
    edges: Float32Array;
    diamondColor: Uint8Array;
    diamondCell: Int32Array;
    colorNumbers: [number, number];
    width: number;
    height: number;
    x: number;
    y: number;
    scale: number;
  };
  /**
   * The scene's colors (pages with people on a layer of their own): by the scene's palette
   * index, its color group, its color before and as printed. Given back to buildPage when the
   * same photo is made with faces shown, so the scene comes out exactly the same.
   */
  sceneColors?: SceneColors;
  /** The people's colors (people layer palette index -> color), to keep them exactly with extra colors on. */
  peopleColors?: SceneColors;
}

export type SceneColors = Map<number, { group: number; rgb: RGB; lab: number[]; final: RGB }>;

/**
 * By default, every pair of colors in the key must differ by at least this (ΔE, where about
 * 10 is the smallest difference that's easy to see on paper); closer colors share one number.
 */
const DISTINCT = 10;
/** Two very dark key colors must differ by at least this (ΔE)... */
const DARK_DISTINCT = 14;
/** ...easing back to the usual difference as the lighter of the two gets this light (Lab L). */
const DARK_KEY_L = 40;
/** Two colors both darker than this (Lab L)... */
const SAME_BLACK_L = 11;
/** ...and this close in tint (ΔE of a and b) are the same black (see canMerge). */
const SAME_BLACK_TINT = 8;
/**
 * Photos lose some color on the way to a handful of paints (averaging, smoothing), so the
 * paint colors are made livelier: more saturated, by LIVELY (skin a little less, so faces
 * don't turn orange). Grays stay gray. Light warm colors (blond hair, sand, sunlit grass) get
 * a little extra yellow.
 */
const LIVELY = 1.3;
const LIVELY_SKIN = 1.12;
const WARM_YELLOW = 1.12;
/** A color in the range of skin tones: warm (Lab hue between orange and yellow), not gray, not too dark. */
function skinLike(lab: Float32Array): boolean {
  const [L, a, b] = lab;
  const chroma = Math.hypot(a, b);
  const hue = (Math.atan2(b, a) * 180) / Math.PI;
  return L >= SKIN_LIKE_L[0] && L <= SKIN_LIKE_L[1] && chroma >= SKIN_LIKE_CHROMA[0] && chroma <= SKIN_LIKE_CHROMA[1] && hue >= SKIN_LIKE_HUE[0] && hue <= SKIN_LIKE_HUE[1];
}
/** Skin tones' ranges, in Lab: lightness, colorfulness (chroma) and hue (degrees). */
const SKIN_LIKE_L = [35, 90];
const SKIN_LIKE_CHROMA = [10, 60];
const SKIN_LIKE_HUE = [25, 90];

function lively(c: { lab: Float32Array; faces: boolean; hair: boolean }): RGB {
  const [L, a, b] = c.lab;
  const k = c.faces ? LIVELY_SKIN : LIVELY;
  const warm = !c.faces && L > 55 && b > 8 && b > a ? WARM_YELLOW : 1;
  // Boost only as far as the screen can show: past that, a channel clips and the color
  // shifts (a bright orange turns red), so back off until it fits.
  let t = 1;
  if (!labInGamut(L, a * k, b * k * warm)) {
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2;
      if (labInGamut(L, a * (1 + (k - 1) * mid), b * (1 + (k * warm - 1) * mid))) lo = mid;
      else hi = mid;
    }
    t = lo;
  }
  return labToRgb(L, a * (1 + (k - 1) * t), b * (1 + (k * warm - 1) * t));
}

/**
 * Background colors in a warm photo (golden light on dry brush) all come out as tans and
 * browns, close to each other. With `cool` > 0, some are nudged toward cooler colors, the way
 * a painter would: muted olive and khaki tones (foliage washed out by warm light) turn toward
 * soft sage green, and pale washed-out tones get a light blue tint. Saturated golds and warm
 * browns stay as they are. `cool` 0 leaves everything alone; 1 is the full nudge.
 */
function coolBoost(rgb: RGB, cool: number): RGB {
  if (cool <= 0) return rgb;
  const lab = new Float32Array(3);
  rgbToLab(rgb[0], rgb[1], rgb[2], lab, 0);
  const L = lab[0];
  let a = lab[1];
  let b = lab[2];
  const chroma = Math.hypot(a, b);
  const hue = (Math.atan2(b, a) * 180) / Math.PI;
  if (chroma < COOL_OLIVE_CHROMA && hue > 55 && hue < 120 && L > 20 && L < 80) {
    // Olive and khaki: turn toward sage green, more for the more muted.
    const t = cool * (1 - chroma / COOL_OLIVE_CHROMA);
    const h = ((hue + (COOL_GREEN_HUE - hue) * Math.min(1, t * 1.2)) * Math.PI) / 180;
    const c = Math.max(chroma, 10 * t) * (1 + 0.3 * t);
    a = c * Math.cos(h);
    b = c * Math.sin(h);
  } else if (L >= 80 && chroma < COOL_PALE_CHROMA) {
    // Pale and washed out: a light blue tint.
    a -= 2 * cool;
    b -= 9 * cool;
  } else {
    return rgb;
  }
  return labToRgb(L, a, b);
}
/** Foliage tones: Lab chroma below this; they turn toward this hue (degrees, a sage green). */
const COOL_OLIVE_CHROMA = 30;
const COOL_GREEN_HUE = 135;
/** Pale tones: Lab chroma below this get a blue tint. */
const COOL_PALE_CHROMA = 14;

/** Skin colors closer than this (ΔE) share a number: a person's arms and legs are exact copies of their face color; different people's skin never is. */
const SAME_SKIN = 0.5;
/** Different people's skin colors are kept at least this far apart (ΔE), nudging lightness. */
const MIN_SKIN_GAP = 7;
/** Touching people's clothes closer than this share of the key's usual difference share a number. */
const NEAR_SAME = 0.5;
/** Something in front and what it meets (sharing at least this share of the page's width of edge)... */
const MIN_APART_EDGE = 0.04;
/** ...that came out closer than this (ΔE, exact copies) are nudged this far apart in lightness. */
const MIN_APART_GAP = 5;
/** Rounds of nudging close key colors apart (each nudge can bring a color near another). */
const KEY_GAP_ROUNDS = 6;
/** Farthest a key color is moved in lightness (Lab L) by that nudging. */
const MAX_KEY_NUDGE = 6;

/** Part kinds (see the pipeline's PartKind). */
const FACE = 1;
const HAIR = 2;
const CLOTHES = 3;
const PET = 4;
/**
 * Smallest readable number, in page pixels: a share of the page width (`fontFrac`, from the
 * print size), so it prints at a readable size however the page is scaled. The pipeline
 * merges away shapes too small for it; the coloring page itself is never colored in (only a
 * pet's black eyes and nose are).
 */
export const minFont = (pageWidth: number, fontFrac: number) => pageWidth * fontFrac;
/** Label radius (working px) a layer's shapes need for a readable number at `scale`. */
export const minLabelRadius = (pageWidth: number, scale: number, fontFrac: number) =>
  minFont(pageWidth, fontFrac) / (1.1 * scale);
/** Largest number, as a multiple of the smallest. */
const MAX_FONT_RATIO = 2.4;

export function buildPage(
  width: number,
  height: number,
  layers: Layer[],
  fontFrac: number,
  distinct = DISTINCT,
  cool = 0,
  maxColors = Infinity,
  /** Biggest shape (page px²): bigger ones are broken into patches of the nearest other colors (murals). */
  maxArea?: number,
  /**
   * Someone's own photo on sheets: only the background is broken up (people, their clothes and
   * pets stay whole), and only into its own nearby shades (up to BREAKUP_GENTLE_MAX apart).
   */
  gentle = false,
  /** A mural without extra colors: the people are never broken into patches (only the scene). */
  wholePeople = false,
  /** The scene's colors as made with faces not shown (see Page.sceneColors): kept exactly. */
  sceneFrom?: SceneColors,
  /**
   * A mural of someone's own photo without extra colors: big shapes break only into nearby
   * shades of their own color (a gray sidewalk into grays), or into pieces of the same color.
   */
  natural = false,
  /** The people's colors from the same mural without extra colors (see Page.peopleColors): kept exactly. */
  peopleFrom?: SceneColors,
  /** Keep painted facial tones close to the source illustration. */
  preserveFaceColors = false,
): Page {
  // Every color used anywhere, with how much of the page it covers.
  type Entry = { layer: number; index: number; rgb: RGB; area: number; kind: number; face?: string; natural?: boolean };
  const entries: Entry[] = [];
  layers.forEach(({ result, scale, natural }, layer) => {
    const area = new Float64Array(result.palette.length);
    for (let i = 0; i < result.regionCount; i++) area[result.regionColor[i]] += result.regionArea[i] * scale * scale;
    if (result.background !== undefined) area[result.background] = 0;
    result.palette.forEach((rgb, index) => {
      if (area[index] <= 0) return;
      const kind = result.partKind?.[index] ?? 0;
      // Whose skin or clothes this is (a person's clothes are a part of their own).
      // A person's arms and neck count as that person's face (not someone else's skin).
      const face =
        kind === FACE || kind === CLOTHES ? `${kind === CLOTHES ? "c" : "f"}${layer}:${(kind === FACE ? result.partPerson?.[index] : undefined) ?? result.partGroup?.[index] ?? 0}` : undefined;
      entries.push({ layer, index, rgb: kind || natural ? rgb : coolBoost(rgb, cool), area: area[index], kind, face, natural });
    });
  });

  // Which people's skin touches someone else's (a cheek-to-cheek hug, a child in arms), and
  // whose clothes touch someone else's (her denim shorts against his dark shorts): only those
  // need their own numbers; people standing apart can share one.
  const touching = new Set<string>();
  layers.forEach(({ result }, layer) => {
    const { width: w, height: h, labels, regionColor, partKind, partGroup } = result;
    const skinOf = (p: number) => {
      const c = regionColor[labels[p]];
      const kind = partKind?.[c];
      return kind === FACE || kind === CLOTHES ? `${kind === CLOTHES ? "c" : "f"}${layer}:${(kind === FACE ? result.partPerson?.[c] : undefined) ?? partGroup?.[c] ?? 0}` : null;
    };
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        const a = skinOf(p);
        if (!a) continue;
        for (const q of [x < w - 1 ? p + 1 : -1, y < h - 1 ? p + w : -1]) {
          const b = q >= 0 ? skinOf(q) : null;
          if (b && b !== a) touching.add(`${a}|${b}`).add(`${b}|${a}`);
        }
      }
    }
  });
  const touch = (a: Set<string>, b: Set<string>) => [...a].some((x) => [...b].some((y) => touching.has(`${x}|${y}`)));

  // Colors that meet along a real stretch of edge where something in front (a person's skin,
  // hair or clothes, a pet) meets what's behind it or someone else: a dog's tan legs on tan
  // sand. Those never share a number, so the two can be colored apart. (Their colors stay the
  // photo's own; only exact copies are nudged, see MIN_APART_GAP.) Counted in page px of edge.
  const apartCount = new Map<string, number>();
  const meet = (a: string, b: string, n: number) => {
    if (a === b) return;
    const k = a < b ? `${a}|${b}` : `${b}|${a}`;
    apartCount.set(k, (apartCount.get(k) ?? 0) + n);
  };
  const isFront = (kind: number | undefined) => kind === FACE || kind === HAIR || kind === CLOTHES || kind === PET;
  layers.forEach(({ result, scale, x: lx, y: ly }, li) => {
    const { width: w, height: h, labels, regionColor, partKind, partGroup, background } = result;
    const colorAt = (p: number) => regionColor[labels[p]];
    // A person's own face, neck and arms are one owner (their skin), not things that meet.
    const owner = (c: number) =>
      isFront(partKind?.[c]) ? `${partKind![c]}:${(partKind![c] === FACE ? result.partPerson?.[c] : undefined) ?? partGroup?.[c] ?? 0}` : "";
    // Within the layer: a front part against anything that isn't the same part.
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        const a = colorAt(p);
        for (const q of [x < w - 1 ? p + 1 : -1, y < h - 1 ? p + w : -1]) {
          if (q < 0) continue;
          const b = colorAt(q);
          if (a === b || a === background || b === background) continue;
          const oa = owner(a), ob = owner(b);
          if ((oa || ob) && oa !== ob) meet(`${li}:${a}`, `${li}:${b}`, scale);
        }
      }
    }
    // A cut-out layer (the people) against the scene under it, along its edge.
    if (li === 0 || background === undefined) return;
    const under = layers[0];
    const u = under.result;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const a = colorAt(y * w + x);
        if (a === background || !isFront(partKind?.[a])) continue;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy;
          if (nx >= 0 && ny >= 0 && nx < w && ny < h && colorAt(ny * w + nx) !== background) continue;
          const sx = Math.floor((lx + (nx + 0.5) * scale - under.x) / under.scale);
          const sy = Math.floor((ly + (ny + 0.5) * scale - under.y) / under.scale);
          if (sx < 0 || sy < 0 || sx >= u.width || sy >= u.height) continue;
          const c0 = u.regionColor[u.labels[sy * u.width + sx]];
          if (c0 !== u.background) meet(`${li}:${a}`, `0:${c0}`, scale);
        }
      }
    }
  });
  const apartOf = new Map<string, Set<string>>();
  for (const [k, n] of apartCount) {
    if (n < MIN_APART_EDGE * width) continue;
    const [a, b] = k.split("|");
    for (const [x, y] of [[a, b], [b, a]]) {
      if (!apartOf.has(x)) apartOf.set(x, new Set());
      apartOf.get(x)!.add(y);
    }
  }
  const keyOf = (e: Entry) => `${e.layer}:${e.index}`;
  const keptApart = (a: Cluster, b: Cluster) => {
    if (!apartOf.size) return false;
    const inB = new Set(b.members.map(keyOf));
    return a.members.some((m) => [...(apartOf.get(keyOf(m)) ?? [])].some((k) => inB.has(k)));
  };

  // Merge the two closest colors (their color becomes the area-weighted mix) until every pair
  // is easy to tell apart and there are no more than `maxColors`. Shapes don't change; colors
  // that were barely different just share a number.
  type Cluster = {
    members: Entry[];
    rgb: RGB;
    lab: Float32Array;
    area: number;
    faces: boolean;
    hair: boolean;
    /** Has colors of a layer drawn in the photo's own colors (faces shown). */
    natural: boolean;
    /** The faces (and skin), and people's clothes, whose colors are in this cluster. */
    who: Set<string>;
    /** Its printed color, settled already (the scene's, see sceneFrom). */
    final?: RGB;
  };
  const toLab = (rgb: RGB) => {
    const lab = new Float32Array(3);
    rgbToLab(rgb[0], rgb[1], rgb[2], lab, 0);
    return lab;
  };
  let clusters: Cluster[] = entries.map((e) => ({
    members: [e],
    rgb: e.rgb,
    lab: toLab(e.rgb),
    area: e.area,
    faces: e.kind === FACE,
    hair: e.kind === HAIR,
    natural: !!e.natural,
    who: new Set(e.face ? [e.face] : []),
  }));
  // A face and hair never share a number, however close their colors are. The skin (or
  // clothes) of two people who touch shares a number only if it's exactly the same color, so
  // faces cheek to cheek don't read as one face, nor two people's clothes as one piece. (A
  // person's arms and legs are exact copies of their face's color, so they still join it.)
  const nearBlacks = (a: Cluster, b: Cluster) =>
    maxColors === Infinity &&
    !a.faces &&
    !b.faces &&
    Math.max(a.lab[0], b.lab[0]) < SAME_BLACK_L &&
    Math.hypot(a.lab[1] - b.lab[1], a.lab[2] - b.lab[2]) < SAME_BLACK_TINT;
  const canMerge = (a: Cluster, b: Cluster, d2: number) => {
    if ((a.faces && b.hair) || (a.hair && b.faces)) return false;
    // With people in the photo's own colors, faces' colors and everything else (hair right
    // next to them) keep apart, so giving faces colors of their own doesn't change the hair.
    if ((a.natural || b.natural) && a.faces !== b.faces) return false;
    // A dark piece of clothing too close in color to what it's beside to tell apart (dark
    // jeans against dark trees) shares that number rather than the two being nudged apart
    // (below), which would lighten the jeans: the clothes keep their own outline, and both
    // stay dark. Only dark ones: a light dress sharing the pale wall's color would vanish
    // into it. Only for a color that's all people's clothes (so trees don't join each other
    // through a shared pair of jeans); not skin, nor hair (dark hair against dark trees would
    // vanish into them).
    const allClothes = (c: Cluster) => c.members.every((m) => m.kind === CLOTHES);
    if (
      (allClothes(a) || allClothes(b)) &&
      !a.faces && !b.faces && !a.hair && !b.hair &&
      Math.max(a.lab[0], b.lab[0]) < DARK_KEY_L &&
      d2 < need2(a, b)
    )
      return true;
    // Two near-blacks of the same tint (a black and an olive-black) color in the same however
    // they're nudged (two swatches you can't tell apart), so they share a number even where
    // they meet or are two people's: each keeps its own outline. A navy or a brown keeps its
    // own (dark jeans stay blue). Pages only, not skin.
    if (nearBlacks(a, b)) return d2 < need2(a, b);
    if (keptApart(a, b)) return false;
    if (a.who.size && b.who.size && touch(a.who, b.who)) {
      // Two people's clothes so nearly the same color that they'd look alike colored in anyway
      // (two black shirts) share a number: each stays its own shape, and the key has no two
      // swatches you can't tell apart. Skin keeps to its own.
      if (!a.faces && !b.faces && d2 < need2(a, b) * NEAR_SAME * NEAR_SAME) return true;
      return d2 < SAME_SKIN * SAME_SKIN;
    }
    return true;
  };
  // Dark colors are harder to tell apart on paper than light ones (a near-black and a dark
  // navy both print nearly black), so two dark colors must differ by more to keep their own
  // numbers: up to DARK_DISTINCT when both are very dark. Pairs are compared by their distance
  // over what they need.
  const need2 = (a: Cluster, b: Cluster) => {
    const t = Math.min(1, Math.max(a.lab[0], b.lab[0]) / DARK_KEY_L);
    const need = Math.max(distinct, distinct + (DARK_DISTINCT - distinct) * (1 - t));
    return need * need;
  };
  // A color limit (murals) counts only what isn't a face shown in its own colors: faces get
  // their colors on top, so turning faces on never takes colors from the rest of the picture.
  const ownFace = (c: Cluster) => c.faces && c.natural;
  // With people on a layer of their own, the scene's colors are settled first, on their own,
  // and the people's colors then either join a scene color (taking it as it is) or keep their
  // own: so whatever is done to the people (faces shown or not) never changes the scene.
  const twoLayer = layers.some((l) => l.people) && layers.some((l) => !l.people);
  const stable = !!sceneFrom && twoLayer;
  const hasScene = (c: Cluster) => c.members.some((m) => !layers[m.layer].people);
  const merge = (allowed: (a: Cluster, b: Cluster) => boolean, limit: (cs: Cluster[]) => boolean) => {
    for (;;) {
      let bi = -1, bj = -1, bd = Infinity, fi = -1, fj = -1, fd = Infinity;
      for (let i = 0; i < clusters.length; i++) {
        for (let j = i + 1; j < clusters.length; j++) {
          if (!allowed(clusters[i], clusters[j])) continue;
          const d = labDist2(clusters[i].lab, 0, clusters[j].lab, 0);
          const nd = d / need2(clusters[i], clusters[j]);
          if (!canMerge(clusters[i], clusters[j], d)) continue;
          if (nd < bd) { bd = nd; bi = i; bj = j; }
          // Over the limit, a merge costs more the more picture it recolors: a big area (the
          // sky's dark blue) isn't turned into another color (the crowd's dark brown) while small
          // ones can join their nearest instead.
          const a = clusters[i], b = clusters[j];
          const cost = (nd * a.area * b.area) / (a.area + b.area);
          if (cost < fd && !ownFace(a) && !ownFace(b)) { fd = cost; fi = i; fj = j; }
        }
      }
      if (bi < 0) break;
      if (bd >= 1) {
        // Over the limit: merge the closest pair that isn't a face in its own colors.
        if (!limit(clusters) || fi < 0) break;
        [bi, bj] = [fi, fj];
      }
      const [a, b] = [clusters[bi], clusters[bj]];
      const area = a.area + b.area;
      // A scene color stays as it is when people's colors join it.
      const keep = stable && hasScene(a) !== hasScene(b) ? (hasScene(a) ? a : b) : null;
      const rgb = keep ? keep.rgb : (a.rgb.map((v, c) => Math.round((v * a.area + b.rgb[c] * b.area) / area)) as RGB);
      clusters = clusters.filter((_, k) => k !== bi && k !== bj);
      clusters.push({
        members: [...a.members, ...b.members],
        rgb,
        lab: toLab(rgb),
        area,
        faces: a.faces || b.faces,
        hair: a.hair || b.hair,
        natural: a.natural || b.natural,
        who: new Set([...a.who, ...b.who]),
        final: keep?.final,
      });
    }
  };
  const counted = (cs: Cluster[]) => cs.filter((c) => !ownFace(c));
  // Extra colors on someone's own photo: the people keep exactly the colors they have without
  // (grouped and colored the same); only the scene's colors are merged.
  const lock = !!peopleFrom && twoLayer && !stable;
  const locked = (c: Cluster) => lock && !!c.final && !hasScene(c);
  if (lock) {
    const groups = new Map<number, Cluster>();
    const rest: Cluster[] = [];
    for (const c of clusters) {
      const e = c.members[0];
      const pc = layers[e.layer].people ? peopleFrom!.get(e.index) : undefined;
      if (!pc) {
        rest.push(c);
        continue;
      }
      let g = groups.get(pc.group);
      if (!g) groups.set(pc.group, (g = { ...c, members: [], rgb: pc.rgb, lab: Float32Array.from(pc.lab), area: 0, who: new Set(), final: pc.final }));
      g.members.push(e);
      g.area += c.area;
      for (const f of c.who) g.who.add(f);
      g.faces ||= c.faces;
      g.hair ||= c.hair;
    }
    clusters = [...groups.values(), ...rest];
    merge((a, b) => !locked(a) && !locked(b), (cs) => counted(cs).length > maxColors);
  } else if (stable) {
    // The scene's colors as they were with faces not shown, grouped and colored the same.
    const groups = new Map<number, Cluster>();
    const rest: Cluster[] = [];
    for (const c of clusters) {
      const e = c.members[0];
      const sc = !layers[e.layer].people ? sceneFrom!.get(e.index) : undefined;
      if (!sc) {
        rest.push(c);
        continue;
      }
      let g = groups.get(sc.group);
      if (!g) groups.set(sc.group, (g = { members: [], rgb: sc.rgb, lab: Float32Array.from(sc.lab), area: 0, faces: false, hair: false, natural: false, who: new Set(), final: sc.final }));
      g.members.push(e);
      g.area += c.area;
    }
    clusters = [...groups.values(), ...rest];
    // People's colors join a scene color only when nearly the same (it's taken as it is).
    merge(
      (a, b) => !(hasScene(a) && hasScene(b)) && (hasScene(a) === hasScene(b) || nearBlacks(a, b) || labDist2(a.lab, 0, b.lab, 0) < need2(a, b) * NEAR_SAME * NEAR_SAME),
      (cs) => counted(cs).length > maxColors,
    );
  } else {
    merge(() => true, (cs) => counted(cs).length > maxColors);
  }
  // Nudges below move a people-only color rather than a scene color (the scene stays put), and
  // a scene color is judged as the scene's alone (people's colors that joined it don't count).
  const fixed = (c: Cluster) => (stable && hasScene(c)) || locked(c);
  const isFace = (c: Cluster) => !fixed(c) && c.faces;
  const isHair = (c: Cluster) => !fixed(c) && c.hair;
  const whoOf = (c: Cluster) => (fixed(c) ? new Set<string>() : c.who);
  /** Moves the two apart in lightness by `gap` in all: half each, or all of it on the one that isn't fixed. */
  const pushApart = (light: Cluster, dark: Cluster, gap: number) => {
    if (fixed(light) && fixed(dark)) return;
    const share = fixed(light) === fixed(dark) ? 0.5 : fixed(light) ? 0 : 1;
    for (const [c, dl] of [[light, gap * share], [dark, -gap * (1 - share)]] as const) {
      if (!dl) continue;
      c.lab[0] = Math.min(95, Math.max(5, c.lab[0] + dl));
      c.rgb = labToRgb(c.lab[0], c.lab[1], c.lab[2]);
    }
  };

  // Touching people's skin that came out nearly the same color is nudged apart in lightness
  // (the lighter a little lighter, the darker a little darker), so two faces side by side
  // read as two faces.
  for (let round = 0; round < 3; round++) {
    for (const a of clusters) {
      for (const b of clusters) {
        if (a === b || !a.who.size || !b.who.size || !touch(a.who, b.who) || [...a.who].some((f) => b.who.has(f))) continue;
        const d = Math.sqrt(labDist2(a.lab, 0, b.lab, 0));
        if (d >= MIN_SKIN_GAP) continue;
        const [light, dark] = a.lab[0] >= b.lab[0] ? [a, b] : [b, a];
        pushApart(light, dark, MIN_SKIN_GAP - d);
      }
    }
  }

  // What's in front and what it meets that are exact copies of one color (a twin of the
  // sand's tan on a dog's legs) are nudged just enough that the key's two swatches differ.
  for (const a of clusters) {
    for (const b of clusters) {
      if (a === b || !keptApart(a, b)) continue;
      const d = Math.sqrt(labDist2(a.lab, 0, b.lab, 0));
      if (d >= MIN_APART_GAP) continue;
      const [light, dark] = a.lab[0] >= b.lab[0] ? [a, b] : [b, a];
      pushApart(light, dark, MIN_APART_GAP - d);
    }
  }

  // Numbered dark to light.
  clusters.sort((a, b) => a.lab[0] - b.lab[0]);
  const noFaces = !clusters.some((c) => c.faces) || layers.some((l) => l.people && l.noFaces);
  const numbers = layers.map(({ result }) => new Uint8Array(result.palette.length));
  const key = clusters.map((c, i) => {
    for (const m of c.members) numbers[m.layer][m.index] = i + 1;
    // When no one's face is in the picture (cropped at the shoulders), skin-colored colors on
    // the people (arms, shoulders) keep the photo's own color: livelier, they turn orange.
    const bareSkin = !fixed(c) && noFaces && !c.hair && c.members.some((m) => layers[m.layer].people) && skinLike(c.lab);
    return { n: i + 1, rgb: c.final ?? (bareSkin || (preserveFaceColors && isFace(c)) ? c.rgb : lively({ lab: c.lab, faces: isFace(c), hair: isHair(c) })) };
  });

  // Colors that had to keep their own numbers though they came out nearly the same (two
  // people's clothes, hair and skin, a shirt and the wall behind it) are nudged apart in
  // lightness until they're as far apart as any two key colors: a key with two swatches you
  // can't tell apart is no use. This is done on the key's own colors (made livelier, above).
  // Two faces keep the smaller gap above.
  const keyLabs = key.map((k) => toLab(k.rgb));
  const startL = keyLabs.map((lab) => lab[0]);
  for (let round = 0; round < KEY_GAP_ROUNDS; round++) {
    let moved = false;
    for (let i = 0; i < key.length; i++) {
      for (let j = i + 1; j < key.length; j++) {
        if ((isFace(clusters[i]) && isFace(clusters[j])) || (preserveFaceColors && (isFace(clusters[i]) || isFace(clusters[j])))) continue;
        if (fixed(clusters[i]) && fixed(clusters[j])) continue;
        const [la, lb] = [keyLabs[i], keyLabs[j]];
        const d = Math.sqrt(labDist2(la, 0, lb, 0));
        const t = Math.min(1, Math.max(la[0], lb[0]) / DARK_KEY_L);
        const need = Math.max(distinct, distinct + (DARK_DISTINCT - distinct) * (1 - t));
        if (d >= need - 0.01) continue;
        const [light, dark] = la[0] >= lb[0] ? [i, j] : [j, i];
        const dL = keyLabs[light][0] - keyLabs[dark][0];
        // The lightness difference that makes the distance `need`, the tints kept.
        const tint2 = Math.max(0, d * d - dL * dL);
        const gap = Math.sqrt(Math.max(0, need * need - tint2)) - dL;
        // What stays: a face over anything; then a person (their clothes, hair) over the
        // background, so a white shirt stays white and the wall behind it moves.
        const rank = (c: Cluster) => (isFace(c) ? 2 : whoOf(c).size || isHair(c) ? 1 : 0);
        const [rl, rd] = [rank(clusters[light]), rank(clusters[dark])];
        const [fl, fd] = [fixed(clusters[light]), fixed(clusters[dark])];
        const lightShare = fl !== fd ? (fl ? 0 : 1) : rl === rd ? 0.5 : rl > rd ? 0 : 1;
        for (const [k, dl] of [[light, gap * lightShare], [dark, -gap * (1 - lightShare)]] as const) {
          if (!dl) continue;
          const lab = keyLabs[k];
          // Never far from the photo's own color (a black dress stays black).
          const L = Math.min(97, Math.max(3, startL[k] - MAX_KEY_NUDGE, Math.min(startL[k] + MAX_KEY_NUDGE, lab[0] + dl)));
          if (Math.abs(L - lab[0]) < 0.05) continue;
          lab[0] = L;
          key[k].rgb = labToRgb(lab[0], lab[1], lab[2]);
          rgbToLab(key[k].rgb[0], key[k].rgb[1], key[k].rgb[2], lab, 0);
          moved = true;
        }
      }
    }
    if (!moved) break;
  }

  // The people's colors, to keep them exactly the same with extra colors on.
  let peopleColors: SceneColors | undefined;
  if (twoLayer) {
    peopleColors = new Map();
    clusters.forEach((c, i) => {
      for (const m of c.members) if (layers[m.layer].people) peopleColors!.set(m.index, { group: i, rgb: c.rgb, lab: [...c.lab], final: key[i].rgb });
    });
  }
  // The scene's colors, to make it again exactly the same with faces shown.
  let sceneColors: SceneColors | undefined;
  if (layers.some((l) => l.people) && layers.some((l) => !l.people)) {
    sceneColors = new Map();
    clusters.forEach((c, i) => {
      for (const m of c.members) if (!layers[m.layer].people) sceneColors!.set(m.index, { group: i, rgb: c.rgb, lab: [...c.lab], final: key[i].rgb });
    });
  }

  // Neighboring shapes that ended up with the same number become one shape: in each layer,
  // shapes are re-found from the numbers themselves. A person's skin, hair and clothes (and a
  // pet) stay apart from each other and from the background even with the same number, so
  // every person keeps their outline. Each layer's palette becomes the key
  // (index = number, 0 = blank background).
  const palette: RGB[] = [[255, 255, 255], ...key.map((k) => k.rgb)];
  const keyLab = new Float32Array(key.length * 3);
  key.forEach((k, i) => rgbToLab(k.rgb[0], k.rgb[1], k.rgb[2], keyLab, i * 3));
  const merged = layers.map((layer, li) => {
    const { result } = layer;
    const { width: w, height: h, labels } = result;
    const byNumber = new Uint8Array(w * h);
    const owner = new Uint8Array(w * h);
    const ownerOf = (c: number) => {
      const kind = result.partKind?.[c];
      return kind === FACE || kind === HAIR || kind === CLOTHES || kind === PET ? (result.partGroup?.[c] ?? 0) : 0;
    };
    for (let p = 0; p < byNumber.length; p++) {
      const c = result.regionColor[labels[p]];
      byNumber[p] = c === result.background ? 0 : numbers[li][c];
      owner[p] = ownerOf(c);
    }
    // On a mural without extra colors, people are never broken into patches (a white wedding
    // dress in patches of the rocks' colors isn't a dress): only the scene is.
    if (maxArea && !((gentle || wholePeople) && layer.people)) {
      // Faces, skin and hair are never broken up: a face in patches of random colors isn't a face.
      const keep = new Uint8Array(w * h);
      for (let p = 0; p < keep.length; p++) {
        const kind = result.partKind?.[result.regionColor[labels[p]]];
        keep[p] = kind === FACE || kind === HAIR || (gentle && (kind === CLOTHES || kind === PET)) ? 1 : 0;
      }
      // The scene's patches take only scene colors (with people on a layer of their own), so
      // what's done to the people never changes them.
      const lab = twoLayer && !layer.people ? Float32Array.from(keyLab, (v, k) => (hasScene(clusters[Math.floor(k / 3)]) ? v : 1e4)) : keyLab;
      // Someone's own photo (natural): a big shape breaks only into nearby shades of its own
      // color (a grey sidewalk into greys, never the leaves' olive).
      breakUpBig(byNumber, owner, w, h, maxArea / (layer.scale * layer.scale), lab, keep, gentle ? BREAKUP_GENTLE_MAX : natural ? BREAKUP_PLAIN_MAX : BREAKUP_MAX, gentle || natural, natural);
    }
    const comps = labelComponents(byNumber, w, h, owner);
    const newLabels = Uint16Array.from(comps.labels);
    const regionKind = new Uint8Array(comps.count);
    for (let p = 0; p < newLabels.length; p++) regionKind[newLabels[p]] = result.partKind?.[result.regionColor[labels[p]]] ?? 0;
    const pts = labelPoints(newLabels, comps.count, w, h, boundaryDistance(newLabels, w, h, result.teeth?.length || result.eyeParts?.length ? teethWalls([...(result.teeth ?? []), ...(result.eyeParts ?? []).map((e) => e.line)], w, h) : undefined));
    const next: PipelineResult = {
      ...result,
      palette,
      labels: newLabels,
      regionCount: comps.count,
      regionColor: comps.color,
      regionArea: comps.area,
      labelX: pts.x,
      labelY: pts.y,
      labelRadius: pts.radius,
      regionKind,
      background: result.background === undefined ? undefined : 0,
    };
    return { ...layer, result: next };
  });
  const identity = merged.map(() => Uint8Array.from(palette, (_, i) => i));

  let shapes = 0;
  for (const { result } of merged) {
    for (let i = 0; i < result.regionCount; i++) if (result.regionColor[i] !== 0) shapes++;
  }
  return { width, height, layers: merged, numbers: identity, key, shapes, fontFrac, sceneColors, peopleColors };
}

/**
 * Hairline gaps where one layer ends and the one under it doesn't quite start (white specks
 * along a person's edge) take the color around them. A pixel is a gap when three of its four
 * neighbors are painted, or there's color on both sides of it (within two pixels), so the edge
 * of a big blank area is left alone. In place.
 */
function fillGaps(data: Uint8ClampedArray, painted: Uint8Array, W: number, H: number) {
  for (let pass = 0; pass < 3; pass++) {
    const fill: [number, number][] = [];
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const p = y * W + x;
        if (painted[p]) continue;
        const n = painted[p - 1] + painted[p + 1] + painted[p - W] + painted[p + W];
        // Color on both opposite sides (up to two pixels away) is a gap, not the edge of a blank area.
        const across =
          (painted[p - W] && (painted[p + W] || (y < H - 2 && painted[p + 2 * W]))) ||
          (painted[p - 1] && (painted[p + 1] || (x < W - 2 && painted[p + 2])));
        if (n >= 3 || across) fill.push([p, painted[p - W] ? p - W : painted[p - 1] ? p - 1 : painted[p + 1] ? p + 1 : p + W]);
      }
    }
    if (!fill.length) return;
    for (const [p, q] of fill) {
      data[p * 4] = data[q * 4];
      data[p * 4 + 1] = data[q * 4 + 1];
      data[p * 4 + 2] = data[q * 4 + 2];
      painted[p] = 1;
    }
  }
}

/** A shape broken up by breakUpBig takes patches of the nearest other key colors at least this far (ΔE)... */
const BREAKUP_MIN = 6;
/** ...and at most this far, so it still reads as the same thing (a robe's creams and golds). */
const BREAKUP_MAX = 45;
/** ...or this, for someone's own photo: the sky in its own shades of blue, nothing else. */
const BREAKUP_GENTLE_MAX = 13;
/** ...or this, for a mural without extra colors. */
const BREAKUP_PLAIN_MAX = 22;
/** Pieces a still-too-big shape is cut into are about this many patches across... */
const CUT_CELL = 1.6;
/** ...and none smaller than this share of the biggest a piece may be. */
const CUT_SLIVER = 0.15;
/** Owner values for the pieces of a cut scene shape (people's parts use lower values). */
const CUT_OWNERS = [0, 251, 252, 253];
/** Below this chroma a color counts as grey. */
const GREY_CHROMA = 8;

/** Whether key colors `i` and `j` are shades of the same color (hue within 30°, or both grey). */
function sameHue(keyLab: Float32Array, i: number, j: number) {
  const ci = Math.hypot(keyLab[i * 3 + 1], keyLab[i * 3 + 2]);
  const cj = Math.hypot(keyLab[j * 3 + 1], keyLab[j * 3 + 2]);
  let dh = Math.abs(Math.atan2(keyLab[i * 3 + 2], keyLab[i * 3 + 1]) - Math.atan2(keyLab[j * 3 + 2], keyLab[j * 3 + 1]));
  if (dh > Math.PI) dh = 2 * Math.PI - dh;
  // Greys: only other greys of the same tint (a blue-grey sky never takes a warm taupe).
  if (ci < GREY_CHROMA || cj < GREY_CHROMA) return ci < GREY_CHROMA && cj < GREY_CHROMA && (Math.max(ci, cj) < 4 || dh <= Math.PI / 3);
  return dh <= Math.PI / 6;
}

/** Smooth random values (-1..1) over a w × h grid, varying over about `cell` cells. */
function blobs(w: number, h: number, cell: number, seed: number): Float32Array {
  let state = seed >>> 0;
  const rnd = () => ((state = (state * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1;
  const gw = Math.ceil(w / cell) + 2;
  const grid = Float32Array.from({ length: gw * (Math.ceil(h / cell) + 2) }, rnd);
  const out = new Float32Array(w * h);
  const s = (t: number) => t * t * (3 - 2 * t);
  for (let y = 0; y < h; y++) {
    const gy = y / cell, y0 = Math.floor(gy), ty = s(gy - y0);
    for (let x = 0; x < w; x++) {
      const gx = x / cell, x0 = Math.floor(gx), tx = s(gx - x0);
      const a = grid[y0 * gw + x0], b = grid[y0 * gw + x0 + 1], c = grid[(y0 + 1) * gw + x0], d = grid[(y0 + 1) * gw + x0 + 1];
      out[y * w + x] = (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
    }
  }
  return out;
}

/**
 * Murals: any shape (one number, one owner) bigger than `maxArea` (layer px²) is broken into
 * blob-shaped patches of the nearest other key colors, so no one piece fills much of a sheet
 * (faces, skin and hair, marked in `keep`, are left whole).
 * Works on the final numbers, so the color count can't merge the patches back. In place.
 */
function breakUpBig(
  byNumber: Uint8Array,
  owner: Uint8Array,
  w: number,
  h: number,
  maxArea: number,
  keyLab: Float32Array,
  keep: Uint8Array,
  maxDelta = BREAKUP_MAX,
  /** Only shades of the same color (a grey sidewalk never takes the leaves' olive). */
  sameHueOnly = maxDelta === BREAKUP_GENTLE_MAX,
  /** What's still too big after the patches is cut into pieces of the same color. */
  cut = false,
) {
  const colors = keyLab.length / 3;
  const near = new Map<number, number[]>();
  const nearFor = (n: number) => {
    let found = near.get(n);
    if (found) return found;
    const list: [number, number][] = [];
    for (let o = 1; o <= colors; o++) {
      if (o === n) continue;
      const d = Math.sqrt(labDist2(keyLab, (n - 1) * 3, keyLab, (o - 1) * 3));
      if (d < BREAKUP_MIN || d > maxDelta) continue;
      // Gentle (someone's own photo): only shades of the same color, so a grey sky never takes
      // the sand's beige. A nearly grey color takes only other greys.
      if (sameHueOnly && !sameHue(keyLab, n - 1, o - 1)) continue;
      list.push([o, d]);
    }
    list.sort((a, b) => a[1] - b[1]);
    found = list.slice(0, 3).map(([o]) => o);
    near.set(n, found);
    return found;
  };
  const cell = Math.max(3, Math.sqrt(maxArea) * 0.45);
  for (let round = 0; round < (cut ? 5 : 4); round++) {
    const comps = labelComponents(byNumber, w, h, owner);
    const big = new Uint8Array(comps.count);
    let any = false;
    for (let i = 0; i < comps.count; i++) {
      if (comps.area[i] <= maxArea || comps.color[i] === 0) continue;
      big[i] = 1;
      any = true;
    }
    if (!any) return;
    // After one round of patches, what's still too big (a plain grey sidewalk with no shades of
    // its own in the key) is cut into pieces of the same color, with a line between them, so
    // it's never one huge shape and never takes a color it doesn't have.
    if (cut && round > 0) {
      const a = blobs(w, h, cell * CUT_CELL, 31 + round * 53);
      const b = blobs(w, h, cell * CUT_CELL, 47 + round * 71);
      for (let p = 0; p < w * h; p++) {
        if (!big[comps.labels[p]] || keep[p] || owner[p] !== 0) continue;
        owner[p] = CUT_OWNERS[(a[p] > 0 ? 1 : 0) + (b[p] > 0 ? 2 : 0)];
      }
      mergeSlivers(byNumber, owner, w, h, maxArea * CUT_SLIVER);
      return;
    }
    const a = blobs(w, h, cell, 11 + round * 97);
    const b = blobs(w, h, cell * 0.7, 23 + round * 89);
    for (let p = 0; p < w * h; p++) {
      if (!big[comps.labels[p]] || keep[p]) continue;
      const alts = nearFor(byNumber[p]);
      if (!alts.length) continue;
      if (a[p] > 0.2) byNumber[p] = alts[0];
      else if (b[p] > 0.3 && alts[1]) byNumber[p] = alts[1];
      else if (a[p] < -0.45 && alts[2]) byNumber[p] = alts[2];
    }
  }
}

/**
 * Pieces of a cut shape smaller than `min` take the owner of the piece of the same number
 * around them that touches them most, so a cut never leaves a sliver too small for a number.
 */
function mergeSlivers(byNumber: Uint8Array, owner: Uint8Array, w: number, h: number, min: number) {
  for (let round = 0; round < 3; round++) {
    const comps = labelComponents(byNumber, w, h, owner);
    let changed = false;
    const touch = new Map<number, Map<number, number>>();
    for (let p = 0; p < w * h; p++) {
      const l = comps.labels[p];
      if (comps.area[l] >= min || !CUT_OWNERS.includes(owner[p])) continue;
      const x = p % w;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) {
        if (q < 0 || q >= w * h || byNumber[q] !== byNumber[p] || comps.labels[q] === l || !CUT_OWNERS.includes(owner[q])) continue;
        let m = touch.get(l);
        if (!m) touch.set(l, (m = new Map()));
        m.set(owner[q], (m.get(owner[q]) ?? 0) + 1);
      }
    }
    if (!touch.size) return;
    const to = new Map<number, number>();
    for (const [l, m] of touch) to.set(l, [...m].sort((x, y) => y[1] - x[1])[0][0]);
    for (let p = 0; p < w * h; p++) {
      const o = to.get(comps.labels[p]);
      if (o !== undefined) { owner[p] = o; changed = true; }
    }
    if (!changed) return;
  }
}

const EDGE: RGB = [70, 70, 70];
/** A shape's text (a math problem) spans at most this share of its widest circle. */
const LABEL_FILL = 0.9;
/** A math problem prints no smaller than this share of the smallest number size. */
const LABEL_MIN_FONT = 0.8;

/** A part of the page (in page units): one sheet of a mural. */
export interface PageRegion {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Draws the page at `pxScale` times its layout size (1 for the screen, more for printing).
 * Lines stay thin but visible at any resolution; numbers keep their printed size. With
 * `region`, only that part is drawn (one sheet of a mural), and every piece of a shape the
 * region's edge cuts through gets a number of its own.
 */
export function drawPage(canvas: HTMLCanvasElement, page: Page, view: "outline" | "colored", pxScale = 1, region?: PageRegion) {
  const fullW = Math.round(page.width * pxScale);
  const ox = region ? region.x * pxScale : 0;
  const oy = region ? region.y * pxScale : 0;
  const W = region ? Math.round(region.w * pxScale) : fullW;
  const H = region ? Math.round(region.h * pxScale) : Math.round(page.height * pxScale);
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const img = ctx.createImageData(W, H);
  img.data.fill(255);
  /** Pixels some layer painted (the rest is the blank paper). */
  const painted = new Uint8Array(W * H);

  // Numbers follow the whole page's width (a share of it), so a mural's sheets match each other.
  const MIN_FONT = minFont(fullW, page.fontFrac);
  const MAX_FONT = MIN_FONT * MAX_FONT_RATIO;
  /** Line thickness in pixels: about 0.2 mm when printed (one sheet's width, for a mural). */
  const t = Math.max(1, Math.round(W / 1800));
  const placed = page.layers.map((l) => ({ ...l, x: l.x * pxScale - ox, y: l.y * pxScale - oy, scale: l.scale * pxScale }));
  placed.forEach((layer, li) => {
    const { result, scale } = layer;
    const { width: w, height: h, labels, regionColor } = result;
    const color = (index: number) => page.key[page.numbers[li][index] - 1]?.rgb ?? result.palette[index];
    const blank = (l: number) => regionColor[l] === result.background;

    // Fill each shape (at page resolution); outlines are drawn afterwards as smooth lines.
    const x0 = Math.max(0, Math.floor(layer.x));
    const y0 = Math.max(0, Math.floor(layer.y));
    const x1 = Math.min(W, Math.ceil(layer.x + w * scale));
    const y1 = Math.min(H, Math.ceil(layer.y + h * scale));
    const at = (X: number, Y: number) => {
      const lx = Math.min(w - 1, Math.max(0, Math.floor((X + 0.5 - layer.x) / scale)));
      const ly = Math.min(h - 1, Math.max(0, Math.floor((Y + 0.5 - layer.y) / scale)));
      return ly * w + lx;
    };
    for (let Y = y0; Y < y1; Y++) {
      for (let X = x0; X < x1; X++) {
        const l = labels[at(X, Y)];
        if (blank(l)) continue; // leave whatever is underneath
        const rgb: RGB = view === "colored" ? color(regionColor[l]) : [255, 255, 255];
        painted[Y * W + X] = 1;
        const q = (Y * W + X) * 4;
        img.data[q] = rgb[0];
        img.data[q + 1] = rgb[1];
        img.data[q + 2] = rgb[2];
      }
    }
  });
  if (view === "colored") fillGaps(img.data, painted, W, H);
  if (view === "colored" && page.patternOverlay) {
    const pattern = page.patternOverlay;
    const scale = pattern.scale * pxScale;
    for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) {
      if (!painted[Y * W + X]) continue;
      const lx = Math.floor((X + 0.5 + ox - pattern.x * pxScale) / scale);
      const ly = Math.floor((Y + 0.5 + oy - pattern.y * pxScale) / scale);
      if (lx < 0 || ly < 0 || lx >= pattern.width || ly >= pattern.height) continue;
      const parity = pattern.diamondColor[ly * pattern.width + lx];
      const number = parity < 2 ? pattern.colorNumbers[parity] : 0;
      const rgb = number ? page.key[number - 1]?.rgb : undefined;
      if (!rgb) continue;
      const q = (Y * W + X) * 4;
      img.data[q] = rgb[0]; img.data[q + 1] = rgb[1]; img.data[q + 2] = rgb[2];
    }
  }
  ctx.putImageData(img, 0, 0);

  if (page.patternOverlay) {
    const pattern = page.patternOverlay;
    const scale = pattern.scale * pxScale;
    const xOffset = pattern.x * pxScale - ox;
    const yOffset = pattern.y * pxScale - oy;
    const sx0 = region ? Math.max(0, Math.floor((region.x - pattern.x) / pattern.scale) - 1) : 0;
    const sy0 = region ? Math.max(0, Math.floor((region.y - pattern.y) / pattern.scale) - 1) : 0;
    const sx1 = region ? Math.min(pattern.width, Math.ceil((region.x + region.w - pattern.x) / pattern.scale) + 1) : pattern.width;
    const sy1 = region ? Math.min(pattern.height, Math.ceil((region.y + region.h - pattern.y) / pattern.scale) + 1) : pattern.height;
    ctx.beginPath();
    for (let y = sy0; y < sy1; y++) {
      for (let x = sx0; x < sx1; x++) {
        const p = y * pattern.width + x;
        const edge = p * 2;
        if (x + 1 < pattern.width && pattern.edges[edge] > 0.5) {
          const X = xOffset + (x + 1) * scale;
          const Y = yOffset + (y + 0.5) * scale;
          ctx.moveTo(X, Y - scale / 2);
          ctx.lineTo(X, Y + scale / 2);
        }
        if (y + 1 < pattern.height && pattern.edges[edge + 1] > 0.5) {
          const X = xOffset + (x + 0.5) * scale;
          const Y = yOffset + (y + 1) * scale;
          ctx.moveTo(X - scale / 2, Y);
          ctx.lineTo(X + scale / 2, Y);
        }
      }
    }
    ctx.strokeStyle = `rgb(${EDGE.join(",")})`;
    ctx.lineWidth = Math.max(1, W / 1800);
    ctx.stroke();
  }

  // Outlines: smooth lines along every border between shapes (and around a cut-out).
  ctx.strokeStyle = `rgb(${EDGE.join(",")})`;
  ctx.lineWidth = Math.max(1, W / 1500);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const isPatternPaperAt = (X: number, Y: number) => {
    const pattern = page.patternOverlay;
    if (!pattern) return false;
    const scale = pattern.scale * pxScale;
    const x = Math.floor((X + ox - pattern.x * pxScale) / scale);
    const y = Math.floor((Y + oy - pattern.y * pxScale) / scale);
    return x >= 0 && y >= 0 && x < pattern.width && y < pattern.height && pattern.diamondColor[y * pattern.width + x] < 2;
  };
  placed.forEach((layer) => {
    ctx.beginPath();
    for (const line of layerOutlines(layer.result, layer.outlineBlank)) {
      let penDown = false;
      for (let i = 2; i < line.length; i += 2) {
        const x0 = layer.x + line[i - 2] * layer.scale;
        const y0 = layer.y + line[i - 1] * layer.scale;
        const x1 = layer.x + line[i] * layer.scale;
        const y1 = layer.y + line[i + 1] * layer.scale;
        let paperSamples = 0;
        for (let sample = 1; sample <= 5; sample++) {
          const t = sample / 6;
          if (isPatternPaperAt(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)) paperSamples++;
        }
        if (paperSamples >= 3) { penDown = false; continue; }
        if (!penDown) ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        penDown = true;
      }
    }
    ctx.stroke();
  });

  // Frame a full scene; a cut-out stands on its own.
  const bottom = page.layers[0]?.result;
  if (!region && bottom && bottom.background === undefined) {
    ctx.strokeStyle = "#464646";
    ctx.lineWidth = t;
    ctx.strokeRect(t / 2, t / 2, W - t, H - t);
  }

  placed.forEach((layer, li) => {
    const { result, scale } = layer;
    // Pet eyes and nose: plain black spots, printed already filled in, to color around.
    ctx.fillStyle = "#111";
    for (const n of result.noses ?? []) {
      ctx.beginPath();
      ctx.ellipse(layer.x + n.x * scale, layer.y + n.y * scale, Math.max(2 * t, n.rx * scale), Math.max(1.6 * t, n.ry * scale), 0, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const e of result.eyes ?? []) {
      ctx.beginPath();
      ctx.arc(layer.x + e.x * scale, layer.y + e.y * scale, Math.max(2 * t, e.r * scale), 0, Math.PI * 2);
      ctx.fill();
    }
    // A smile's teeth: printed in their own color from the photo (nothing to color), with a
    // faint outline on the numbers page only, so they blend in like the photo's.
    (result.teeth ?? []).forEach((line, k) => {
      ctx.beginPath();
      ctx.moveTo(layer.x + line[0] * scale, layer.y + line[1] * scale);
      for (let i = 2; i < line.length; i += 2) ctx.lineTo(layer.x + line[i] * scale, layer.y + line[i + 1] * scale);
      ctx.closePath();
      const rgb = result.teethColors?.[k] ?? [235, 230, 222];
      ctx.fillStyle = `rgb(${rgb.join(",")})`;
      ctx.fill();
      if (view !== "colored") {
        ctx.strokeStyle = "rgba(0,0,0,0.35)";
        ctx.lineWidth = Math.max(1, W / 2000);
        ctx.stroke();
      }
    });
    // Eyes: the white, the iris and a squinting eye's lids, printed in their own colors from the
    // photo (too small to color), with the lid line around an eye's white.
    for (const part of result.eyeParts ?? []) {
      const line = part.line;
      ctx.beginPath();
      ctx.moveTo(layer.x + line[0] * scale, layer.y + line[1] * scale);
      for (let i = 2; i < line.length; i += 2) ctx.lineTo(layer.x + line[i] * scale, layer.y + line[i + 1] * scale);
      ctx.closePath();
      ctx.fillStyle = `rgb(${part.color.join(",")})`;
      ctx.fill();
      if (part.edge) {
        ctx.strokeStyle = `rgb(${part.edge.join(",")})`;
        ctx.lineWidth = Math.max(1, W / 1500);
        ctx.stroke();
      }
    }
    if (view === "colored") return;
    ctx.fillStyle = "#555";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (region || (page.numberEveryShape && page.patternOverlay)) {
      const pattern = page.patternOverlay;
      drawRegionNumbers(ctx, layer, page.numbers[li], W, H, MIN_FONT, MAX_FONT, {
        everyShape: !!page.numberEveryShape,
        answers: page.answers,
        pattern: pattern ? {
          ...pattern,
          x: pattern.x * pxScale - ox,
          y: pattern.y * pxScale - oy,
          scale: pattern.scale * pxScale,
        } : undefined,
      });
      return;
    }
    for (let i = 0; i < result.regionCount; i++) {
      if (result.regionColor[i] === result.background) continue;
      const size = Math.min(MAX_FONT, result.labelRadius[i] * scale * 1.1);
      // Thin hair, a pet's nose, a thin arm and a baby's outfit against a dress may carry a
      // slightly smaller number (see HAIR_NUMBER).
      const kind = result.regionKind?.[i];
      const patch = kind === CLOTHES && (result.partGroup?.[result.regionColor[i]] ?? 0) >= PATCH_GROUP;
      if (!page.numberEveryShape && size < (kind === HAIR ? MIN_FONT * HAIR_BAND : kind === PET || kind === FACE || patch ? MIN_FONT * HAIR_NUMBER : MIN_FONT)) continue;
      const n = page.numbers[li][result.regionColor[i]];
      let text = String(page.answers?.[n - 1] ?? n);
      let px = size;
      const label = page.labels?.[li]?.[i];
      if (label) {
        // A problem is wider than a number: smaller to fit across the shape (never below the
        // smallest size problems print at), then without its spaces; a shape too small for
        // either keeps its number.
        ctx.font = `${Math.round(size)}px Arial, sans-serif`;
        for (const t of [label, label.replace(/ /g, "")]) {
          const fit = Math.min(size, (size * 2 * result.labelRadius[i] * scale * LABEL_FILL) / ctx.measureText(t).width);
          if (fit >= MIN_FONT * LABEL_MIN_FONT) {
            text = t;
            px = fit;
            break;
          }
        }
      }
      if (page.numberEveryShape) px = fitShapeNumber(ctx, text, result.labelRadius[i] * scale, px);
      ctx.font = `${page.numberEveryShape ? px : Math.round(px)}px Arial, sans-serif`;
      ctx.fillText(text, layer.x + result.labelX[i] * scale, layer.y + result.labelY[i] * scale);
    }
  });
  if (page.faceInk) {
    ctx.save();
    ctx.translate(-ox, -oy);
    ctx.strokeStyle = view === "outline" ? "#444" : "#624238";
    ctx.lineWidth = Math.max(0.8, fullW / 1400);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const line of page.faceInk) {
      if (line.length < 2) continue;
      ctx.beginPath();
      ctx.moveTo(line[0][0] * pxScale, line[0][1] * pxScale);
      for (let i = 1; i < line.length - 1; i++) {
        ctx.quadraticCurveTo(line[i][0] * pxScale, line[i][1] * pxScale,
          (line[i][0] + line[i + 1][0]) * pxScale / 2, (line[i][1] + line[i + 1][1]) * pxScale / 2);
      }
      const end = line[line.length - 1];
      ctx.lineTo(end[0] * pxScale, end[1] * pxScale);
      ctx.stroke();
    }
    ctx.restore();
  }
}

/** Largest number that fits inside the circle centered at the shape's label point. */
function fitShapeNumber(ctx: CanvasRenderingContext2D, text: string, radius: number, maxSize: number): number {
  ctx.font = "1px Arial, sans-serif";
  const width = ctx.measureText(text).width;
  return Math.min(maxSize, (1.76 * radius) / Math.hypot(width, 1));
}

/**
 * Numbers for the part of a layer showing on a W × H canvas (one sheet of a mural): the shapes
 * are cut at the canvas's edges. Place each number where its piece is widest. A mural's
 * diamond pattern replaces the underlying shapes, so its cells get their own numbers too.
 */
function drawRegionNumbers(
  ctx: CanvasRenderingContext2D,
  layer: Layer,
  numbers: Uint8Array,
  W: number,
  H: number,
  minFontPx: number,
  maxFontPx: number,
  options: {
    everyShape: boolean;
    answers?: number[];
    /** Pattern coordinates in canvas pixels. */
    pattern?: NonNullable<Page["patternOverlay"]>;
  },
) {
  const { result, x, y, scale } = layer;
  const { width: w, height: h, labels, regionColor, regionKind } = result;
  // The layer's pixels under the canvas.
  const x0 = Math.max(0, Math.floor(-x / scale));
  const y0 = Math.max(0, Math.floor(-y / scale));
  const x1 = Math.min(w, Math.ceil((W - x) / scale));
  const y1 = Math.min(h, Math.ceil((H - y) / scale));
  const cw = x1 - x0;
  const ch = y1 - y0;
  if (cw <= 0 || ch <= 0) return;
  // Pieces: connected pixels of one shape inside the cut.
  const piece = new Int32Array(cw * ch).fill(-1);
  const pieceShape: number[] = [];
  const stack: number[] = [];
  const { pattern } = options;
  const shapes = new Int32Array(cw * ch);
  for (let p = 0; p < shapes.length; p++) {
    const lx = x0 + (p % cw);
    const ly = y0 + Math.floor(p / cw);
    shapes[p] = labels[ly * w + lx];
    if (pattern) {
      const px = Math.floor((x + (lx + 0.5) * scale - pattern.x) / pattern.scale);
      const py = Math.floor((y + (ly + 0.5) * scale - pattern.y) / pattern.scale);
      if (px >= 0 && py >= 0 && px < pattern.width && py < pattern.height) {
        const index = py * pattern.width + px;
        const parity = pattern.diamondColor[index];
        const cell = pattern.diamondCell[index];
        // Keep diagonally touching diamonds separate even when they share a color.
        if (parity < 2 && cell >= 0) shapes[p] = -1 - (cell * 2 + parity);
      }
    }
  }
  for (let start = 0; start < cw * ch; start++) {
    if (piece[start] !== -1) continue;
    const shape = shapes[start];
    const id = pieceShape.length;
    pieceShape.push(shape);
    piece[start] = id;
    stack.push(start);
    while (stack.length) {
      const p = stack.pop()!;
      const px = p % cw;
      for (const q of [px > 0 ? p - 1 : -1, px < cw - 1 ? p + 1 : -1, p - cw, p + cw]) {
        if (q < 0 || q >= cw * ch || piece[q] !== -1) continue;
        if (shapes[q] !== shape) continue;
        piece[q] = id;
        stack.push(q);
      }
    }
  }
  const pts = labelPoints(piece, pieceShape.length, cw, ch, boundaryDistance(piece, cw, ch));
  for (let i = 0; i < pieceShape.length; i++) {
    const shape = pieceShape[i];
    if (shape >= 0 && regionColor[shape] === result.background) continue;
    const n = shape < 0 ? pattern!.colorNumbers[(-1 - shape) % 2] : numbers[regionColor[shape]];
    if (!n) continue;
    const size = Math.min(maxFontPx, pts.radius[i] * scale * 1.1);
    if (!options.everyShape && size < (regionKind?.[shape] === HAIR ? minFontPx * HAIR_BAND : regionKind?.[shape] === PET || regionKind?.[shape] === FACE ? minFontPx * HAIR_NUMBER : minFontPx)) continue;
    const text = String(options.answers?.[n - 1] ?? n);
    // A sheet can cut through a working pixel. Its center may lie outside the
    // sheet, so center the label in the visible part of that pixel instead.
    const cellX = x + (x0 + pts.x[i]) * scale;
    const cellY = y + (y0 + pts.y[i]) * scale;
    const visibleCenter = (center: number, limit: number) => {
      const lo = Math.max(0, center - scale / 2);
      const hi = Math.min(limit, center + scale / 2);
      return (lo + hi) / 2;
    };
    const tx = visibleCenter(cellX, W);
    const ty = visibleCenter(cellY, H);
    const radius = Math.min(pts.radius[i] * scale, tx, W - tx, ty, H - ty);
    const font = options.everyShape ? fitShapeNumber(ctx, text, radius, size) : size;
    ctx.font = `${font}px Arial, sans-serif`;
    ctx.fillText(text, tx, ty);
  }
}

/** Traced outlines per layer result (they don't depend on the drawing size, so reuse them). */
const outlineCache = new WeakMap<PipelineResult, Map<boolean, Outline[]>>();

function layerOutlines(result: PipelineResult, outlineBlank: boolean): Outline[] {
  let byMode = outlineCache.get(result);
  if (!byMode) outlineCache.set(result, (byMode = new Map()));
  let lines = byMode.get(outlineBlank);
  if (!lines) {
    const { regionColor, background } = result;
    const blank = (l: number) => regionColor[l] === background;
    // A scene under a cut-out doesn't outline its hole: the people layer on top does.
    lines = traceOutlines(result.labels, result.width, result.height, (a, b) => outlineBlank || (!blank(a) && !blank(b)));
    byMode.set(outlineBlank, lines);
  }
  return lines;
}
