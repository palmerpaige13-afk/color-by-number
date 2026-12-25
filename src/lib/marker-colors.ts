import { labDist2, rgbToLab } from "@/lib/pipeline/color";
import type { RGB } from "@/lib/pipeline";
import type { Page } from "@/lib/page";

/** The 60 Deli marker swatches, sampled from the chart the user supplied. */
export const DELI_MARKERS: { code: string; rgb: RGB }[] = [
  { code: "1", rgb: [126, 52, 67] },
  { code: "4", rgb: [190, 40, 69] },
  { code: "6", rgb: [222, 104, 165] },
  { code: "11", rgb: [208, 65, 65] },
  { code: "14", rgb: [222, 94, 59] },
  { code: "15", rgb: [193, 55, 79] },
  { code: "17", rgb: [231, 174, 206] },
  { code: "21", rgb: [209, 135, 73] },
  { code: "22", rgb: [230, 107, 55] },
  { code: "23", rgb: [243, 150, 46] },
  { code: "24", rgb: [252, 204, 41] },
  { code: "25", rgb: [231, 185, 148] },
  { code: "31", rgb: [217, 143, 50] },
  { code: "33", rgb: [228, 181, 57] },
  { code: "35", rgb: [246, 223, 83] },
  { code: "36", rgb: [254, 219, 153] },
  { code: "37", rgb: [241, 213, 80] },
  { code: "42", rgb: [116, 119, 65] },
  { code: "44", rgb: [234, 197, 31] },
  { code: "46", rgb: [94, 164, 98] },
  { code: "47", rgb: [97, 183, 76] },
  { code: "48", rgb: [152, 180, 67] },
  { code: "49", rgb: [229, 222, 150] },
  { code: "52", rgb: [42, 131, 102] },
  { code: "53", rgb: [24, 127, 125] },
  { code: "55", rgb: [39, 151, 113] },
  { code: "59", rgb: [156, 208, 160] },
  { code: "61", rgb: [23, 137, 150] },
  { code: "63", rgb: [19, 169, 207] },
  { code: "66", rgb: [38, 186, 216] },
  { code: "69", rgb: [34, 78, 123] },
  { code: "70", rgb: [31, 119, 182] },
  { code: "72", rgb: [41, 87, 165] },
  { code: "74", rgb: [83, 138, 201] },
  { code: "76", rgb: [166, 207, 239] },
  { code: "81", rgb: [162, 67, 148] },
  { code: "87", rgb: [177, 76, 154] },
  { code: "89", rgb: [221, 116, 174] },
  { code: "91", rgb: [144, 91, 75] },
  { code: "95", rgb: [145, 99, 77] },
  { code: "97", rgb: [195, 138, 109] },
  { code: "98", rgb: [104, 65, 58] },
  { code: "104", rgb: [203, 171, 97] },
  { code: "147", rgb: [223, 180, 208] },
  { code: "163", rgb: [231, 236, 206] },
  { code: "169", rgb: [220, 207, 152] },
  { code: "172", rgb: [250, 247, 216] },
  { code: "175", rgb: [197, 214, 169] },
  { code: "183", rgb: [176, 211, 233] },
  { code: "BG1", rgb: [226, 234, 236] },
  { code: "BG9", rgb: [67, 103, 127] },
  { code: "GG3", rgb: [195, 204, 213] },
  { code: "CG5", rgb: [145, 152, 168] },
  { code: "CG9", rgb: [43, 52, 57] },
  { code: "WG3", rgb: [212, 201, 205] },
  { code: "WG8", rgb: [104, 104, 104] },
  { code: "120", rgb: [33, 22, 20] },
  { code: "121", rgb: [235, 112, 133] },
  { code: "123", rgb: [223, 228, 72] },
  { code: "125", rgb: [206, 108, 165] },
];

const markerLabs = DELI_MARKERS.map(({ rgb }) => {
  const lab = new Float32Array(3);
  rgbToLab(rgb[0], rgb[1], rgb[2], lab, 0);
  return lab;
});

export function closestDeliMarker(rgb: RGB): { code: string; rgb: RGB; lab: Float32Array } {
  const lab = new Float32Array(3);
  rgbToLab(rgb[0], rgb[1], rgb[2], lab, 0);
  let closest = 0;
  let distance = Infinity;
  markerLabs.forEach((candidate, i) => {
    const next = labDist2(lab, 0, candidate, 0);
    if (next < distance) {
      closest = i;
      distance = next;
    }
  });
  return { ...DELI_MARKERS[closest], lab: markerLabs[closest] };
}

/** Recolors a page with the closest Deli swatches and merges key entries using the same marker. */
export function matchPageToDeliMarkers(page: Page): Page {
  const byMarker = new Map<string, { n: number; rgb: RGB; markerCode: string }>();
  const oldToNew = new Map<number, number>();
  for (const key of page.key) {
    const marker = closestDeliMarker(key.rgb);
    let entry = byMarker.get(marker.code);
    if (!entry) {
      entry = { n: byMarker.size + 1, rgb: marker.rgb, markerCode: marker.code };
      byMarker.set(marker.code, entry);
    }
    oldToNew.set(key.n, entry.n);
  }
  return {
    ...page,
    key: [...byMarker.values()],
    numbers: page.numbers.map((layer) => Uint8Array.from(layer, (n) => n ? (oldToNew.get(n) ?? n) : 0)),
    patternOverlay: page.patternOverlay ? {
      ...page.patternOverlay,
      colorNumbers: page.patternOverlay.colorNumbers.map((n) => oldToNew.get(n) ?? n) as [number, number],
    } : undefined,
    answers: page.answers ? [...byMarker.values()].map(({ n }) => page.answers?.[page.key.findIndex((key) => oldToNew.get(key.n) === n)] ?? n) : undefined,
  };
}
