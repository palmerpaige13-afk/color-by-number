// Finds faces, people and animals with MediaPipe, entirely in the browser. Face candidates are
// confirmed with the face landmarker, and each face's exact shape (at any angle, without hair)
// comes from a face/hair/skin segmenter.
// Models (~9 MB, plus ~16 MB for the segmenter when a photo has faces) are fetched on first
// use and cached by the browser.

import {
  FaceDetector,
  FaceLandmarker,
  FilesetResolver,
  ImageSegmenter,
  ObjectDetector,
} from "@mediapipe/tasks-vision";
import type { SubjectBox } from "@/lib/pipeline/importance";
import { findPetFace } from "@/lib/pipeline/eyes";
import type { Box, Point, RegionMask } from "@/lib/pipeline/types";
import { rgbToLab } from "@/lib/pipeline/color";
import { drawClipped } from "@/lib/draw";

const WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.0.1/wasm";
/** The older library version the person-tap segmenter works in. */
const PERSON_TAP_WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
const PERSON_TAP_MODEL = "https://storage.googleapis.com/mediapipe-models/interactive_segmenter/magic_touch/float32/1/magic_touch.tflite";
const MODELS = "https://storage.googleapis.com/mediapipe-models";
const OBJECT_MODEL = `${MODELS}/object_detector/efficientdet_lite0/int8/latest/efficientdet_lite0.tflite`;
const FACE_MODEL = `${MODELS}/face_detector/blaze_face_short_range/float16/latest/blaze_face_short_range.tflite`;
const LANDMARK_MODEL = `${MODELS}/face_landmarker/face_landmarker/float16/latest/face_landmarker.task`;
const SEGMENT_MODEL = `${MODELS}/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite`;
/** General segmenter (PASCAL VOC classes) used to trace animals; ~3 MB, loaded only for pets. */
const ANIMAL_MODEL = `${MODELS}/image_segmenter/deeplab_v3/float32/latest/deeplab_v3.tflite`;
/** DeepLab category indices for animals: bird, cat, cow, dog, horse, sheep. */
const ANIMAL_CLASSES = new Set([3, 8, 10, 12, 13, 17]);
/** DeepLab's person class. */
const DEEPLAB_PERSON = 15;
const ANIMAL_SIZE = 257;
/**
 * How much bigger than the detector's box the animal is traced in: the box often covers only
 * part of a pet (the head and chest of a dog lying across someone's lap), and the rest of it
 * joins on as long as it's connected.
 */
const ANIMAL_PAD = 2;
/** Skin found by the segmenter with this many times its own area of hair just above it is a neck under the back of a head, not a face. */
const BACK_OF_HEAD_HAIR = 1;
/** ...unless it's within this many face sizes of a found face (a kiss, a hug). */
const BESIDE_FACE = 2.5;
/** An animal traced by color (see colorAnimal): pixels this close (ΔE, lightness counting half) to its middle's color... */
const COLOR_ANIMAL_DE = 16;
/** ...kept only if they fill between these shares of its box. */
const COLOR_ANIMAL_MIN = 0.2;
const COLOR_ANIMAL_MAX = 0.85;
/** ...and covering no more than this share of the box's edge. */
const COLOR_ANIMAL_EDGE = 0.4;
/** An animal's light fur: lighter than this (Lab L)... */
const FUR_LIGHT_L = 55;
/** ...and about this gray (Lab chroma). */
const FUR_GRAY = 12;
/** White fur in shade (a leg under the dog) is at least this light (Lab L); a black top is darker. */
const FUR_SHADED_L = 35;
/** A patch of such fur is at least this share of the animal's box (not a few stray pixels). */
const FUR_MIN_PIECE = 0.01;
/** ...added only to an animal the segmenter found filling at least this share of its box. */
const FUR_ANIMAL_SHARE = 0.25;
/** ...and only a piece mostly below the animal (this share of it has the animal above). */
const FUR_UNDER_SHARE = 0.5;
/** Margin around an animal's full reach (see animalReach) when tracing it. */
const REACH_PAD = 1.1;
/** Area searched around a person's box for the rest of them (see personReach), as a multiple of its long side. */
const PERSON_REACH_PAD = 1.6;
/** A person running along this share of an edge of the square they're cut out from goes on past it... */
const SQUARE_EDGE_SHARE = 0.1;
/** ...so a square this share of a side over that way is looked at too. */
const SQUARE_SHIFT = 0.6;
/** A square past the bottom with less than this share person in it found no one there. */
const SQUARE_EMPTY = 0.02;
/** A box starting within this share of the photo's height from its top has its head cut off. */
const TOP_CUT = 0.03;
/** The landmarker's points around the outside of the lips, in order. (Its inner lip points close
 * up on a smile with teeth together, so the teeth are looked for within the whole mouth.) */
const OUTER_LIPS = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185];
/** The landmarker's points around each eye (between the lids), in order. */
const RIGHT_EYE = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246];
const LEFT_EYE = [362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398];
/** A face whose box is less than this share face skin (to the segmenter) isn't a person's face. */
const MIN_FACE_SKIN = 0.1;
/** The squares searched for more faces in a group are this many faces wide (see detectSubjects). */
const FACE_SCAN_SIZE = 4;
/** Width of the close-up of a pet's head searched for eyes and nose. */
const PET_FACE_SIZE = 320;
/** Category indices in the multiclass segmenter's output. */
const HAIR = 1;
const BODY_SKIN = 2;
const FACE_SKIN = 3;
const CLOTHES = 4;
const OTHERS = 5;
/** How sure the segmenter must be that something is held (a bouquet), not clothes (jeans it isn't sure of). */
const HELD_SURE = 0.75;
/** ...and that it isn't clothes at all. */
const HELD_NOT_CLOTHES = 0.1;
/** Segmenter input size, and how much around the face it looks at (x face size). */
const SEGMENT_SIZE = 256;
/** Feet are looked at again in a square this share of the person's height... */
const FEET_SQUARE = 0.35;
/** ...(at least this share of their width)... */
const FEET_WIDTH = 1.5;
/** ...reaching this share of it below their box (shoes the detector cut off)... */
const FEET_BELOW = 0.25;
/** ...and only for the bottom of them (this share of their box's height). */
const FEET_ZONE = 0.2;
const SEGMENT_PAD = 3;
/** A face's own hair starts within this much of its size around the face. */
const HAIR_SEED_PAD = 0.35;
/** Face skin beside a known face at least this share of its box's area is another face (a kiss). */
const SIDE_FACE_SHARE = 0.25;
/** Faces whose centers are within this many face sizes of each other are close (their hair may touch). */
const HEADS_CLOSE = 2;
/** How sure the person-tap segmenter must be that a pixel is that person. */
const HEAD_SURE = 0.5;
/** Growing hair: each ΔE this big between a pixel and the head's hair color costs one more step. */
const HAIR_COLOR_STEP = 2;
/** Owner of clothes no face reaches (held things, someone with no face found). */
const LEFT_OVER = 250;
/** Someone whose face isn't in the picture: their clothes start below a stand-in face this share of their box's width. */
const HEADLESS_FACE_WIDTH = 0.4;
/** Growing clothes between people: extra steps per ΔE of color change crossed. */
const CLOTHES_EDGE_COST = 2;
/** Each face claims the clothes below it down to this many face heights below its top. */
const CLOTHES_STRIP_DEPTH = 5.5;
/** …and per ΔE a pixel is from the person's own clothes color. */
const CLOTHES_OWN_COST = 1.5;
/** …and per face width beyond this, sideways from their face. */
const CLOTHES_REACH = 0.9;
const CLOTHES_SIDE_COST = 3;
const HAIR_SIDEWAYS = 2.5;

/** Detector score at which a face is kept even if the landmarker can't trace it (profiles). */
const SURE_FACE = 0.75;
/** A person the detector missed, estimated from their face: this many face widths wide and face heights tall. */
const MISSED_PERSON_WIDTH = 3.5;
const MISSED_PERSON_HEIGHT = 8;
/** A person box within this share of the photo's width of its side edge, and narrower than
 * SLIVER_RATIO of its height, is someone cut off at the edge. */
const EDGE_MARGIN = 0.02;
const SLIVER_RATIO = 0.3;
/** Someone whose face is smaller than this share of the biggest face is in the background. */
const BACKGROUND_FACE = 0.55;
/** Size of the square crop handed to the landmarker. */
const TRACE_SIZE = 384;

/** Bottom of the nose: left nostril, base of the nose, right nostril (landmark indices). */

const ANIMALS = ["bird", "cat", "dog", "horse", "sheep", "cow", "elephant", "bear", "zebra", "giraffe"];

/** Long edge of the image handed to the detectors; bigger finds smaller faces. */
const DETECT_SIZE = 1280;

/** Lets the page update (and respond) between the heavier detection steps. */
const breathe = () => new Promise<void>((r) => setTimeout(r, 0));

let segmenter: Promise<ImageSegmenter> | null = null;

function loadSegmenter() {
  segmenter ??= FilesetResolver.forVisionTasks(WASM_URL)
    .then((fileset) =>
      ImageSegmenter.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: SEGMENT_MODEL },
        runningMode: "IMAGE",
        outputCategoryMask: true,
        outputConfidenceMasks: true,
      }),
    )
    .catch((err) => {
      segmenter = null;
      throw err;
    });
  return segmenter;
}

/**
 * The "tap on a person" segmenter: given a point on someone, it outlines that one person.
 * Used to tell whose hair is whose where heads touch. It's broken in the current library
 * version, so it comes from an older one, loaded only when it's needed.
 */
type PersonTap = { segment: (image: HTMLCanvasElement, roi: { keypoint: { x: number; y: number } }, callback: (r: { confidenceMasks?: { width: number; height: number; getAsFloat32Array(): Float32Array }[] }) => void) => void };
let personTap: Promise<PersonTap> | null = null;

function loadPersonTap() {
  personTap ??= (async () => {
    const old = await import("mediapipe-vision-0-10-14");
    const fileset = await old.FilesetResolver.forVisionTasks(PERSON_TAP_WASM_URL);
    return (await old.InteractiveSegmenter.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: PERSON_TAP_MODEL },
      outputCategoryMask: false,
      outputConfidenceMasks: true,
    })) as unknown as PersonTap;
  })().catch((err) => {
    personTap = null;
    throw err;
  });
  return personTap;
}

let animalSegmenter: Promise<ImageSegmenter> | null = null;

function loadAnimalSegmenter() {
  animalSegmenter ??= FilesetResolver.forVisionTasks(WASM_URL)
    .then((fileset) =>
      ImageSegmenter.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: ANIMAL_MODEL },
        runningMode: "IMAGE",
        outputCategoryMask: true,
        outputConfidenceMasks: false,
      }),
    )
    .catch((err) => {
      animalSegmenter = null;
      throw err;
    });
  return animalSegmenter;
}

let detectors: Promise<{
  objects: ObjectDetector;
  faces: FaceDetector;
  landmarks: FaceLandmarker;
}> | null = null;

function loadDetectors() {
  detectors ??= (async () => {
    const fileset = await FilesetResolver.forVisionTasks(WASM_URL);
    const [objects, faces, landmarks] = await Promise.all([
      ObjectDetector.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: OBJECT_MODEL },
        runningMode: "IMAGE",
        scoreThreshold: 0.35,
        maxResults: 25,
        categoryAllowlist: ["person", ...ANIMALS],
      }),
      FaceDetector.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: FACE_MODEL },
        runningMode: "IMAGE",
        minDetectionConfidence: 0.3,
      }),
      FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: LANDMARK_MODEL },
        runningMode: "IMAGE",
        numFaces: 1,
        minFaceDetectionConfidence: 0.3,
      }),
    ]);
    return { objects, faces, landmarks };
  })().catch((err) => {
    detectors = null; // allow a retry on the next photo
    throw err;
  });
  return detectors;
}

/**
 * Returns subject boxes scaled to a `workW` x `workH` raster. The short-range face model only
 * sees faces that fill a decent share of its input, so faces are also searched inside each
 * detected person, which catches the small faces in group shots.
 */
function detectionCanvas(image: ImageBitmap) {
  const s = Math.min(1, DETECT_SIZE / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * s);
  canvas.height = Math.round(image.height * s);
  canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
  return { canvas, scale: s };
}

type Found = { x: number; y: number; w: number; h: number; name: string };

/**
 * People and animals on the detection canvas. The detector looks at a small copy of the whole
 * photo and can miss someone at the edge of a group (or a dog in someone's lap), so it also
 * looks at each half of the photo up close; a person or animal found there that wasn't found
 * before is added.
 */
function detectObjects(objects: ObjectDetector, canvas: HTMLCanvasElement): Found[] {
  const found: Found[] = [];
  const add = (d: ReturnType<ObjectDetector["detect"]>["detections"][number], ox: number, oy: number, k: number) => {
    const b = d.boundingBox;
    const name = d.categories[0]?.categoryName;
    if (!b || !name) return null;
    return { x: ox + b.originX / k, y: oy + b.originY / k, w: b.width / k, h: b.height / k, name };
  };
  for (const d of objects.detect(canvas).detections) {
    const f = add(d, 0, 0, 1);
    if (f) found.push(f);
  }
  const W = canvas.width;
  const H = canvas.height;
  const wide = W >= H;
  const len = (wide ? W : H) * 0.6;
  const tile = document.createElement("canvas");
  for (const start of [0, (wide ? W : H) - len]) {
    const [tx, ty, tw, th] = wide ? [start, 0, len, H] : [0, start, W, len];
    tile.width = Math.round(tw);
    tile.height = Math.round(th);
    drawClipped(tile.getContext("2d")!, canvas, tx, ty, tw, th, 0, 0, tile.width, tile.height);
    for (const d of objects.detect(tile).detections) {
      const f = add(d, tx, ty, 1);
      if (!f) continue;
      const isPerson = f.name === "person";
      // Skip people cut by the tile's inner edge, and anyone already found.
      const cut = wide
        ? (start > 0 && f.x <= tx + 2) || (start === 0 && f.x + f.w >= tx + tw - 2)
        : (start > 0 && f.y <= ty + 2) || (start === 0 && f.y + f.h >= ty + th - 2);
      if (cut) continue;
      const seen = found.some((g) => {
        if ((g.name === "person") !== isPerson) return false;
        const ix = Math.max(0, Math.min(f.x + f.w, g.x + g.w) - Math.max(f.x, g.x));
        const iy = Math.max(0, Math.min(f.y + f.h, g.y + g.h) - Math.max(f.y, g.y));
        return ix * iy > 0.4 * Math.min(f.w * f.h, g.w * g.h);
      });
      if (!seen) found.push(f);
    }
  }
  return found;
}

/**
 * People and animals in the photo, as boxes in the image's own pixels, and how far each really
 * reaches (`peopleReach`, `animalReach`: the box grown to their traced outline, the same box
 * when that can't be told). Used to crop to the subject.
 */
export async function findPeople(
  image: ImageBitmap,
): Promise<{ people: Box[]; animals: (Box & { label: string })[]; peopleReach: Box[]; animalReach: Box[] }> {
  const { objects } = await loadDetectors();
  const { canvas, scale } = detectionCanvas(image);
  const people: Box[] = [];
  const animals: (Box & { label: string })[] = [];
  for (const f of detectObjects(objects, canvas)) {
    const box = { x: f.x / scale, y: f.y / scale, width: f.w / scale, height: f.h / scale };
    if (f.name === "person") people.push(box);
    else animals.push({ ...box, label: f.name });
  }
  const toCanvas = (b: Box) => ({ x: b.x * scale, y: b.y * scale, w: b.width * scale, h: b.height * scale });
  const toImage = (r: { x: number; y: number; w: number; h: number }): Box => ({
    x: r.x / scale,
    y: r.y / scale,
    width: r.w / scale,
    height: r.h / scale,
  });
  const peopleReach = [...people];
  if (people.length) {
    const model = await loadSegmenter().catch(() => null);
    if (model) {
      people.forEach((b, i) => {
        const r = personReach(model, canvas, toCanvas(b));
        if (r) peopleReach[i] = toImage(r);
      });
    }
  }
  const animalReachBoxes: Box[] = [...animals];
  if (animals.length) {
    const model = await loadAnimalSegmenter().catch(() => null);
    if (model) {
      animalReach(model, canvas, animals.map(toCanvas)).forEach((r, i) => {
        if (r) animalReachBoxes[i] = toImage(r);
      });
    }
  }
  return { people, animals, peopleReach, animalReach: animalReachBoxes };
}

/**
 * How far a person really reaches, on the detection canvas. The detector can box two people
 * as one, or only part of someone (a bride in profile under a veil, kissing the groom), so the
 * people are segmented around the box and it grows to everyone joined to the person in it.
 * Null when the segmenter finds no one there.
 */
function personReach(
  model: ImageSegmenter,
  canvas: HTMLCanvasElement,
  b: { x: number; y: number; w: number; h: number },
): { x: number; y: number; w: number; h: number } | null {
  const N = SEGMENT_SIZE;
  const side = Math.max(b.w, b.h) * PERSON_REACH_PAD;
  const sx = b.x + b.w / 2 - side / 2;
  const sy = b.y + b.h / 2 - side / 2;
  const crop = document.createElement("canvas");
  crop.width = crop.height = N;
  const ctx = crop.getContext("2d")!;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, N, N);
  drawClipped(ctx, canvas, sx, sy, side, side, 0, 0, N, N);
  const result = model.segment(crop);
  const cats = result.categoryMask?.getAsUint8Array().slice();
  result.close();
  if (!cats) return null;
  const k = N / side;
  // Only inside the photo (the square can hang over its edge, drawn black).
  const inPhoto = (u: number, v: number) => {
    const x = sx + (u + 0.5) / k;
    const y = sy + (v + 0.5) / k;
    return x >= 0 && y >= 0 && x < canvas.width && y < canvas.height;
  };
  const seen = new Uint8Array(N * N);
  let queue: number[] = [];
  const u0 = Math.max(0, Math.floor((b.x - sx) * k));
  const v0 = Math.max(0, Math.floor((b.y - sy) * k));
  const u1 = Math.min(N - 1, Math.ceil((b.x + b.w - sx) * k));
  const v1 = Math.min(N - 1, Math.ceil((b.y + b.h - sy) * k));
  for (let v = v0; v <= v1; v++) {
    for (let u = u0; u <= u1; u++) {
      const i = v * N + u;
      if (cats[i] !== 0 && inPhoto(u, v)) {
        seen[i] = 1;
        queue.push(i);
      }
    }
  }
  if (!queue.length) return null;
  let minU = N, minV = N, maxU = -1, maxV = -1;
  while (queue.length) {
    const next: number[] = [];
    for (const i of queue) {
      const u = i % N;
      const v = (i - u) / N;
      minU = Math.min(minU, u); maxU = Math.max(maxU, u); minV = Math.min(minV, v); maxV = Math.max(maxV, v);
      for (const j of [u > 0 ? i - 1 : -1, u < N - 1 ? i + 1 : -1, i - N, i + N]) {
        if (j < 0 || j >= N * N || seen[j] || cats[j] === 0 || !inPhoto(j % N, Math.floor(j / N))) continue;
        seen[j] = 1;
        next.push(j);
      }
    }
    queue = next;
  }
  const x = Math.min(b.x, sx + minU / k);
  const y = Math.min(b.y, sy + minV / k);
  return { x, y, w: Math.max(b.x + b.w, sx + (maxU + 1) / k) - x, h: Math.max(b.y + b.h, sy + (maxV + 1) / k) - y };
}

/**
 * How far each animal really reaches, on the detection canvas. The detector's box often covers
 * only part of a pet (the head and chest of a dog lying across someone's lap), so the whole
 * photo is segmented and each box grows to the people and animals joined to it; people are in
 * the frame anyway, so this only adds the rest of the pet. Null where nothing was found.
 */
function animalReach(
  model: ImageSegmenter,
  canvas: HTMLCanvasElement,
  boxes: { x: number; y: number; w: number; h: number }[],
): ({ x: number; y: number; w: number; h: number } | null)[] {
  const N = ANIMAL_SIZE;
  const crop = document.createElement("canvas");
  crop.width = crop.height = N;
  crop.getContext("2d")!.drawImage(canvas, 0, 0, N, N);
  const result = model.segment(crop);
  const cats = result.categoryMask?.getAsUint8Array().slice();
  result.close();
  if (!cats) return boxes.map(() => null);
  const kx = N / canvas.width;
  const ky = N / canvas.height;
  const alive = (i: number) => cats[i] === DEEPLAB_PERSON || ANIMAL_CLASSES.has(cats[i]);
  return boxes.map((b) => {
    // Start from the animal's own pixels inside its box.
    const seen = new Uint8Array(N * N);
    let queue: number[] = [];
    const u0 = Math.max(0, Math.floor(b.x * kx));
    const v0 = Math.max(0, Math.floor(b.y * ky));
    const u1 = Math.min(N - 1, Math.ceil((b.x + b.w) * kx));
    const v1 = Math.min(N - 1, Math.ceil((b.y + b.h) * ky));
    for (let v = v0; v <= v1; v++) {
      for (let u = u0; u <= u1; u++) {
        const i = v * N + u;
        if (ANIMAL_CLASSES.has(cats[i])) {
          seen[i] = 1;
          queue.push(i);
        }
      }
    }
    if (!queue.length) return null;
    let minU = u1, minV = v1, maxU = u0, maxV = v0;
    while (queue.length) {
      const next: number[] = [];
      for (const i of queue) {
        const u = i % N;
        const v = (i - u) / N;
        minU = Math.min(minU, u); maxU = Math.max(maxU, u); minV = Math.min(minV, v); maxV = Math.max(maxV, v);
        for (const j of [u > 0 ? i - 1 : -1, u < N - 1 ? i + 1 : -1, i - N, i + N]) {
          if (j < 0 || j >= N * N || seen[j] || !alive(j)) continue;
          seen[j] = 1;
          next.push(j);
        }
      }
      queue = next;
    }
    const x = Math.min(b.x, minU / kx);
    const y = Math.min(b.y, minV / ky);
    return { x, y, w: Math.max(b.x + b.w, (maxU + 1) / kx) - x, h: Math.max(b.y + b.h, (maxV + 1) / ky) - y };
  });
}

export interface Detection {
  subjects: SubjectBox[];
  /** 1 on people and pets, 0 on background, per working pixel; absent when not cutting out. */
  cutout?: Uint8Array;
  /** Each animal's shape, in working pixels. */
  animals: RegionMask[];
  /** The people's clothes, when cut out: per pixel, which person's (1, 2, …) or 0. */
  clothes?: RegionMask;
  /** The people's bare skin other than faces (neck, arms, hands, legs, feet), when cut out. */
  bodySkin?: RegionMask;
  /** What the people hold or wear besides clothes (a bouquet, a watch, shoes), when cut out. */
  held?: RegionMask;
  /** All the people's hair, when cut out (including hair of heads with no face found). */
  hair?: RegionMask;
}

/**
 * `cutOut`: also return a mask of the main people (anyone at least `sideShare` the size of the
 * biggest person), so the background can be left blank.
 */
export async function detectSubjects(
  image: ImageBitmap,
  workW: number,
  workH: number,
  {
    cutOut = false,
    sideShare = 0.25,
    knownAnimals = [],
  }: {
    cutOut?: boolean;
    sideShare?: number;
    /**
     * Animals already found in this image (its own pixels), e.g. when framing the whole photo.
     * A pet the detector is unsure about can be found in one look and missed in the next; any
     * not found again here are added.
     */
    knownAnimals?: (Box & { label: string })[];
  } = {},
): Promise<Detection> {
  const { objects, faces, landmarks } = await loadDetectors();

  const { canvas, scale } = detectionCanvas(image);
  /** Draws a square of the detection canvas, sampled from the full-resolution photo. */
  const drawSharp = (ctx: CanvasRenderingContext2D, sx: number, sy: number, side: number, size: number) =>
    drawClipped(ctx, image, sx / scale, sy / scale, side / scale, side / scale, 0, 0, size, size);
  const toWork = workW / canvas.width;
  let labCache: Float32Array | undefined; // see workLab

  const out: SubjectBox[] = [];
  const people: { x: number; y: number; w: number; h: number }[] = [];
  const pets: { x: number; y: number; w: number; h: number; label: string }[] = [];
  for (const f of detectObjects(objects, canvas)) {
    const kind = f.name === "person" ? "person" : "animal";
    if (kind === "person") people.push({ x: f.x, y: f.y, w: f.w, h: f.h });
    else pets.push({ x: f.x, y: f.y, w: f.w, h: f.h, label: f.name });
    out.push({ kind, x: f.x * toWork, y: f.y * toWork, width: f.w * toWork, height: f.h * toWork });
  }
  for (const a of knownAnimals) {
    const p = { x: a.x * scale, y: a.y * scale, w: a.width * scale, h: a.height * scale, label: a.label };
    const seen = pets.some((q) => {
      const ix = Math.max(0, Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x));
      const iy = Math.max(0, Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y));
      return ix * iy > 0.3 * Math.min(p.w * p.h, q.w * q.h);
    });
    if (seen || p.w < 4 || p.h < 4) continue;
    pets.push(p);
    out.push({ kind: "animal", x: p.x * toWork, y: p.y * toWork, width: p.w * toWork, height: p.h * toWork });
  }

  // Face candidates from the whole photo and from zoomed-in crops of each person; the same
  // face is usually found more than once, so candidates are resolved afterwards.
  type Candidate = { x: number; y: number; w: number; h: number; score: number };
  const candidates: Candidate[] = [];
  const addFaces = (src: HTMLCanvasElement, ox: number, oy: number, scale: number) => {
    for (const d of faces.detect(src).detections) {
      const b = d.boundingBox;
      if (!b) continue;
      candidates.push({
        x: ox + b.originX / scale,
        y: oy + b.originY / scale,
        w: b.width / scale,
        h: b.height / scale,
        score: d.categories[0]?.score ?? 0,
      });
    }
  };
  addFaces(canvas, 0, 0, 1);
  await breathe();

  // Look for faces in the top part of each person, upscaled so the face fills the frame.
  const crop = document.createElement("canvas");
  for (const p of people) {
    const cw = p.w;
    const ch = Math.min(p.h, p.w * 1.2);
    if (cw < 12 || ch < 12) continue;
    const scale = Math.min(4, 256 / Math.max(cw, ch));
    crop.width = Math.round(cw * scale);
    crop.height = Math.round(ch * scale);
    drawClipped(crop.getContext("2d")!, canvas, p.x, p.y, cw, ch, 0, 0, crop.width, crop.height);
    addFaces(crop, p.x, p.y, scale);
  }

  // A group standing shoulder to shoulder comes out as a few wide person boxes, where each
  // face is too small to find. So the band where faces were found is also searched up close,
  // in squares a few faces wide, overlapping by half.
  if (candidates.length) {
    const sizes = candidates.map((c) => c.h).sort((a, b) => a - b);
    const s = sizes[sizes.length >> 1];
    const top = Math.max(0, Math.min(...candidates.map((c) => c.y)) - s);
    const bottom = Math.min(canvas.height, Math.max(...candidates.map((c) => c.y + c.h)) + s);
    const side = Math.min(canvas.width, canvas.height, Math.max(bottom - top, s * FACE_SCAN_SIZE));
    if (side >= 12) {
      const scale = Math.min(4, 256 / side);
      crop.width = crop.height = Math.round(side * scale);
      for (let y = top; y < bottom - side / 2 || y === top; y += side / 2) {
        for (let x = 0; x < canvas.width - side / 2; x += side / 2) {
          drawClipped(crop.getContext("2d")!, canvas, x, y, side, side, 0, 0, crop.width, crop.height);
          addFaces(crop, x, y, scale);
        }
      }
    }
  }

  // Most confident first; drop any candidate overlapping one already kept.
  const overlaps = (a: Candidate, b: Candidate) => {
    const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
    const iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
    return ix * iy > 0.25 * Math.min(a.w * a.h, b.w * b.h);
  };
  candidates.sort((a, b) => b.score - a.score);
  const unique: Candidate[] = [];
  for (const c of candidates) if (!unique.some((k) => overlaps(k, c))) unique.push(c);

  // Verify each candidate by tracing it with the landmarker. A traced face is certainly a face
  // (and gets an exact outline); an untraced one is kept only when the detector is very sure,
  // which covers side profiles the landmarker can't handle while rejecting bushes and patterns.
  type Face = Candidate & { lm?: Point[] };
  await breathe();
  const traced: Face[] = unique
    .map((c): Face => ({ ...c, lm: trace(c) }))
    .filter((c) => c.lm || c.score >= SURE_FACE)
    .sort((a, b) => Number(!!b.lm) - Number(!!a.lm) || b.score - a.score);

  // When people were found, every real face belongs to one of them, in the upper part of a
  // person's box. A face the landmarker confirmed is always kept (a baby held in someone's
  // arms shares their box); an unconfirmed one only if that person has no face yet. Faces on
  // no one (a bush, a pattern) are dropped.
  let kept = traced;
  if (people.length === 0) {
    // No people: a "face" on an animal (a parrot's eye and beak) isn't a human face.
    kept = traced.filter(
      (c) =>
        !out.some((a) => {
          const fx = (c.x + c.w / 2) * toWork;
          const fy = (c.y + c.h / 2) * toWork;
          return fx >= a.x && fx <= a.x + a.width && fy >= a.y && fy <= a.y + a.height;
        }),
    );
  } else {
    const taken = new Set<number>();
    const owners = (c: Candidate) => {
      const fx = c.x + c.w / 2;
      const fy = c.y + c.h / 2;
      return people
        .map((p, i) => ({ p, i }))
        .filter(({ p }) => fx >= p.x && fx <= p.x + p.w && fy >= p.y && fy <= p.y + p.h * 0.6)
        .map(({ i }) => i);
    };
    kept = traced.filter((c) => {
      const mine = owners(c);
      if (mine.length === 0 && c.lm) {
        // A certain face on no one: the object detector missed this person (it happens at
        // the edge of a group). Add a person, sized from the face, standing below it.
        const w = Math.min(canvas.width, c.w * MISSED_PERSON_WIDTH);
        const x = Math.max(0, c.x + c.w / 2 - w / 2);
        const y = Math.max(0, c.y - c.h * 0.4);
        const h = Math.min(canvas.height - y, c.h * MISSED_PERSON_HEIGHT);
        people.push({ x, y, w, h });
        out.push({ kind: "person", x: x * toWork, y: y * toWork, width: w * toWork, height: h * toWork });
        taken.add(people.length - 1);
        return true;
      }
      if (mine.length === 0) return false;
      const free = mine.find((i) => !taken.has(i));
      if (free !== undefined) taken.add(free);
      return free !== undefined || !!c.lm;
    });
  }

  // Face shapes and the people cut-out. If the segmenter can't load, faces fall back to
  // landmark outlines and the whole photo is kept.
  //
  // The main people are the big ones, but not someone cut off at the side of the photo (only a
  // leg and an arm showing), nor someone in the background: a person whose face is much
  // smaller than the biggest face is farther away, even if their box is big (holding a child,
  // or a box estimated from their face).
  const sliver = (p: { x: number; y: number; w: number; h: number }) =>
    (p.x <= canvas.width * EDGE_MARGIN || p.x + p.w >= canvas.width * (1 - EDGE_MARGIN)) && p.w < p.h * SLIVER_RATIO;
  const biggestFace = Math.max(0, ...kept.map((c) => c.h));
  const faceOf = (p: { x: number; y: number; w: number; h: number }) =>
    Math.max(
      0,
      ...kept
        .filter((c) => {
          const fx = c.x + c.w / 2;
          const fy = c.y + c.h / 2;
          return fx >= p.x && fx <= p.x + p.w && fy >= p.y && fy <= p.y + p.h * 0.6;
        })
        .map((c) => c.h),
    );
  const inFront = people.filter((p) => !sliver(p));
  const biggestBox = Math.max(0, ...inFront.map((q) => q.w * q.h));
  const mainPeople = inFront.filter((p) => {
    if (p.w * p.h < sideShare * biggestBox) return false;
    const face = faceOf(p);
    return !face || face >= biggestFace * BACKGROUND_FACE;
  });
  const wantCutout = cutOut && mainPeople.length > 0;
  await breathe();
  const seg = kept.length || wantCutout ? await loadSegmenter().catch(() => null) : null;
  const peopleCut = seg && wantCutout ? cutOutPeople(seg) : undefined;
  const cutout = peopleCut?.mask;

  await breathe();
  const animalSeg = pets.length ? await loadAnimalSegmenter().catch(() => null) : null;
  const reach = animalSeg ? animalReach(animalSeg, canvas, pets) : [];
  const furAdded: number[] = []; // work pixels of fur added to an animal (see traceAnimal)
  const animals = animalSeg ? pets.flatMap((p, i) => traceAnimal(animalSeg, p, reach[i]) ?? []) : [];
  // That fur is the animal's, not someone's clothes (a dog's white leg against a black top).
  if (peopleCut) for (const q of furAdded) peopleCut.clothes[q] = peopleCut.held[q] = peopleCut.hair[q] = 0;
  pets.forEach((p) => {
    const a = animals.find((m) => m.label === p.label && m.box && Math.abs(m.box.x - p.x * toWork) < 1);
    if (a && (p.label === "dog" || p.label === "cat")) a.face = petFace(p);
  });
  if (cutout) for (const a of animals) paint(a, cutout);
  // A "face" on an animal (a dog's face in someone's lap) isn't a person's face: the animal
  // gets its own eyes and nose instead of a blank skin-colored face.
  kept = kept.filter((c) => {
    const fx = Math.floor((c.x + c.w / 2) * toWork);
    const fy = Math.floor((c.y + c.h / 2) * toWork);
    return !animals.some((a) => {
      const x = fx - a.x;
      const y = fy - a.y;
      return x >= 0 && y >= 0 && x < a.width && y < a.height && a.data[y * a.width + x] === 1;
    });
  });

  const faceBoxes: SubjectBox[] = kept.flatMap((c) => {
    const w = (pt: Point): Point => [pt[0] * toWork, pt[1] * toWork];
    const box: SubjectBox = { kind: "face", x: c.x * toWork, y: c.y * toWork, width: c.w * toWork, height: c.h * toWork };
    if (seg) {
      const { skin, hair, skinShare } = segmentFace(seg, c);
      // A person's face always shows skin; a "face" with almost none is a pet's furry face
      // (or a pattern), which keeps its own look instead of turning into a blank skin oval.
      if (skinShare < MIN_FACE_SKIN) return [];
      Object.assign(box, { skin, hair });
    }
    if (!c.lm) return [box];
    const lm = c.lm;
    const xs = lm.map((p) => p[0]);
    const ys = lm.map((p) => p[1]);
    box.x = Math.min(...xs) * toWork;
    box.y = Math.min(...ys) * toWork;
    box.width = (Math.max(...xs) - Math.min(...xs)) * toWork;
    box.height = (Math.max(...ys) - Math.min(...ys)) * toWork;
    box.outline = chain(FaceLandmarker.FACE_LANDMARKS_FACE_OVAL).map((i) => w(lm[i]));
    // The mouth and eyes, where a smile's teeth and the eyes are looked for (see teeth.ts).
    box.features = [OUTER_LIPS, RIGHT_EYE, LEFT_EYE].map((loop) => loop.map((i) => w(lm[i])));
    return [box];
  });

  /**
   * Face-skin and hair masks for candidate `c`, in working pixels, from the segmenter run on a
   * square around the face. The skin keeps only the blob at the face's center, holes filled.
   * `skinShare` is how much of the face's box the segmenter saw as face skin.
   */
  function segmentFace(model: ImageSegmenter, c: Candidate): Pick<SubjectBox, "skin" | "hair"> & { skinShare: number } {
    const side = Math.max(c.w, c.h) * SEGMENT_PAD;
    const sx = c.x + c.w / 2 - side / 2;
    const sy = c.y + c.h / 2 - side / 2;
    crop.width = crop.height = SEGMENT_SIZE;
    const ctx = crop.getContext("2d")!;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, SEGMENT_SIZE, SEGMENT_SIZE);
    drawSharp(ctx, sx, sy, side, SEGMENT_SIZE);
    const result = model.segment(crop);
    const cats = result.categoryMask?.getAsUint8Array().slice();
    result.close();
    if (!cats) return { skinShare: 1 };

    // Resample into working pixels.
    const x0 = Math.floor(sx * toWork);
    const y0 = Math.floor(sy * toWork);
    const size = Math.ceil(side * toWork) + 1;
    const data = new Uint8Array(size * size);
    const hair = new Uint8Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = Math.floor((((x0 + x + 0.5) / toWork - sx) / side) * SEGMENT_SIZE);
        const v = Math.floor((((y0 + y + 0.5) / toWork - sy) / side) * SEGMENT_SIZE);
        if (u < 0 || v < 0 || u >= SEGMENT_SIZE || v >= SEGMENT_SIZE) continue;
        const cat = cats[v * SEGMENT_SIZE + u];
        if (cat === FACE_SKIN) data[y * size + x] = 1;
        else if (cat === HAIR) hair[y * size + x] = 1;
      }
    }
    // The detector's face box always counts as face: in hard side light the segmenter can call
    // the shadowed half of a small face "hair".
    const fcx = (c.x + c.w / 2) * toWork - x0;
    const fcy = (c.y + c.h / 2) * toWork - y0;
    const rx = (c.w / 2) * toWork * 0.85;
    const ry = (c.h / 2) * toWork * 0.95;
    let inBox = 0;
    let skinInBox = 0;
    for (let y = Math.max(0, Math.floor(fcy - ry)); y <= Math.min(size - 1, fcy + ry); y++) {
      for (let x = Math.max(0, Math.floor(fcx - rx)); x <= Math.min(size - 1, fcx + rx); x++) {
        if (((x - fcx) / rx) ** 2 + ((y - fcy) / ry) ** 2 <= 1) {
          inBox++;
          skinInBox += data[y * size + x];
          data[y * size + x] = 1;
          hair[y * size + x] = 0;
        }
      }
    }
    const hasSkin = cleanBlob(data, size, fcx, fcy);
    return {
      skin: hasSkin ? { x: x0, y: y0, width: size, height: size, data } : undefined,
      hair: { x: x0, y: y0, width: size, height: size, data: hair },
      skinShare: inBox ? skinInBox / inBox : 1,
    };
  }

  /** Landmarks (detection-canvas pixels) for the face in candidate `c`, if the landmarker finds it. */
  function trace(c: Candidate): Point[] | undefined {
    for (const pad of [2.2, 3]) {
      const side = Math.max(c.w, c.h) * pad;
      const sx = c.x + c.w / 2 - side / 2;
      const sy = c.y + c.h / 2 - side / 2;
      crop.width = crop.height = TRACE_SIZE;
      const ctx = crop.getContext("2d")!;
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, TRACE_SIZE, TRACE_SIZE);
      drawSharp(ctx, sx, sy, side, TRACE_SIZE);
      const lm = landmarks.detect(crop).faceLandmarks[0];
      if (!lm) continue;
      const pts = lm.map((l): Point => [sx + l.x * side, sy + l.y * side]);
      // Must be this candidate's face, not another face that happens to be in the crop.
      const mx = pts.reduce((t, p) => t + p[0], 0) / pts.length;
      const my = pts.reduce((t, p) => t + p[1], 0) / pts.length;
      if (Math.abs(mx - (c.x + c.w / 2)) < c.w && Math.abs(my - (c.y + c.h / 2)) < c.h) return pts;
    }
    return undefined;
  }

  // Faces the detectors missed (profiles, a kiss, a face turned away) are still labeled as
  // face skin by the segmenter: those become faces too.
  await breathe();
  if (seg && mainPeople.length) faceBoxes.push(...facesFromSegmentation(seg, faceBoxes));
  const heads = peopleCut ? await headsOf(faceBoxes).catch(() => null) : null;
  if (peopleCut) extendHair(faceBoxes, peopleCut.hair, heads, peopleCut.pastHair, peopleCut.mask);
  if (peopleCut) {
    // People whose faces aren't in the picture (cropped at the shoulders) get a stand-in: their
    // clothes start from the top middle of their own box, as if their face were just above
    // it, so neighbors' dresses stay apart instead of all going to whichever face there is.
    // Stand-ins come after the real faces, so they never claim anyone's skin.
    const faceless = mainPeople.filter(
      (p) => !faceBoxes.some((f) => {
        const fx = f.x / toWork + f.width / toWork / 2, fy = f.y / toWork + f.height / toWork / 2;
        return fx >= p.x && fx <= p.x + p.w && fy >= p.y - p.h * 0.2 && fy <= p.y + p.h * 0.6;
      }),
    );
    const standIns: SubjectBox[] = faceless.map((p) => {
      const w = p.w * toWork * HEADLESS_FACE_WIDTH;
      return { kind: "face" as const, x: (p.x + p.w / 2) * toWork - w / 2, y: p.y * toWork - w * 1.2, width: w, height: w };
    });
    // A stand-in's strip runs on down, past what they hold, to the hem; so does that of a face
    // cut off at the top of the photo, with the rest of the person below it.
    const cutTop = (f: SubjectBox) => f.y <= workH * TOP_CUT;
    splitClothes([...faceBoxes, ...standIns], peopleCut.clothes, [...faceBoxes.map((f) => (cutTop(f) ? workH : undefined)), ...faceless.map(() => workH)]);
  }

  const subjects = [...out, ...faceBoxes].map((b) => ({
    ...b,
    width: Math.min(b.width, workW - b.x),
    height: Math.min(b.height, workH - b.y),
  }));
  return {
    subjects,
    cutout,
    animals,
    clothes: peopleCut && { x: 0, y: 0, width: workW, height: workH, data: peopleCut.clothes },
    bodySkin: peopleCut && { x: 0, y: 0, width: workW, height: workH, data: peopleCut.bodySkin },
    held: peopleCut && { x: 0, y: 0, width: workW, height: workH, data: peopleCut.held },
    hair: peopleCut && { x: 0, y: 0, width: workW, height: workH, data: peopleCut.hair },
  };

  function paint(m: RegionMask, into: Uint8Array) {
    for (let y = 0; y < m.height; y++) {
      for (let x = 0; x < m.width; x++) {
        const wx = m.x + x;
        const wy = m.y + y;
        if (m.data[y * m.width + x] && wx >= 0 && wy >= 0 && wx < workW && wy < workH) into[wy * workW + wx] = 1;
      }
    }
  }

  /**
   * A dog or cat's eyes and nose, looked for in the full-resolution photo: the top half of its
   * box (where the head is), enlarged so the eyes are clear spots. In working pixels.
   */
  function petFace(p: { x: number; y: number; w: number; h: number }): RegionMask["face"] {
    const hh = p.h * 0.55;
    const W = PET_FACE_SIZE;
    const H = Math.max(8, Math.round((W * hh) / p.w));
    crop.width = W;
    crop.height = H;
    const ctx = crop.getContext("2d", { willReadFrequently: true })!;
    drawClipped(ctx, image, p.x / scale, p.y / scale, p.w / scale, hh / scale, 0, 0, W, H);
    const found = findPetFace(ctx.getImageData(0, 0, W, H).data, W, H);
    if (!found) return undefined;
    const k = p.w / W; // close-up px -> detection-canvas px
    const toW = (x: number, y: number) => [(p.x + x * k) * toWork, (p.y + y * k) * toWork];
    return {
      eyes: found.eyes.map((e) => {
        const [x, y] = toW(e.x, e.y);
        return { x, y, r: e.r * k * toWork };
      }),
      nose: found.nose && (() => {
        const [x, y] = toW(found.nose.x, found.nose.y);
        return { x, y, rx: found.nose.rx * k * toWork, ry: found.nose.ry * k * toWork };
      })(),
    };
  }

  /** The animal's shape inside its box, from DeepLab's animal classes, cleaned to one blob. */
  /**
   * An animal traced by its color, for when the segmenter misses it: the usual color of the
   * middle of its box (the fur), then every pixel within the box that close to it and joined
   * to the middle. Only kept if it fills a believable share of the box.
   */
  function colorAnimal(data: Uint8Array, size: number, x0: number, y0: number, p: { x: number; y: number; w: number; h: number }): boolean {
    const lab = workLab();
    const bx0 = Math.max(0, Math.floor(p.x * toWork)), by0 = Math.max(0, Math.floor(p.y * toWork));
    const bx1 = Math.min(workW - 1, Math.ceil((p.x + p.w) * toWork)), by1 = Math.min(workH - 1, Math.ceil((p.y + p.h) * toWork));
    if (bx1 <= bx0 || by1 <= by0) return false;
    // The middle's color: the median of the middle fifth of the box.
    const mx0 = Math.round(bx0 + (bx1 - bx0) * 0.4), mx1 = Math.round(bx0 + (bx1 - bx0) * 0.6);
    const my0 = Math.round(by0 + (by1 - by0) * 0.4), my1 = Math.round(by0 + (by1 - by0) * 0.6);
    const L: number[] = [], A: number[] = [], B: number[] = [];
    for (let y = my0; y <= my1; y++) for (let x = mx0; x <= mx1; x++) { const q = (y * workW + x) * 3; L.push(lab[q]); A.push(lab[q + 1]); B.push(lab[q + 2]); }
    const med = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1];
    const mL = med(L), mA = med(A), mB = med(B);
    const near = (wx: number, wy: number) => {
      const q = (wy * workW + wx) * 3;
      const dL = (lab[q] - mL) * 0.5, dA = lab[q + 1] - mA, dB = lab[q + 2] - mB;
      return dL * dL + dA * dA + dB * dB < COLOR_ANIMAL_DE * COLOR_ANIMAL_DE;
    };
    const w = bx1 - bx0 + 1, h = by1 - by0 + 1;
    const got = new Uint8Array(w * h);
    const stack: number[] = [];
    for (let y = my0; y <= my1; y++) for (let x = mx0; x <= mx1; x++) if (near(x, y)) { const i = (y - by0) * w + (x - bx0); if (!got[i]) { got[i] = 1; stack.push(i); } }
    let n = stack.length;
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % w, y = Math.floor(i / w);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (got[j] || !near(bx0 + nx, by0 + ny)) continue;
        got[j] = 1;
        stack.push(j);
        n++;
      }
    }
    if (n < w * h * COLOR_ANIMAL_MIN || n > w * h * COLOR_ANIMAL_MAX) return false;
    // An animal sits inside its box; what runs on along most of the box's edge (a fluffy rug
    // taken for a sheep) is the floor, not an animal.
    let edge = 0;
    for (let x = 0; x < w; x++) edge += got[x] + got[(h - 1) * w + x];
    for (let y = 1; y < h - 1; y++) edge += got[y * w] + got[y * w + w - 1];
    if (edge > 2 * (w + h) * COLOR_ANIMAL_EDGE) return false;
    for (let i = 0; i < w * h; i++) {
      if (!got[i]) continue;
      const dx = bx0 + (i % w) - x0, dy = by0 + Math.floor(i / w) - y0;
      if (dx >= 0 && dy >= 0 && dx < size && dy < size) data[dy * size + dx] = 1;
    }
    return true;
  }

  function traceAnimal(
    model: ImageSegmenter,
    p: { x: number; y: number; w: number; h: number; label: string },
    /** How far the animal reaches (see animalReach): the area traced covers all of it. */
    reach?: { x: number; y: number; w: number; h: number } | null,
  ): RegionMask | undefined {
    const side = reach ? Math.max(reach.w, reach.h) * REACH_PAD : Math.max(p.w, p.h) * ANIMAL_PAD;
    const sx = (reach ? reach.x + reach.w / 2 : p.x + p.w / 2) - side / 2;
    const sy = (reach ? reach.y + reach.h / 2 : p.y + p.h / 2) - side / 2;
    const N = ANIMAL_SIZE;
    crop.width = crop.height = N;
    const ctx = crop.getContext("2d")!;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, N, N);
    drawClipped(ctx, canvas, sx, sy, side, side, 0, 0, N, N);
    const result = model.segment(crop);
    const cats = result.categoryMask?.getAsUint8Array().slice();
    result.close();
    if (!cats) return undefined;
    const x0 = Math.floor(sx * toWork);
    const y0 = Math.floor(sy * toWork);
    const size = Math.ceil(side * toWork) + 1;
    const data = new Uint8Array(size * size);
    const fg = new Uint8Array(size * size); // anything DeepLab sees as not background
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = Math.floor((((x0 + x + 0.5) / toWork - sx) / side) * N);
        const v = Math.floor((((y0 + y + 0.5) / toWork - sy) / side) * N);
        if (u < 0 || v < 0 || u >= N || v >= N) continue;
        const cat = cats[v * N + u];
        if (ANIMAL_CLASSES.has(cat)) data[y * size + x] = 1;
        if (cat !== 0) fg[y * size + x] = 1;
      }
    }
    const cx = (p.x + p.w / 2) * toWork - x0;
    const cy = (p.y + p.h / 2) * toWork - y0;
    let found = cleanBlob(data, size, cx, cy);
    // The detector saw an animal but the segmenter found none in it (a dog seen through a
    // window, behind reflections): the animal is what has the color of its middle, grown from
    // there within its box, if that makes an animal-sized shape.
    if (!found) found = colorAnimal(data, size, x0, y0, p);
    // A pet in someone's lap: DeepLab often calls its body part of the person, while the
    // people cut-out says it isn't a person. What's neither background nor person, and joins
    // the pet, is the rest of the pet.
    if (found && cutout) {
      let queue: number[] = [];
      for (let i = 0; i < data.length; i++) if (data[i]) queue.push(i);
      while (queue.length) {
        const next: number[] = [];
        for (const i of queue) {
          const x = i % size;
          for (const j of [x > 0 ? i - 1 : -1, x < size - 1 ? i + 1 : -1, i - size, i + size]) {
            if (j < 0 || j >= data.length || data[j] || !fg[j]) continue;
            const wx = x0 + (j % size);
            const wy = y0 + Math.floor(j / size);
            if (wx < 0 || wy < 0 || wx >= workW || wy >= workH || cutout[wy * workW + wx]) continue;
            data[j] = 1;
            next.push(j);
          }
        }
        queue = next;
      }
    }
    // White legs and paws against someone's dark clothes: the segmenter can miss them (or call
    // them part of the person). Within the animal's own box, a piece of light gray fur hanging
    // below it is the animal too.
    if (found) {
      const lab = workLab();
      const at = (i: number) => {
        const wx = x0 + (i % size);
        const wy = y0 + Math.floor(i / size);
        return wx < 0 || wy < 0 || wx >= workW || wy >= workH ? -1 : wy * workW + wx;
      };
      let fur = 0; // light fur the segmenter did find: without any, there's none to add
      for (let i = 0; i < data.length; i++) {
        const q = at(i);
        if (!data[i] || q < 0) continue;
        const L = lab[q * 3], a = lab[q * 3 + 1], b = lab[q * 3 + 2];
        if (L < FUR_LIGHT_L || Math.hypot(a, b) > FUR_GRAY) continue;
        fur++;
      }
      const bx0 = p.x * toWork - x0, bx1 = (p.x + p.w) * toWork - x0;
      const by0 = p.y * toWork - y0, by1 = (p.y + p.h) * toWork - y0;
      let inBox = 0;
      for (let i = 0; i < data.length; i++) {
        const x = i % size, y = Math.floor(i / size);
        if (data[i] && x >= bx0 && x <= bx1 && y >= by0 && y <= by1) inBox++;
      }
      // Only a real animal (one the segmenter mostly found): not a "dog" seen in someone's hair.
      if (fur && inBox >= (bx1 - bx0) * (by1 - by0) * FUR_ANIMAL_SHARE) {
        // Fur-colored pixels in the lower half of the box (legs, paws) that the people cut-out
        // claims (a white leg against someone's dark top); the sand around the paws isn't in it.
        const isFur = (j: number) => {
          const jx = j % size, jy = Math.floor(j / size);
          if (jx < bx0 || jx > bx1 || jy < (by0 + by1) / 2 || jy > by1) return false;
          const q = at(j);
          if (q < 0 || !(data[j] || cutout?.[q])) return false;
          return lab[q * 3] >= FUR_SHADED_L && Math.hypot(lab[q * 3 + 1], lab[q * 3 + 2]) <= FUR_GRAY;
        };
        const seen = new Uint8Array(data.length);
        const minPiece = (bx1 - bx0) * (by1 - by0) * FUR_MIN_PIECE;
        for (let start = 0; start < data.length; start++) {
          if (seen[start] || data[start] || !isFur(start)) continue;
          const piece = [start];
          seen[start] = 1;
          let touches = false;
          for (let k = 0; k < piece.length; k++) {
            const i = piece[k];
            const x = i % size;
            for (const j of [x > 0 ? i - 1 : -1, x < size - 1 ? i + 1 : -1, i - size, i + size]) {
              if (j < 0 || j >= data.length || seen[j]) continue;
              if (data[j]) touches = true;
              if (data[j] || !isFur(j)) continue;
              seen[j] = 1;
              piece.push(j);
            }
          }
          // Only a piece cut off from the animal (a leg behind its dark chest fur); fur right
          // against what was found (a white chest under a dog's chin) is left as it was.
          if (touches || piece.length < minPiece) continue;
          // A leg hangs below the animal: most of the piece has the animal above it (not a light
          // shirt beside a dog's head).
          let under = 0;
          for (const j of piece) {
            for (let k = j - size; k >= 0; k -= size) {
              if (data[k]) {
                under++;
                break;
              }
            }
          }
          if (under < piece.length * FUR_UNDER_SHARE) continue;
          for (const j of piece) {
            data[j] = 1;
            furAdded.push(at(j));
          }
        }
      }
    }
    return found
      ? {
          x: x0,
          y: y0,
          width: size,
          height: size,
          data,
          label: p.label,
          box: { x: p.x * toWork, y: p.y * toWork, width: p.w * toWork, height: p.h * toWork },
        }
      : undefined;
  }

  /**
   * Everything that is part of a person (skin, hair, clothes, and what they hold), from the
   * segmenter run on a square around each person. The background-confidence mask is sampled
   * bilinearly so the cut-out edge stays smooth at working resolution.
   */
  /**
   * Face-skin areas the segmenter finds in the head area of each person (the top of their box,
   * sampled from the full-resolution photo), not already covered by a detected face. Each big
   * enough area becomes a face, with the hair around it as its hair.
   */
  function facesFromSegmentation(model: ImageSegmenter, known: SubjectBox[]): SubjectBox[] {
    const skin = new Uint8Array(workW * workH);
    const hair = new Uint8Array(workW * workH);
    const N = SEGMENT_SIZE;
    for (const p of mainPeople) {
      const side = p.w * 1.1;
      const sx = p.x + p.w / 2 - side / 2;
      const sy = p.y - side * 0.08;
      crop.width = crop.height = N;
      const ctx = crop.getContext("2d")!;
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, N, N);
      drawSharp(ctx, sx, sy, side, N);
      const result = model.segment(crop);
      const cats = result.categoryMask?.getAsUint8Array().slice();
      result.close();
      if (!cats) continue;
      const x0 = Math.max(0, Math.floor(sx * toWork));
      const y0 = Math.max(0, Math.floor(sy * toWork));
      const x1 = Math.min(workW - 1, Math.ceil((sx + side) * toWork));
      const y1 = Math.min(workH - 1, Math.ceil((sy + side) * toWork));
      for (let y = y0; y <= y1; y++) {
        const v = Math.floor((((y + 0.5) / toWork - sy) / side) * N);
        if (v < 0 || v >= N) continue;
        for (let x = x0; x <= x1; x++) {
          const u = Math.floor((((x + 0.5) / toWork - sx) / side) * N);
          if (u < 0 || u >= N) continue;
          const cat = cats[v * N + u];
          if (cat === FACE_SKIN) skin[y * workW + x] = 1;
          else if (cat === HAIR) hair[y * workW + x] = 1;
        }
      }
    }
    // Leave out what detected faces already cover.
    for (const f of known) {
      const pad = 0.3;
      const fx0 = Math.max(0, Math.floor(f.x - f.width * pad));
      const fy0 = Math.max(0, Math.floor(f.y - f.height * pad));
      const fx1 = Math.min(workW - 1, Math.ceil(f.x + f.width * (1 + pad)));
      const fy1 = Math.min(workH - 1, Math.ceil(f.y + f.height * (1 + pad)));
      for (let y = fy0; y <= fy1; y++) for (let x = fx0; x <= fx1; x++) skin[y * workW + x] = 0;
    }

    // Each sizable connected face-skin area is a face.
    const minArea = (Math.min(workW, workH) * 0.02) ** 2;
    const seen = new Uint8Array(workW * workH);
    const found: SubjectBox[] = [];
    for (let start = 0; start < skin.length; start++) {
      if (!skin[start] || seen[start]) continue;
      const stack = [start];
      seen[start] = 1;
      const pix: number[] = [];
      while (stack.length) {
        const q = stack.pop()!;
        pix.push(q);
        const x = q % workW;
        for (const r of [x > 0 ? q - 1 : -1, x < workW - 1 ? q + 1 : -1, q - workW, q + workW]) {
          if (r >= 0 && r < skin.length && skin[r] && !seen[r]) {
            seen[r] = 1;
            stack.push(r);
          }
        }
      }
      if (pix.length < minArea) continue;
      // Skin right next to a known face (the neck, an ear) is part of that person, not a face;
      // but a big area of face skin beside a known face, at its height (the other face of a
      // kiss, turned sideways), is a face of its own.
      let mx = 0, my = 0;
      for (const q of pix) {
        mx += q % workW;
        my += Math.floor(q / workW);
      }
      mx /= pix.length;
      my /= pix.length;
      const touchesKnown = known.some((f) => {
        const pad = 0.6;
        const near = pix.some((q) => {
          const x = q % workW;
          const y = (q - x) / workW;
          return x >= f.x - f.width * pad && x <= f.x + f.width * (1 + pad) && y >= f.y - f.height * pad && y <= f.y + f.height * (1 + pad);
        });
        if (!near) return false;
        const beside = (mx < f.x || mx > f.x + f.width) && my >= f.y - f.height * 0.2 && my <= f.y + f.height * 0.8;
        return !(beside && pix.length >= f.width * f.height * SIDE_FACE_SHARE);
      });
      if (touchesKnown) continue;
      let bx0 = workW, bx1 = 0, by0 = workH, by1 = 0;
      for (const q of pix) {
        const x = q % workW;
        const y = (q - x) / workW;
        bx0 = Math.min(bx0, x); bx1 = Math.max(bx1, x); by0 = Math.min(by0, y); by1 = Math.max(by1, y);
      }
      const bw = bx1 - bx0 + 1;
      const bh = by1 - by0 + 1;
      // The back of a head: a neck or an ear under a whole head of hair. A face seen from the
      // front is mostly skin, with its hair around it; this is mostly hair, above the skin.
      let hairAbove = 0;
      const ax0 = Math.max(0, Math.floor(bx0 - bw * 0.5)), ax1 = Math.min(workW - 1, Math.ceil(bx1 + bw * 0.5));
      const ay0 = Math.max(0, Math.floor(by0 - Math.max(bw, bh) * 1.5));
      for (let y = ay0; y < by0; y++) for (let x = ax0; x <= ax1; x++) hairAbove += hair[y * workW + x];
      // A face turned away in a kiss or hug (cheek to a found face, hair above it) is still a face.
      const byFace = known.some((f) => Math.hypot(f.x + f.width / 2 - (bx0 + bw / 2), f.y + f.height / 2 - (by0 + bh / 2)) < Math.max(f.width, f.height) * BESIDE_FACE);
      if (!byFace && hairAbove > pix.length * BACK_OF_HEAD_HAIR) {
        // Its skin (the neck, an ear) isn't any face's either: left to the photo's own colors,
        // not given someone else's face color.
        if (peopleCut) {
          for (let y = Math.max(0, Math.floor(by0 - bh * 0.5)); y <= Math.min(workH - 1, by1 + bh * 0.5); y++) {
            for (let x = Math.max(0, Math.floor(bx0 - bw * 0.5)); x <= Math.min(workW - 1, bx1 + bw * 0.5); x++) peopleCut.bodySkin[y * workW + x] = 0;
          }
        }
        continue;
      }
      const data = new Uint8Array(bw * bh);
      for (const q of pix) data[(Math.floor(q / workW) - by0) * bw + (q % workW) - bx0] = 1;
      cleanBlob(data, bw, bw / 2, bh / 2);
      // Hair around this face: within 70% of its size on every side.
      const hx0 = Math.max(0, Math.floor(bx0 - bw * 0.7));
      const hy0 = Math.max(0, Math.floor(by0 - bh * 0.7));
      const hw = Math.min(workW - hx0, Math.ceil(bw * 2.4));
      const hh = Math.min(workH - hy0, Math.ceil(bh * 2.4));
      const hairData = new Uint8Array(hw * hh);
      for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) hairData[y * hw + x] = hair[(hy0 + y) * workW + hx0 + x];
      found.push({
        kind: "face",
        x: bx0,
        y: by0,
        width: bw,
        height: bh,
        skin: { x: bx0, y: by0, width: bw, height: bh, data },
        hair: { x: hx0, y: hy0, width: hw, height: hh, data: hairData },
      });
    }
    return found;
  }

  /**
   * Where heads are close together (cheek to cheek, a child held up), which person each pixel
   * belongs to, from tapping each of those faces with the person-tap segmenter: 0 where no one
   * close was tapped, else the face's number (1, 2, …). Null when no faces are close.
   */
  async function headsOf(faces: SubjectBox[]): Promise<Int16Array | null> {
    const close = faces.map((f, i) =>
      faces.some((g, j) => {
        if (j === i) return false;
        const size = Math.max(f.width, f.height, g.width, g.height);
        return Math.hypot(f.x + f.width / 2 - (g.x + g.width / 2), f.y + f.height / 2 - (g.y + g.height / 2)) < size * HEADS_CLOSE;
      }),
    );
    if (!close.some(Boolean)) return null;
    const tap = await loadPersonTap();
    const owner = new Int16Array(workW * workH);
    const best = new Float32Array(workW * workH);
    faces.forEach((f, i) => {
      if (!close[i]) return;
      const keypoint = { x: (f.x + f.width / 2) / workW, y: (f.y + f.height / 2) / workH };
      tap.segment(canvas, { keypoint }, (r) => {
        const m = r.confidenceMasks?.[0];
        if (!m) return;
        const a = m.getAsFloat32Array();
        for (let y = 0; y < workH; y++) {
          const my = Math.min(m.height - 1, Math.floor(((y + 0.5) * m.height) / workH));
          for (let x = 0; x < workW; x++) {
            const v = a[my * m.width + Math.min(m.width - 1, Math.floor(((x + 0.5) * m.width) / workW))];
            const p = y * workW + x;
            if (v >= HEAD_SURE && v > best[p]) {
              best[p] = v;
              owner[p] = i + 1;
            }
          }
        }
      });
    });
    return owner;
  }

  /**
   * Long hair runs past the square each face's hair is looked for in, and would end in a
   * straight cut; and a face's square can take in someone else's hair. So each face's hair is
   * regrown from its own head: starting right around the face, through all the hair found
   * (on the whole person and around every face), each hair pixel going to the head it is
   * nearest to by steps through the hair.
   */
  function extendHair(faces: SubjectBox[], hairAll: Uint8Array, heads: Int16Array | null, pastHair: Uint8Array, person: Uint8Array) {
    // Hair the person-tap segmenter puts on someone else is never this head's.
    const others = (p: number, o: number) => !!heads && heads[p] !== 0 && heads[p] !== o;
    const n = workW * workH;
    const inFaceSquare = (p: number) => {
      const x = p % workW, y = (p - x) / workW;
      return faces.some((f) => f.hair && x >= f.hair.x && y >= f.hair.y && x < f.hair.x + f.hair.width && y < f.hair.y + f.hair.height);
    };
    // Hair the square looked at past someone's own found, where no face's closer look saw hair,
    // is what's beside a head (a tree trunk between two heads), not hair: it goes back to the
    // background. (Hair the person's own square found, and long hair a face's look confirms,
    // stay.)
    const faceHair = new Uint8Array(n);
    for (const f of faces) if (f.hair) paint(f.hair, faceHair);
    for (let p = 0; p < n; p++) {
      if (!pastHair[p] || faceHair[p] || !inFaceSquare(p)) continue;
      hairAll[p] = person[p] = 0;
    }
    const isHair = Uint8Array.from(hairAll);
    for (const f of faces) if (f.hair) paint(f.hair, isHair);
    const owner = new Int16Array(n);
    const reach = new Float32Array(n).fill(Infinity);
    faces.forEach((f, i) => {
      if (!f.hair) return;
      // A face box can come out too narrow (half a face); treat it as a normal face shape.
      const fw = Math.max(f.width, f.height * 0.8);
      const fx = f.x + f.width / 2 - fw / 2;
      const pad = Math.max(fw, f.height) * HAIR_SEED_PAD;
      const cx = f.x + f.width / 2;
      const cy = f.y + f.height / 2;
      // Hair grows from the top half of the head; lower down, beside a cheek, it may well be
      // someone else's (a cheek-to-cheek hug), so it's only reached by growing.
      for (let y = Math.max(0, Math.floor(f.y - pad)); y <= Math.min(workH - 1, f.y + f.height * 0.5); y++) {
        for (let x = Math.max(0, Math.floor(fx - pad)); x <= Math.min(workW - 1, fx + fw + pad); x++) {
          const p = y * workW + x;
          if (!isHair[p] || others(p, i + 1)) continue;
          const d = Math.hypot((x - cx) / fw, (y - cy) / f.height);
          if (d < reach[p]) {
            reach[p] = d;
            owner[p] = i + 1;
          }
        }
      }
    });
    // Each head's own hair color (from its seeds).
    const lab = workLab();
    const own = new Float32Array((faces.length + 1) * 4);
    for (let p = 0; p < n; p++) {
      const o = owner[p];
      if (!o) continue;
      for (let c = 0; c < 3; c++) own[o * 4 + c] += lab[p * 3 + c];
      own[o * 4 + 3]++;
    }
    for (let o = 1; o <= faces.length; o++) for (let c = 0; c < 3; c++) own[o * 4 + c] /= own[o * 4 + 3] || 1;

    // Grow outward, cheapest first: a step costs more the further its color is from the
    // head's own hair color, so where a blonde and a brunette's hair meet, the line follows
    // the color change rather than falling halfway between their heads. Hair hangs down, so a
    // sideways step (into the hair of the person standing next to you) costs more too.
    const cost = new Float64Array(n).fill(Infinity);
    const heap = new MinHeap();
    for (let p = 0; p < n; p++) {
      if (!owner[p]) continue;
      cost[p] = 0;
      heap.push(0, p);
    }
    const done = new Uint8Array(n);
    while (heap.size) {
      const [d, p] = heap.pop();
      if (done[p] || d > cost[p]) continue;
      done[p] = 1;
      const o = owner[p];
      const x = p % workW;
      for (const q of [x > 0 ? p - 1 : -1, x < workW - 1 ? p + 1 : -1, p - workW, p + workW]) {
        if (q < 0 || q >= n || done[q] || !isHair[q] || others(q, o)) continue;
        const dE = Math.hypot(lab[q * 3] - own[o * 4], lab[q * 3 + 1] - own[o * 4 + 1], lab[q * 3 + 2] - own[o * 4 + 2]);
        const step = q === p - 1 || q === p + 1 ? HAIR_SIDEWAYS : 1;
        const c = d + step * (1 + dE / HAIR_COLOR_STEP);
        if (c < cost[q]) {
          cost[q] = c;
          owner[q] = o;
          heap.push(c, q);
        }
      }
    }
    // Hair no head reached (each was kept off the others' hair) goes to the person the
    // person-tap segmenter says it's on, so it isn't left over (left-over hair would be taken
    // by a face and darken its skin color).
    if (heads) for (let p = 0; p < n; p++) if (isHair[p] && !owner[p] && heads[p] && faces[heads[p] - 1]?.hair) owner[p] = heads[p];
    faces.forEach((f, i) => {
      if (!f.hair) return;
      let x0 = workW, y0 = workH, x1 = -1, y1 = -1;
      for (let p = 0; p < n; p++) {
        if (owner[p] !== i + 1) continue;
        const x = p % workW;
        const y = (p - x) / workW;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
      if (x1 < 0) return;
      const width = x1 - x0 + 1;
      const height = y1 - y0 + 1;
      const data = new Uint8Array(width * height);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) if (owner[(y0 + y) * workW + x0 + x] === i + 1) data[y * width + x] = 1;
      }
      f.hair = { x: x0, y: y0, width, height, data };
    });
  }

  /** The photo in Lab at working size (computed once). */
  function workLab(): Float32Array {
    if (labCache) return labCache;
    const work = document.createElement("canvas");
    work.width = workW;
    work.height = workH;
    const wctx = work.getContext("2d", { willReadFrequently: true })!;
    wctx.drawImage(image, 0, 0, workW, workH);
    const rgba = wctx.getImageData(0, 0, workW, workH).data;
    labCache = new Float32Array(workW * workH * 3);
    for (let p = 0; p < workW * workH; p++) rgbToLab(rgba[p * 4], rgba[p * 4 + 1], rgba[p * 4 + 2], labCache, p * 3);
    return labCache;
  }

  /**
   * Whose clothes are whose. The people's clothes come as one area; each face claims the
   * clothes right below it (its own shirt), and the rest is grown from there, cheapest first,
   * where crossing a change in color is expensive. So where two people stand close, the line
   * between their clothes falls on the edge where one shirt ends and the next begins, not on
   * a straight cut. Faces are used rather than person boxes, which can hold two people.
   * Writes each pixel's owner (1, 2, … by face; LEFT_OVER for clothes no face reaches).
   */
  function splitClothes(faces: SubjectBox[], clothes: Uint8Array, stripBottom: (number | undefined)[] = []) {
    const n = workW * workH;
    const lab = workLab();
    const owner = new Uint8Array(n);
    const near = new Float32Array(n).fill(Infinity);
    faces.slice(0, 240).forEach((f, i) => {
      const cx = f.x + f.width / 2;
      // A narrow strip down the middle of the chest: the edges between people are left to
      // the growing, so they follow the photo rather than the strip's straight sides.
      const x0 = Math.max(0, Math.floor(cx - f.width * 0.25));
      const x1 = Math.min(workW - 1, Math.ceil(cx + f.width * 0.25));
      const y0 = Math.max(0, Math.floor(f.y + f.height * 1.2));
      // Down past the waist, so shorts or a skirt are claimed too even when someone's arm
      // around the waist cuts them off from the shirt.
      const y1 = Math.min(workH - 1, Math.ceil(stripBottom[i] ?? f.y + f.height * CLOTHES_STRIP_DEPTH));
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const p = y * workW + x;
          // The face just above wins (a baby held in front of a parent's shirt).
          const d = Math.abs(x - cx) / f.width + (y - f.y - f.height) / f.height;
          if (!clothes[p] || d >= near[p]) continue;
          near[p] = d;
          owner[p] = i + 1;
        }
      }
    });
    // Each person's own clothes color (from their strip), so two nearly white shirts, one a
    // little pink and one a little gray, each keep to their own.
    const own = new Float64Array(256 * 4);
    for (let p = 0; p < n; p++) {
      const o = owner[p];
      if (!o) continue;
      for (let c = 0; c < 3; c++) own[o * 4 + c] += lab[p * 3 + c];
      own[o * 4 + 3]++;
    }
    for (let o = 1; o < 256; o++) for (let c = 0; c < 3; c++) own[o * 4 + c] /= own[o * 4 + 3] || 1;

    const cost = new Float64Array(n).fill(Infinity);
    const heap = new MinHeap();
    for (let p = 0; p < n; p++) {
      if (!owner[p]) continue;
      cost[p] = 0;
      heap.push(0, p);
    }
    const done = new Uint8Array(n);
    while (heap.size) {
      const [d, p] = heap.pop();
      if (done[p] || d > cost[p]) continue;
      done[p] = 1;
      const o = owner[p];
      const x = p % workW;
      for (const q of [x > 0 ? p - 1 : -1, x < workW - 1 ? p + 1 : -1, p - workW, p + workW]) {
        if (q < 0 || q >= n || done[q] || !clothes[q]) continue;
        const dE = Math.sqrt(
          (lab[p * 3] - lab[q * 3]) ** 2 + (lab[p * 3 + 1] - lab[q * 3 + 1]) ** 2 + (lab[p * 3 + 2] - lab[q * 3 + 2]) ** 2,
        );
        // Light and shade change how bright a shirt looks but hardly its tint, so the tint
        // (a, b) counts most.
        const off = Math.sqrt(
          (0.3 * (lab[q * 3] - own[o * 4])) ** 2 + (lab[q * 3 + 1] - own[o * 4 + 1]) ** 2 + (lab[q * 3 + 2] - own[o * 4 + 2]) ** 2,
        );
        // A person is only so wide: clothes further to the side of their face than their
        // shoulders are more likely someone else's.
        const f = faces[o - 1];
        const side = Math.max(0, Math.abs((q % workW) - f.x - f.width / 2) / f.width - CLOTHES_REACH);
        const c = d + 1 + dE * CLOTHES_EDGE_COST + off * CLOTHES_OWN_COST + side * CLOTHES_SIDE_COST;
        if (c < cost[q]) {
          cost[q] = c;
          owner[q] = owner[p];
          heap.push(c, q);
        }
      }
    }
    for (let p = 0; p < n; p++) if (clothes[p]) clothes[p] = owner[p] || LEFT_OVER;
  }

  /**
   * The people (anything that's part of them) and, within that, their clothes, bare skin, hair
   * and what they hold (the segmenter's "others": bouquets, watches, shoes).
   */
  function cutOutPeople(model: ImageSegmenter): {
    mask: Uint8Array;
    clothes: Uint8Array;
    bodySkin: Uint8Array;
    hair: Uint8Array;
    held: Uint8Array;
    /** Hair found only in a square looked at past someone's own, never in anyone's own square. */
    pastHair: Uint8Array;
  } {
    const mask = new Uint8Array(workW * workH);
    const held = new Uint8Array(workW * workH);
    const hair = new Uint8Array(workW * workH);
    const pastHair = new Uint8Array(workW * workH);
    const ownHair = new Uint8Array(workW * workH);
    const clothes = new Uint8Array(workW * workH);
    const bodySkin = new Uint8Array(workW * workH);
    const N = SEGMENT_SIZE;
    /**
     * Segments the square (sx, sy, side) of the detection canvas and marks the people, clothes,
     * skin, hair and held things in it; with `skip`, not inside that square (already done).
     * Returns the background confidence (null if the segmenter gave none).
     */
    const segmentSquare = (
      sx: number,
      sy: number,
      side: number,
      skip?: { sx: number; sy: number; side: number },
      only?: (x: number, y: number) => boolean,
      shoes = false,
    ) => {
      crop.width = crop.height = N;
      const ctx = crop.getContext("2d")!;
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, N, N);
      drawClipped(ctx, canvas, sx, sy, side, side, 0, 0, N, N);
      const result = model.segment(crop);
      const bg = result.confidenceMasks?.[0]?.getAsFloat32Array().slice();
      const cl = result.confidenceMasks?.[CLOTHES]?.getAsFloat32Array().slice();
      const sk = result.confidenceMasks?.[BODY_SKIN]?.getAsFloat32Array().slice();
      const hr = result.confidenceMasks?.[HAIR]?.getAsFloat32Array().slice();
      const ot = result.confidenceMasks?.[OTHERS]?.getAsFloat32Array().slice();
      result.close();
      if (!bg) return null;
      const inSkip = (x: number, y: number) => {
        if (!skip) return false;
        const px = (x + 0.5) / toWork, py = (y + 0.5) / toWork;
        return px >= skip.sx && py >= skip.sy && px < skip.sx + skip.side && py < skip.sy + skip.side;
      };
      const clamp = (u: number, v: number) => Math.min(N - 1, Math.max(0, v)) * N + Math.min(N - 1, Math.max(0, u));
      const at = (u: number, v: number) => bg[clamp(u, v)];
      const clAt = (u: number, v: number) => (cl ? cl[clamp(u, v)] : 0);
      const skAt = (u: number, v: number) => (sk ? sk[clamp(u, v)] : 0);
      const hrAt = (u: number, v: number) => (hr ? hr[clamp(u, v)] : 0);
      const otAt = (u: number, v: number) => (ot ? ot[clamp(u, v)] : 0);
      const x0 = Math.max(0, Math.floor(sx * toWork));
      const y0 = Math.max(0, Math.floor(sy * toWork));
      const x1 = Math.min(workW - 1, Math.ceil((sx + side) * toWork));
      const y1 = Math.min(workH - 1, Math.ceil((sy + side) * toWork));
      for (let y = y0; y <= y1; y++) {
        const v = (((y + 0.5) / toWork - sy) / side) * N - 0.5;
        const vi = Math.floor(v);
        const fv = v - vi;
        for (let x = x0; x <= x1; x++) {
          if (inSkip(x, y) || (only && !only(x, y))) continue;
          const u = (((x + 0.5) / toWork - sx) / side) * N - 0.5;
          const ui = Math.floor(u);
          const fu = u - ui;
          const b =
            (at(ui, vi) * (1 - fu) + at(ui + 1, vi) * fu) * (1 - fv) +
            (at(ui, vi + 1) * (1 - fu) + at(ui + 1, vi + 1) * fu) * fv;
          if (shoes) {
            // Only what's not clothes, skin or hair (shoes; the segmenter is often unsure what
            // they are) is added: a dress's hem cut by the square's edge would get a straight seam.
            const lerp = (f: (u: number, v: number) => number) =>
              (f(ui, vi) * (1 - fu) + f(ui + 1, vi) * fu) * (1 - fv) + (f(ui, vi + 1) * (1 - fu) + f(ui + 1, vi + 1) * fu) * fv;
            if (b < 0.5 && lerp(clAt) < 0.5 && lerp(skAt) < 0.5 && lerp(hrAt) < 0.5) {
              mask[y * workW + x] = 1;
              if (lerp(otAt) >= HELD_SURE) held[y * workW + x] = 1;
            }
            continue;
          }
          const hv =
            (hrAt(ui, vi) * (1 - fu) + hrAt(ui + 1, vi) * fu) * (1 - fv) +
            (hrAt(ui, vi + 1) * (1 - fu) + hrAt(ui + 1, vi + 1) * fu) * fv;
          // Hair found only past the person's own square is checked again later (see extendHair).
          if (skip && hv >= 0.5) pastHair[y * workW + x] = 1;
          if (b < 0.5) mask[y * workW + x] = 1;
          const c =
            (clAt(ui, vi) * (1 - fu) + clAt(ui + 1, vi) * fu) * (1 - fv) +
            (clAt(ui, vi + 1) * (1 - fu) + clAt(ui + 1, vi + 1) * fu) * fv;
          if (c >= 0.5) clothes[y * workW + x] = 1;
          const s =
            (skAt(ui, vi) * (1 - fu) + skAt(ui + 1, vi) * fu) * (1 - fv) +
            (skAt(ui, vi + 1) * (1 - fu) + skAt(ui + 1, vi + 1) * fu) * fv;
          if (s >= 0.5) bodySkin[y * workW + x] = 1;
          if (hv >= 0.5) hair[y * workW + x] = 1;
          if (hv >= 0.5 && !skip) ownHair[y * workW + x] = 1;
          const o =
            (otAt(ui, vi) * (1 - fu) + otAt(ui + 1, vi) * fu) * (1 - fv) +
            (otAt(ui, vi + 1) * (1 - fu) + otAt(ui + 1, vi + 1) * fu) * fv;
          if (o >= HELD_SURE && c < HELD_NOT_CLOTHES) held[y * workW + x] = 1;
        }
      }
      return bg;
    };
    mainPeople.forEach((p) => {
      const side = Math.max(p.w, p.h) * 1.15;
      const sx = p.x + p.w / 2 - side / 2;
      const sy = p.y + p.h / 2 - side / 2;
      const bg = segmentSquare(sx, sy, side);
      if (!bg) return;
      // Someone the detector only partly boxed (bent over a dog, long hair hanging past) runs
      // into the edge of the square: past it they'd be drawn as background, with a straight seam
      // down them. The area just past that edge is looked at too, adding only what's out there
      // (what was found inside the square stays as it is).
      const along = (at: (i: number) => number) => {
        let c = 0;
        for (let i = 0; i < N; i++) if (bg[at(i)] < 0.5) c++;
        return c / N;
      };
      const sides: [boolean, number, number][] = [
        [sx > 0 && along((i) => i * N + 1) >= SQUARE_EDGE_SHARE, -1, 0],
        [sx + side < canvas.width && along((i) => i * N + N - 2) >= SQUARE_EDGE_SHARE, 1, 0],
        [sy > 0 && along((i) => N + i) >= SQUARE_EDGE_SHARE, 0, -1],
        [sy + side < canvas.height && along((i) => (N - 2) * N + i) >= SQUARE_EDGE_SHARE, 0, 1],
      ];
      let tallSquare = false;
      for (const [cut, dx, dy] of sides) {
        if (!cut) continue;
        const past = segmentSquare(sx + dx * side * SQUARE_SHIFT, sy + dy * side * SQUARE_SHIFT, side, { sx, sy, side });
        // Below someone's waist with no head or shoulders in view (a row of long dresses), the
        // segmenter may see no one at all: a bigger square from the same top, with the whole
        // person in it, is looked at instead.
        if (dy === 1 && past && past.filter((v) => v < 0.5).length / past.length < SQUARE_EMPTY) tallSquare = true;
      }
      // Someone cut off at the top of the photo (their head out of it, no whole face in their
      // box) may be boxed only down to what they hold, with their skirt below: their bigger
      // square is looked at too.
      const headIn = kept.some((c) => {
        const fx = c.x + c.w / 2;
        return fx >= p.x && fx <= p.x + p.w && c.y > canvas.height * TOP_CUT && c.y + c.h / 2 <= p.y + p.h * 0.6;
      });
      if (!headIn && p.y <= canvas.height * TOP_CUT && p.y + p.h < canvas.height * (1 - TOP_CUT)) tallSquare = true;
      if (tallSquare) {
        const big = side * (1 + SQUARE_SHIFT);
        segmentSquare(sx + side / 2 - big / 2, sy, big, { sx, sy, side });
      }
      // Feet are small in a square around the whole person, and shoes (gray sneakers on a gray
      // sidewalk) are often missed: a closer square around the feet adds the shoes it finds
      // there, on pixels nothing was found on yet (not what's already someone's clothes or skin).
      // (Only when their feet are in the photo: someone cut off at the bottom has none.)
      if (p.y + p.h > canvas.height * (1 - TOP_CUT)) return;
      const fside = Math.max(p.w * FEET_WIDTH, p.h * FEET_SQUARE);
      const feetTop = (p.y + p.h * (1 - FEET_ZONE)) * toWork;
      segmentSquare(p.x + p.w / 2 - fside / 2, p.y + p.h - fside * (1 - FEET_BELOW), fside, undefined, (x, y) => {
        const q = y * workW + x;
        return y >= feetTop && !clothes[q] && !bodySkin[q] && !hair[q] && !held[q];
      }, true);
    });
    // A child held in someone's arms is "held" in their crop but clothes in the child's own:
    // clothes win.
    for (let p = 0; p < held.length; p++) if (clothes[p] || bodySkin[p] || hair[p]) held[p] = 0;
    for (let p = 0; p < pastHair.length; p++) if (ownHair[p]) pastHair[p] = 0;
    return { mask, clothes, bodySkin, hair, held, pastHair };
  }
}

/** Orders a closed loop given as unordered connections into a list of landmark indices. */
function chain(conns: { start: number; end: number }[]): number[] {
  const next = new Map<number, number>();
  for (const c of conns) next.set(c.start, c.end);
  const first = conns[0].start;
  const out = [first];
  for (let i = next.get(first); i !== undefined && i !== first && out.length <= conns.length; i = next.get(i)) {
    out.push(i);
  }
  return out;
}

/**
 * Keeps only the blob of 1s nearest (cx, cy) and fills its holes (eyes, mouth, a stray curl).
 * Returns false if there is no blob. Works in place on a size x size grid.
 */
function cleanBlob(data: Uint8Array, size: number, cx: number, cy: number): boolean {
  const n = size * size;
  let seed = -1;
  let best = Infinity;
  for (let p = 0; p < n; p++) {
    if (!data[p]) continue;
    const d = ((p % size) - cx) ** 2 + (Math.floor(p / size) - cy) ** 2;
    if (d < best) {
      best = d;
      seed = p;
    }
  }
  if (seed === -1) return false;

  const flood = (start: number[], match: (p: number) => boolean) => {
    const seen = new Uint8Array(n);
    const stack = start.filter(match);
    for (const p of stack) seen[p] = 1;
    while (stack.length) {
      const p = stack.pop()!;
      const x = p % size;
      for (const q of [x > 0 ? p - 1 : -1, x < size - 1 ? p + 1 : -1, p - size, p + size]) {
        if (q < 0 || q >= n || seen[q] || !match(q)) continue;
        seen[q] = 1;
        stack.push(q);
      }
    }
    return seen;
  };

  const blob = flood([seed], (p) => data[p] === 1);
  // Everything not reachable from the border without crossing the blob is a hole.
  const border: number[] = [];
  for (let i = 0; i < size; i++) border.push(i, n - 1 - i, i * size, i * size + size - 1);
  const outside = flood(border, (p) => !blob[p]);
  for (let p = 0; p < n; p++) data[p] = outside[p] ? 0 : 1;
  return true;
}

/** Min-heap of (priority, id) pairs. */
class MinHeap {
  private pri: number[] = [];
  private ids: number[] = [];
  get size() {
    return this.ids.length;
  }
  push(p: number, id: number) {
    const { pri, ids } = this;
    let i = ids.length;
    pri.push(p);
    ids.push(id);
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (pri[up] <= p) break;
      pri[i] = pri[up];
      ids[i] = ids[up];
      i = up;
    }
    pri[i] = p;
    ids[i] = id;
  }
  pop(): [number, number] {
    const { pri, ids } = this;
    const top: [number, number] = [pri[0], ids[0]];
    const p = pri.pop()!;
    const id = ids.pop()!;
    if (ids.length) {
      let i = 0;
      for (;;) {
        let m = i * 2 + 1;
        if (m >= ids.length) break;
        if (m + 1 < ids.length && pri[m + 1] < pri[m]) m++;
        if (pri[m] >= p) break;
        pri[i] = pri[m];
        ids[i] = ids[m];
        i = m;
      }
      pri[i] = p;
      ids[i] = id;
    }
    return top;
  }
}
