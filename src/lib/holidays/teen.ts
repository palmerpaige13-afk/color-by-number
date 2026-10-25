// The hardest ready-made pages, for ages 10 and up (ten a holiday, with multiplication by
// fractions or decimals): busier than the pages for ages 7–9, with more and smaller shapes
// (mosaics, stained glass, rows of little things), drawn the same way (see halloween/designs.ts).

import { C, INK, eye, flower, line, star, type HalloweenDesign } from "@/lib/halloween/designs";
import { flakes, glass, maple, penguin, petals, present, pumpkin, quilt, scales, sunburst, window4 } from "@/lib/holidays/older";

const f = (n: number) => n.toFixed(1);

/**
 * Hexagon mosaic over the whole picture, three colors so touching hexagons always differ
 * (odd rows shifted right; colored by axial q − r).
 */
function hexes(r: number, colors: [string, string, string]) {
  const out: string[] = [];
  const w = Math.sqrt(3) * r;
  for (let row = 0, y = 0; y < 400 + r; row++, y += r * 1.5) {
    for (let col = 0, x = row % 2 ? w / 2 : 0; x < 400 + w; col++, x += w) {
      const pts = Array.from({ length: 6 }, (_, i) => {
        const a = Math.PI / 6 + (i * Math.PI) / 3;
        return `${f(x + r * Math.cos(a))},${f(y + r * Math.sin(a))}`;
      });
      out.push(`<polygon points="${pts.join(" ")}" fill="${colors[(((col - (row - (row & 1)) / 2 - row) % 3) + 3) % 3]}"/>`);
    }
  }
  return out.join("");
}

/** Triangle mosaic: rows of up and down triangles, colors by turn. */
function triangles(s: number, colors: string[]) {
  const out: string[] = [];
  const h = (s * Math.sqrt(3)) / 2;
  for (let row = 0; row * h < 400; row++) {
    const y0 = row * h, y1 = y0 + h;
    for (let i = -1; i * (s / 2) < 400 + s; i++) {
      const x = (i * s) / 2 + (row % 2 ? s / 2 : 0);
      const up = i % 2 === 0;
      const d = up ? `M${f(x)} ${f(y1)} L${f(x + s / 2)} ${f(y0)} L${f(x + s)} ${f(y1)} Z` : `M${f(x)} ${f(y0)} L${f(x + s)} ${f(y0)} L${f(x + s / 2)} ${f(y1)} Z`;
      out.push(`<path d="${d}" fill="${colors[(((i + row) % colors.length) + colors.length) % colors.length]}"/>`);
    }
  }
  return out.join("");
}

/** Diamonds (argyle): a diagonal grid of squares, colors by turn. */
function diamonds(s: number, colors: string[]) {
  const out: string[] = [];
  for (let r = -1; r * (s / 2) < 400 + s; r++) {
    for (let c = -1; c * s < 400 + s; c++) {
      const cx = c * s + (r % 2 ? s / 2 : 0), cy = (r * s) / 2;
      out.push(`<path d="M${f(cx)} ${f(cy - s / 2)} L${f(cx + s / 2)} ${f(cy)} L${f(cx)} ${f(cy + s / 2)} L${f(cx - s / 2)} ${f(cy)} Z" fill="${colors[(((c + r) % colors.length) + colors.length) % colors.length]}"/>`);
    }
  }
  return out.join("");
}

/** A leaf: a pointed oval turned by `deg`. */
function leaf(cx: number, cy: number, len: number, deg: number, fill: string) {
  const w = len * 0.42;
  return `<path transform="translate(${cx} ${cy}) rotate(${deg})" d="M0 ${f(-len / 2)} Q${f(w)} 0 0 ${f(len / 2)} Q${f(-w)} 0 0 ${f(-len / 2)} Z" fill="${fill}"/>`;
}

/** A bat in flight, `s` its size. */
function bat(cx: number, cy: number, s: number, fill: string) {
  return `<path transform="translate(${cx} ${cy}) scale(${s})" d="M0 -6 L6 -12 L8 -4 Q20 -14 34 -8 Q26 -2 28 8 Q18 2 10 8 L0 4 L-10 8 Q-18 2 -28 8 Q-26 -2 -34 -8 Q-20 -14 -8 -4 L-6 -12 Z" fill="${fill}"/>`;
}

/** A round ornament with a cap and a band across it. */
function ornament(cx: number, cy: number, r: number, ball: string, band: string) {
  return (
    `<rect x="${f(cx - r * 0.3)}" y="${f(cy - r - 10)}" width="${f(r * 0.6)}" height="12" rx="3" fill="${C.gold}"/>` +
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${ball}"/>` +
    `<path d="M${f(cx - r)} ${f(cy - r * 0.22)} L${f(cx + r)} ${f(cy - r * 0.22)} L${f(cx + r * 0.97)} ${f(cy + r * 0.22)} L${f(cx - r * 0.97)} ${f(cy + r * 0.22)} Z" fill="${band}"/>`
  );
}

/** A little house: walls, roof and a lit window. */
function house(x: number, base: number, w: number, h: number, wall: string, roof: string, glow: string) {
  return (
    `<rect x="${x}" y="${base - h}" width="${w}" height="${h}" fill="${wall}"/>` +
    `<path d="M${x - 8} ${base - h} L${x + w / 2} ${base - h - w * 0.6} L${x + w + 8} ${base - h} Z" fill="${roof}"/>` +
    `<rect x="${f(x + w * 0.3)}" y="${f(base - h * 0.75)}" width="${f(w * 0.4)}" height="${f(h * 0.35)}" fill="${glow}"/>`
  );
}

/** A tree of stacked triangles. */
function pine(cx: number, base: number, s: number, colors: string[]) {
  return (
    `<rect x="${f(cx - 6 * s)}" y="${f(base - 20 * s)}" width="${f(12 * s)}" height="${f(20 * s)}" fill="${C.brown}"/>` +
    colors.map((c, i) => {
      const top = base - 20 * s - (i + 1) * 34 * s, w = (60 - i * 12) * s;
      return `<path d="M${f(cx - w / 2)} ${f(top + 44 * s)} L${cx} ${f(top)} L${f(cx + w / 2)} ${f(top + 44 * s)} Z" fill="${c}"/>`;
    }).join("")
  );
}

/** A sunflower: a ring of petals around a seed center. */
function sunflower(cx: number, cy: number, r: number) {
  return `${petals(cx, cy, 12, r, r * 0.28, r * 0.5, [C.yellow, C.gold])}<circle cx="${cx}" cy="${cy}" r="${f(r * 0.7)}" fill="${C.brown}"/>`;
}

export const HALLOWEEN_TEEN: HalloweenDesign[] = [
  {
    id: "ht-mosaic-pumpkin",
    title: "Mosaic Pumpkin",
    shapes: `
      ${hexes(26, [C.navy, C.darkPurple, C.blue])}
      <rect x="186" y="70" width="28" height="46" rx="6" fill="${C.brown}"/>
      ${leaf(250, 92, 60, 60, C.green)}${leaf(150, 96, 50, -60, C.darkGreen)}
      <ellipse cx="110" cy="240" rx="70" ry="120" fill="${C.darkOrange}"/>
      <ellipse cx="290" cy="240" rx="70" ry="120" fill="${C.darkOrange}"/>
      <ellipse cx="150" cy="240" rx="60" ry="128" fill="${C.orange}"/>
      <ellipse cx="250" cy="240" rx="60" ry="128" fill="${C.orange}"/>
      <ellipse cx="200" cy="240" rx="46" ry="132" fill="${C.gold}"/>
      ${[160, 200, 240, 280, 320].map((y, i) => `<rect x="182" y="${y - 8}" width="36" height="16" rx="6" fill="${i % 2 ? C.yellow : C.peach}"/>`).join("")}
      <path d="M0 370 Q200 350 400 370 L400 400 L0 400 Z" fill="${C.darkGreen}"/>`,
    ink: "",
  },
  {
    id: "ht-rose-window",
    title: "Bat Rose Window",
    shapes: `
      <rect width="400" height="400" fill="${C.slate}"/>
      ${glass(200, 200, [40, 80, 120, 160, 196], 14, [C.purple, C.orange, C.teal, C.magenta, C.gold])}
      <circle cx="200" cy="200" r="22" fill="${C.yellow}"/>
      ${bat(200, 200, 1.1, C.navy)}
      ${[[90, 90], [310, 90], [90, 310], [310, 310]].map(([x, y]) => bat(x, y, 0.8, C.darkPurple)).join("")}`,
    ink: `${eye(196, 196, 2.5)}${eye(204, 196, 2.5)}`,
  },
  {
    id: "ht-village",
    title: "Haunted Village",
    shapes: `
      ${sunburst(300, 90, 22, [C.navy, C.darkPurple])}
      <circle cx="300" cy="90" r="50" fill="${C.yellow}"/>
      <circle cx="284" cy="78" r="10" fill="${C.gold}"/><circle cx="316" cy="104" r="8" fill="${C.gold}"/>
      <path d="M0 220 Q100 190 200 220 Q300 190 400 220 L400 400 L0 400 Z" fill="${C.darkGreen}"/>
      ${house(20, 270, 60, 60, C.purple, C.navy, C.yellow)}${house(110, 262, 54, 70, C.maroon, C.slate, C.gold)}
      ${house(200, 274, 70, 56, C.slate, C.maroon, C.yellow)}${house(300, 266, 60, 66, C.purple, C.navy, C.gold)}
      <path d="M0 300 Q200 270 400 300 L400 400 L0 400 Z" fill="${C.green}"/>
      ${house(40, 360, 64, 50, C.brown, C.darkPurple, C.yellow)}${house(160, 368, 80, 60, C.purple, C.maroon, C.gold)}${house(290, 362, 64, 52, C.maroon, C.navy, C.yellow)}
      ${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((i) => `<path d="M${4 + i * 31} 400 L${4 + i * 31} 376 L${14 + i * 31} 366 L${24 + i * 31} 376 L${24 + i * 31} 400 Z" fill="${i % 2 ? C.ghost : C.gray}"/>`).join("")}
      ${pumpkin(130, 350, 18, 12, C.orange, C.gold)}${pumpkin(270, 352, 18, 12, C.darkOrange, C.orange)}
      ${star(40, 40, 10, C.yellow)}${star(170, 30, 8, C.yellow)}${star(230, 60, 8, C.yellow)}${star(380, 150, 9, C.yellow)}
      ${bat(120, 80, 0.8, C.slate)}${bat(200, 130, 0.7, C.slate)}${bat(60, 150, 0.6, C.slate)}`,
    ink: "",
  },
  {
    id: "ht-owl-mandala",
    title: "Owl Mandala",
    shapes: `
      <rect width="400" height="400" fill="${C.navy}"/>
      ${glass(200, 200, [120, 160, 200, 290], 18, [C.teal, C.purple, C.gold, C.blue])}
      ${petals(200, 200, 16, 112, 12, 20, [C.orange, C.darkOrange])}
      <path d="M150 140 L140 90 L180 120 Z M250 140 L260 90 L220 120 Z" fill="${C.brown}"/>
      <ellipse cx="200" cy="210" rx="78" ry="92" fill="${C.brown}"/>
      <defs><clipPath id="tb"><ellipse cx="200" cy="244" rx="48" ry="56"/></clipPath></defs>
      <g clip-path="url(#tb)">${scales(150, 188, 100, 120, 13, [C.tan, C.cream, C.peach])}</g>
      ${petals(170, 180, 10, 28, 7, 11, [C.gold, C.yellow])}${petals(230, 180, 10, 28, 7, 11, [C.yellow, C.gold])}
      <circle cx="170" cy="180" r="20" fill="${C.cream}"/><circle cx="230" cy="180" r="20" fill="${C.cream}"/>
      <path d="M190 200 L210 200 L200 220 Z" fill="${C.orange}"/>`,
    ink: `${eye(170, 182, 9)}${eye(230, 182, 9)}`,
  },
  {
    id: "ht-potions",
    title: "Potion Shelf",
    shapes: `
      ${quilt(40, [C.darkPurple, C.purple, C.purple, C.darkPurple])}
      ${[130, 250, 370].map((y) => `<rect x="10" y="${y}" width="380" height="16" fill="${C.brown}"/>`).join("")}
      ${[[50, 130, C.green, C.lime], [120, 130, C.red, C.pink], [190, 130, C.blue, C.sky], [260, 130, C.orange, C.yellow], [330, 130, C.teal, C.mint],
        [60, 250, C.magenta, C.pink], [140, 250, C.gold, C.yellow], [220, 250, C.lime, C.green], [300, 250, C.purple, C.lilac],
        [70, 370, C.red, C.orange], [160, 370, C.teal, C.sky], [250, 370, C.blue, C.lilac], [330, 370, C.green, C.mint]].map(([x, base, a, b], i) => {
        const bx = +x, by = +base, wide = i % 3 === 0;
        return wide
          ? `<rect x="${bx - 8}" y="${by - 96}" width="16" height="18" fill="${C.tan}"/><circle cx="${bx}" cy="${by - 40}" r="38" fill="${C.ghost}"/><path d="M${bx - 36} ${by - 34} Q${bx} ${by - 50} ${bx + 36} ${by - 34} A38 38 0 0 1 ${bx - 36} ${by - 34} Z" fill="${a}"/><circle cx="${bx - 10}" cy="${by - 22}" r="7" fill="${b}"/>`
          : `<rect x="${bx - 7}" y="${by - 100}" width="14" height="16" fill="${C.tan}"/><path d="M${bx - 10} ${by - 84} L${bx + 10} ${by - 84} L${bx + 28} ${by - 30} Q${bx + 30} ${by} ${bx} ${by} Q${bx - 30} ${by} ${bx - 28} ${by - 30} Z" fill="${C.ghost}"/><path d="M${bx - 24} ${by - 40} L${bx + 24} ${by - 40} L${bx + 27} ${by - 26} Q${bx + 28} ${by - 4} ${bx} ${by - 4} Q${bx - 28} ${by - 4} ${bx - 27} ${by - 26} Z" fill="${a}"/><rect x="${bx - 14}" y="${by - 66}" width="28" height="16" fill="${b}"/>`;
      }).join("")}`,
    ink: "",
  },
  {
    id: "ht-candy-corn",
    title: "Candy Corn Quilt",
    shapes: `
      ${triangles(50, [C.orange, C.yellow, C.cream, C.purple, C.lilac])}
      <circle cx="200" cy="200" r="100" fill="${C.darkPurple}"/>
      <path d="M200 116 L262 270 Q200 292 138 270 Z" fill="${C.cream}"/>
      <path d="M176 176 L224 176 L246 230 L154 230 Z" fill="${C.orange}"/>
      <path d="M154 230 L246 230 L262 270 Q200 292 138 270 Z" fill="${C.yellow}"/>`,
    ink: `${eye(186, 210, 5)}${eye(214, 210, 5)}${line("M192 226 Q200 232 208 226", 3)}`,
  },
  {
    id: "ht-spider-glass",
    title: "Spider Kaleidoscope",
    shapes: `
      ${glass(200, 200, [60, 92, 124, 156, 188, 220, 300], 18, [C.lime, C.purple, C.orange, C.navy, C.teal])}
      <circle cx="200" cy="200" r="54" fill="${C.ghost}"/>
      <circle cx="200" cy="214" r="26" fill="${C.slate}"/><circle cx="200" cy="182" r="16" fill="${C.slate}"/>
      <circle cx="192" cy="220" r="6" fill="${C.red}"/><circle cx="208" cy="210" r="5" fill="${C.red}"/>`,
    ink: `${eye(195, 180, 3)}${eye(205, 180, 3)}${line("M178 206 Q160 194 152 210 M176 218 Q158 220 152 236 M222 206 Q240 194 248 210 M224 218 Q242 220 248 236", 4)}`,
  },
  {
    id: "ht-cat-moon",
    title: "Black Cat Moonrise",
    shapes: `
      ${sunburst(200, 170, 30, [C.purple, C.darkPurple, C.magenta])}
      <circle cx="200" cy="170" r="110" fill="${C.yellow}"/>
      ${petals(200, 170, 18, 120, 10, 16, [C.gold, C.orange])}
      <path d="M200 340 Q130 340 138 270 Q142 228 172 214 L162 168 L186 190 Q200 186 214 190 L238 168 L228 214 Q258 228 262 270 Q270 340 200 340 Z" fill="${C.slate}"/>
      <path d="M258 320 Q320 314 312 262 Q308 236 330 226" fill="none" stroke="${C.slate}" stroke-width="16" stroke-linecap="round"/>
      <ellipse cx="184" cy="222" rx="9" ry="9" fill="${C.lime}"/><ellipse cx="216" cy="222" rx="9" ry="9" fill="${C.lime}"/>
      <path d="M0 340 L400 340 L400 400 L0 400 Z" fill="${C.darkGreen}"/>
      ${pumpkin(60, 370, 32, 20, C.orange, C.gold)}${pumpkin(140, 376, 26, 16, C.darkOrange, C.orange)}${pumpkin(260, 376, 26, 16, C.gold, C.yellow)}${pumpkin(340, 370, 32, 20, C.orange, C.peach)}`,
    ink: `<ellipse cx="184" cy="222" rx="3" ry="7" fill="${INK}"/><ellipse cx="216" cy="222" rx="3" ry="7" fill="${INK}"/><path d="M196 236 L204 236 L200 242 Z" fill="${INK}"/>`,
  },
  {
    id: "ht-lanterns",
    title: "Lantern Festival",
    shapes: `
      <rect width="400" height="400" fill="${C.navy}"/>
      ${diamonds(44, [C.navy, C.darkPurple])}
      ${[[60, 90], [150, 70], [250, 90], [340, 70], [100, 210], [200, 190], [300, 210], [60, 330], [150, 320], [250, 330], [340, 320]].map(([x, y], i) => {
        const a = [C.orange, C.red, C.gold, C.magenta][i % 4], b = [C.yellow, C.peach, C.cream, C.pink][i % 4];
        return `<rect x="${x - 10}" y="${y - 46}" width="20" height="10" fill="${C.slate}"/><ellipse cx="${x}" cy="${y}" rx="34" ry="38" fill="${a}"/><ellipse cx="${x}" cy="${y}" rx="16" ry="38" fill="${b}"/><rect x="${x - 10}" y="${y + 34}" width="20" height="10" fill="${C.slate}"/>`;
      }).join("")}`,
    ink: "",
  },
  {
    id: "ht-graveyard",
    title: "Graveyard Gate",
    shapes: `
      ${sunburst(200, 0, 26, [C.darkPurple, C.purple])}
      <circle cx="320" cy="70" r="40" fill="${C.ghost}"/>
      <path d="M0 260 Q200 220 400 260 L400 400 L0 400 Z" fill="${C.darkGreen}"/>
      <defs><clipPath id="hill"><path d="M0 300 Q200 270 400 300 L400 400 L0 400 Z"/></clipPath></defs>
      <g clip-path="url(#hill)">${scales(0, 290, 400, 110, 22, [C.green, C.darkGreen, C.lime])}</g>
      ${[[40, 260], [110, 250], [290, 250], [360, 260]].map(([x, y], i) => `<path d="M${x - 24} ${y + 40} L${x - 24} ${y} Q${x} ${y - 30} ${x + 24} ${y} L${x + 24} ${y + 40} Z" fill="${i % 2 ? C.gray : C.ghost}"/>`).join("")}
      ${[0, 1, 2, 3, 4, 5, 6].map((i) => `<rect x="${136 + i * 20}" y="${130 - (i === 3 ? 30 : Math.abs(3 - i) * -0)}" width="10" height="${i === 3 ? 200 : 170}" fill="${C.slate}"/>`).join("")}
      <rect x="126" y="170" width="150" height="12" fill="${C.slate}"/><rect x="126" y="260" width="150" height="12" fill="${C.slate}"/>
      ${pumpkin(70, 360, 26, 16, C.orange, C.gold)}${pumpkin(330, 364, 26, 16, C.darkOrange, C.orange)}
      ${bat(80, 80, 0.8, C.navy)}${bat(220, 70, 0.7, C.navy)}`,
    ink: "",
  },
];

export const THANKSGIVING_TEEN: HalloweenDesign[] = [
  {
    id: "tt-turkey-fan",
    title: "Turkey Fan",
    shapes: `
      ${hexes(24, [C.cream, C.peach, C.tan])}
      ${petals(200, 230, 22, 150, 16, 34, [C.red, C.orange, C.gold, C.brown])}
      ${petals(200, 230, 18, 112, 13, 26, [C.yellow, C.darkOrange, C.maroon])}
      ${petals(200, 230, 14, 78, 11, 20, [C.gold, C.red])}
      <ellipse cx="200" cy="270" rx="58" ry="66" fill="${C.brown}"/>
      <circle cx="200" cy="196" r="38" fill="${C.tan}"/>
      <path d="M194 206 L206 206 L200 224 Z" fill="${C.orange}"/>
      <path d="M204 214 Q214 232 204 244 Q196 230 204 214 Z" fill="${C.red}"/>
      <ellipse cx="180" cy="340" rx="14" ry="8" fill="${C.orange}"/><ellipse cx="220" cy="340" rx="14" ry="8" fill="${C.orange}"/>`,
    ink: `${eye(186, 190, 6)}${eye(214, 190, 6)}`,
  },
  {
    id: "tt-leaf-mosaic",
    title: "Leaf Mosaic",
    shapes: `
      ${triangles(46, [C.gold, C.orange, C.cream, C.peach])}
      ${[[80, 80, 20], [200, 70, -10], [320, 80, 30], [130, 190, -30], [270, 190, 15], [70, 300, 40], [200, 300, -20], [330, 300, 10]].map(([x, y, d], i) => maple(x, y, 1.5, d, [C.red, C.darkOrange, C.maroon, C.brown][i % 4])).join("")}
      ${flower(200, 190, 20, C.yellow, C.brown)}`,
    ink: "",
  },
  {
    id: "tt-forest",
    title: "Autumn Forest",
    shapes: `
      ${sunburst(200, 360, 24, [C.peach, C.cream])}
      <circle cx="200" cy="330" r="60" fill="${C.yellow}"/>
      ${[[50, 300, 70, [C.red, C.orange, C.gold]], [150, 280, 80, [C.gold, C.darkOrange, C.red]], [260, 290, 76, [C.orange, C.maroon, C.gold]], [350, 300, 66, [C.maroon, C.red, C.orange]]].map(([x, y, r, cs]) => `<rect x="${+x - 9}" y="${y}" width="18" height="${400 - +y}" fill="${C.brown}"/><defs><clipPath id="c${x}"><circle cx="${x}" cy="${+y - +r * 0.6}" r="${r}"/></clipPath></defs><g clip-path="url(#c${x})">${scales(+x - +r, +y - +r * 1.6, +r * 2, +r * 2, 16, cs as string[])}</g>`).join("")}
      <path d="M0 360 Q200 340 400 360 L400 400 L0 400 Z" fill="${C.darkGreen}"/>
      ${[40, 120, 200, 280, 360].map((x, i) => maple(x, 380, 0.6, i * 25, [C.red, C.gold, C.orange][i % 3])).join("")}`,
    ink: "",
  },
  {
    id: "tt-pie-quilt",
    title: "Pie Quilt",
    shapes: `
      ${quilt(40, [C.peach, C.cream, C.tan, C.cream])}
      ${[[100, 110, C.orange], [300, 110, C.maroon], [100, 290, C.gold], [300, 290, C.brown]].map(([x, y, filling]) => `
        <circle cx="${x}" cy="${y}" r="76" fill="${C.tan}"/>
        ${petals(+x, +y, 16, 68, 9, 12, [C.gold, C.tan])}
        <circle cx="${x}" cy="${y}" r="56" fill="${filling}"/>
        <path d="M${x} ${y} L${+x + 56} ${y} A56 56 0 0 1 ${+x + 28} ${+y + 48} Z" fill="${C.cream}"/>`).join("")}
      ${flower(200, 200, 22, C.red, C.yellow)}`,
    ink: "",
  },
  {
    id: "tt-corn",
    title: "Corn Bundle",
    shapes: `
      ${diamonds(40, [C.cream, C.peach, C.tan])}
      ${[[120, -16, C.gold], [200, 0, C.yellow], [280, 16, C.orange]].map(([x, d, kernel]) => `
        <g transform="rotate(${d} ${x} 320)">
          <ellipse cx="${x}" cy="190" rx="30" ry="110" fill="${C.cream}"/>
          ${[0, 1, 2, 3, 4, 5, 6].map((r) => [-1, 0, 1].map((c) => `<ellipse cx="${+x + c * 17}" cy="${110 + r * 24 + (c === 0 ? 12 : 0)}" rx="8" ry="11" fill="${(r + c + 3) % 2 ? kernel : C.cream}"/>`).join("")).join("")}
          <path d="M${+x - 44} 320 Q${+x - 58} 250 ${+x - 20} 200 Q${+x - 14} 260 ${+x - 2} 320 Z" fill="${C.green}"/>
          <path d="M${+x + 44} 320 Q${+x + 58} 250 ${+x + 20} 200 Q${+x + 14} 260 ${+x + 2} 320 Z" fill="${C.darkGreen}"/>
        </g>`).join("")}
      <rect x="140" y="300" width="120" height="26" rx="10" fill="${C.red}"/>`,
    ink: "",
  },
  {
    id: "tt-mayflower",
    title: "Mayflower Voyage",
    shapes: `
      ${sunburst(320, 80, 20, [C.sky, C.mint])}
      <circle cx="320" cy="80" r="40" fill="${C.yellow}"/>
      <path d="M80 250 L320 250 L290 300 L110 300 Z" fill="${C.brown}"/>
      <rect x="110" y="250" width="180" height="14" fill="${C.gold}"/>
      ${[[150, 100, 140], [220, 80, 160], [280, 130, 110]].map(([x, top, h]) => `<rect x="${x - 4}" y="${top}" width="8" height="${h + 20}" fill="${C.brown}"/><path d="M${x - 36} ${+top + 10} Q${x} ${+top - 4} ${x + 36} ${+top + 10} L${x + 30} ${+top + +h * 0.5} Q${x} ${+top + +h * 0.4} ${x - 30} ${+top + +h * 0.5} Z" fill="${C.cream}"/><path d="M${x - 30} ${+top + +h * 0.56} Q${x} ${+top + +h * 0.46} ${x + 30} ${+top + +h * 0.56} L${x + 26} ${+top + +h * 0.95} Q${x} ${+top + +h * 0.85} ${x - 26} ${+top + +h * 0.95} Z" fill="${C.ghost}"/>`).join("")}
      <path d="M220 70 L250 78 L220 86 Z" fill="${C.red}"/>
      <defs><clipPath id="sea"><rect x="0" y="290" width="400" height="110"/></clipPath></defs>
      <g clip-path="url(#sea)">${scales(0, 290, 400, 110, 20, [C.blue, C.teal, C.sky])}</g>`,
    ink: "",
  },
  {
    id: "tt-leaf-mandala",
    title: "Leaf Mandala",
    shapes: `
      <rect width="400" height="400" fill="${C.cream}"/>
      ${glass(200, 200, [190, 290], 24, [C.peach, C.tan, C.cream])}
      ${Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * 2 * Math.PI; return maple(200 + 140 * Math.cos(a), 200 + 140 * Math.sin(a), 1.1, (a * 180) / Math.PI + 90, [C.red, C.orange, C.gold][i % 3]); }).join("")}
      ${Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * 2 * Math.PI + 0.3; return leaf(200 + 84 * Math.cos(a), 200 + 84 * Math.sin(a), 44, (a * 180) / Math.PI + 90, [C.green, C.darkGreen][i % 2]); }).join("")}
      ${petals(200, 200, 10, 40, 10, 16, [C.maroon, C.brown])}
      <circle cx="200" cy="200" r="24" fill="${C.gold}"/>`,
    ink: "",
  },
  {
    id: "tt-barn",
    title: "Harvest Barn",
    shapes: `
      ${sunburst(200, 140, 20, [C.sky, C.mint])}
      <path d="M0 260 Q200 230 400 260 L400 400 L0 400 Z" fill="${C.gold}"/>
      ${[0, 1, 2, 3].map((i) => `<path d="M0 ${266 + i * 9} Q200 ${238 + i * 10} 400 ${266 + i * 9} L400 ${272 + i * 9} Q200 ${244 + i * 10} 0 ${272 + i * 9} Z" fill="${[C.yellow, C.tan, C.lime, C.peach][i]}"/>`).join("")}
      <path d="M20 250 L20 150 Q40 130 60 150 L60 250 Z" fill="${C.ghost}"/><path d="M14 150 Q40 104 66 150 Z" fill="${C.slate}"/>
      ${[0, 1, 2, 3].map((i) => `<rect x="24" y="${162 + i * 22}" width="32" height="10" fill="${i % 2 ? C.sky : C.red}"/>`).join("")}
      <rect x="120" y="150" width="160" height="150" fill="${C.red}"/>
      ${[0, 1, 2, 3, 4].map((i) => `<rect x="${126 + i * 30}" y="160" width="10" height="56" fill="${C.maroon}"/>`).join("")}
      <path d="M100 160 L200 80 L300 160 Z" fill="${C.maroon}"/>
      <path d="M170 300 L170 220 L230 220 L230 300 Z" fill="${C.cream}"/>
      <path d="M176 226 L224 294 M224 226 L176 294" stroke="${C.red}" stroke-width="8"/>
      ${window4(182, 118, 36, 30, C.yellow, C.gold, C.cream)}
      ${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `<rect x="${10 + i * 50}" y="300" width="14" height="60" fill="${C.ghost}"/>`).join("")}
      <rect x="0" y="316" width="400" height="10" fill="${C.ghost}"/><rect x="0" y="342" width="400" height="10" fill="${C.ghost}"/>
      ${[[60, 270], [340, 270]].map(([x, y]) => `<rect x="${x - 34}" y="${y - 30}" width="68" height="40" rx="8" fill="${C.yellow}"/>`).join("")}
      ${pumpkin(80, 380, 26, 16, C.orange, C.gold)}${pumpkin(200, 384, 22, 14, C.darkOrange, C.orange)}${pumpkin(320, 380, 26, 16, C.orange, C.peach)}`,
    ink: "",
  },
  {
    id: "tt-acorns",
    title: "Acorn Garden",
    shapes: `
      ${hexes(28, [C.mint, C.lime, C.cream])}
      ${[[70, 80], [200, 70], [330, 80], [130, 200], [270, 200], [70, 320], [200, 320], [330, 320]].map(([x, y], i) => `
        <ellipse cx="${x}" cy="${y + 12}" rx="26" ry="32" fill="${[C.tan, C.gold, C.peach][i % 3]}"/>
        <path d="M${x - 32} ${y - 2} Q${x} ${y - 36} ${x + 32} ${y - 2} Q${x} ${y + 6} ${x - 32} ${y - 2} Z" fill="${C.brown}"/>
        <rect x="${x - 3}" y="${y - 36}" width="6" height="14" fill="${C.brown}"/>`).join("")}
      ${leaf(200, 200, 60, 45, C.green)}`,
    ink: "",
  },
  {
    id: "tt-sunflowers",
    title: "Sunflower Field",
    shapes: `
      ${sunburst(200, 0, 24, [C.sky, C.blue])}
      <path d="M0 200 Q200 170 400 200 L400 400 L0 400 Z" fill="${C.green}"/>
      <path d="M0 300 Q200 280 400 300 L400 400 L0 400 Z" fill="${C.darkGreen}"/>
      ${[[70, 150, 40], [200, 120, 50], [330, 150, 40], [130, 260, 44], [270, 260, 44], [60, 350, 34], [200, 350, 38], [340, 350, 34]].map(([x, y, r]) => `<rect x="${x - 4}" y="${y}" width="8" height="${400 - y}" fill="${C.darkGreen}"/>${leaf(x + 18, y + r + 20, 34, 50, C.lime)}${sunflower(x, y, r)}`).join("")}`,
    ink: "",
  },
];

export const CHRISTMAS_TEEN: HalloweenDesign[] = [
  {
    id: "ct-ornament-glass",
    title: "Stained Glass Ornament",
    shapes: `
      ${diamonds(44, [C.darkGreen, C.green])}
      <rect x="180" y="40" width="40" height="30" rx="6" fill="${C.gold}"/>
      <circle cx="200" cy="220" r="150" fill="${C.red}"/>
      <defs><clipPath id="orb"><circle cx="200" cy="220" r="146"/></clipPath></defs>
      <g clip-path="url(#orb)">${glass(200, 220, [40, 80, 115, 150], 12, [C.red, C.gold, C.green, C.ghost, C.maroon])}</g>
      <circle cx="200" cy="220" r="20" fill="${C.yellow}"/>
      ${ornament(50, 70, 26, C.blue, C.ghost)}${ornament(350, 70, 26, C.purple, C.gold)}`,
    ink: `${line("M200 40 Q200 20 214 18", 3)}`,
  },
  {
    id: "ct-snow-mandala",
    title: "Snowflake Mandala",
    shapes: `
      ${glass(200, 200, [40, 80, 120, 160, 200, 300], 12, [C.sky, C.blue, C.ghost, C.navy, C.mint, C.teal])}
      ${petals(200, 200, 12, 100, 10, 18, [C.ghost, C.cream])}
      <circle cx="200" cy="200" r="26" fill="${C.ghost}"/>`,
    ink: `${flakes([[200, 200], [80, 80], [320, 80], [80, 320], [320, 320]], 14)}`,
  },
  {
    id: "ct-gingerbread-village",
    title: "Gingerbread Village",
    shapes: `
      ${sunburst(200, 0, 26, [C.navy, C.blue])}
      ${star(60, 50, 12, C.yellow)}${star(340, 60, 12, C.yellow)}${star(200, 40, 14, C.yellow)}${star(130, 90, 9, C.yellow)}${star(280, 100, 9, C.yellow)}
      <path d="M0 250 Q200 220 400 250 L400 400 L0 400 Z" fill="${C.ghost}"/>
      ${[[20, 310, 110, 100, C.tan], [145, 300, 110, 120, C.brown], [270, 310, 110, 100, C.tan]].map(([x, base, w, h, wall]) => `
        <rect x="${x}" y="${+base - +h}" width="${w}" height="${h}" fill="${wall}"/>
        <path d="M${+x - 10} ${+base - +h} L${+x + +w / 2} ${+base - +h - +w * 0.55} L${+x + +w + 10} ${+base - +h} Z" fill="${C.ghost}"/>
        ${[0, 1, 2, 3, 4].map((i) => `<circle cx="${+x - 4 + i * (+w + 8) / 4}" cy="${+base - +h + 2}" r="7" fill="${[C.red, C.green, C.pink][i % 3]}"/>`).join("")}
        ${window4(+x + 12, +base - +h + 18, 32, 30, C.yellow, C.gold, C.pink)}${window4(+x + +w - 44, +base - +h + 18, 32, 30, C.gold, C.yellow, C.mint)}
        <path d="M${+x + +w / 2 - 16} ${base} L${+x + +w / 2 - 16} ${+base - 36} Q${+x + +w / 2} ${+base - 52} ${+x + +w / 2 + 16} ${+base - 36} L${+x + +w / 2 + 16} ${base} Z" fill="${C.red}"/>`).join("")}
      <path d="M0 330 Q200 310 400 330 L400 400 L0 400 Z" fill="${C.sky}"/>
      ${[0, 1, 2, 3, 4, 5, 6].map((i) => `<ellipse cx="${60 + i * 48}" cy="${360 + (i % 2) * 12}" rx="18" ry="9" fill="${[C.pink, C.mint, C.yellow][i % 3]}"/>`).join("")}
      ${[[20, C.red], [380, C.green]].map(([x, c]) => `<rect x="${+x - 5}" y="300" width="10" height="90" fill="${C.ghost}"/>${[0, 1, 2, 3].map((k) => `<rect x="${+x - 5}" y="${306 + k * 22}" width="10" height="10" fill="${c}"/>`).join("")}`).join("")}`,
    ink: "",
  },
  {
    id: "ct-presents",
    title: "Present Pile",
    shapes: `
      ${quilt(40, [C.mint, C.ghost, C.sky, C.ghost])}
      ${present(30, 270, 110, 110, C.red, C.gold)}${present(150, 300, 100, 80, C.green, C.red)}${present(260, 250, 110, 130, C.blue, C.ghost)}
      ${present(60, 170, 80, 80, C.purple, C.yellow)}${present(170, 200, 80, 80, C.gold, C.green)}${present(280, 140, 80, 90, C.magenta, C.lime)}
      ${present(150, 90, 90, 80, C.teal, C.pink)}`,
    ink: "",
  },
  {
    id: "ct-wreath",
    title: "Holly Wreath",
    shapes: `
      ${hexes(24, [C.cream, C.ghost, C.mint])}
      <circle cx="200" cy="200" r="160" fill="${C.darkGreen}"/>
      ${petals(200, 200, 22, 136, 16, 30, [C.green, C.lime, C.darkGreen])}
      ${petals(200, 200, 18, 100, 13, 24, [C.lime, C.green])}
      <circle cx="200" cy="200" r="76" fill="${C.cream}"/>
      ${Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * 2 * Math.PI; return `<circle cx="${f(200 + 118 * Math.cos(a))}" cy="${f(200 + 118 * Math.sin(a))}" r="10" fill="${C.red}"/>`; }).join("")}
      <path d="M200 300 L150 360 L180 360 L200 330 L220 360 L250 360 Z" fill="${C.red}"/>
      <path d="M200 300 Q160 270 150 300 Q160 330 200 300 Q240 270 250 300 Q240 330 200 300 Z" fill="${C.maroon}"/>`,
    ink: "",
  },
  {
    id: "ct-penguins",
    title: "Penguin Parade",
    shapes: `
      ${sunburst(200, 0, 24, [C.sky, C.mint])}
      <defs><clipPath id="ice"><path d="M0 280 Q200 260 400 280 L400 400 L0 400 Z"/></clipPath></defs>
      <path d="M0 280 Q200 260 400 280 L400 400 L0 400 Z" fill="${C.ghost}"/>
      <g clip-path="url(#ice)">${scales(0, 280, 400, 120, 22, [C.ghost, C.sky, C.mint])}</g>
      ${penguin(70, 330, 0.7, C.red)}${penguin(160, 320, 0.8, C.green)}${penguin(250, 330, 0.7, C.gold)}${penguin(340, 320, 0.8, C.blue)}
      ${star(80, 60, 14, C.yellow)}${star(320, 70, 14, C.yellow)}`,
    ink: `${[[70, 330, 0.7], [160, 320, 0.8], [250, 330, 0.7], [340, 320, 0.8]].map(([x, b, s]) => `${eye(x - 10 * s, b - 120 * s, 4)}${eye(x + 10 * s, b - 120 * s, 4)}`).join("")}`,
  },
  {
    id: "ct-tree",
    title: "Ornament Tree",
    shapes: `
      ${diamonds(32, [C.navy, C.blue, C.darkPurple])}
      ${star(200, 50, 30, C.yellow)}
      <path d="M200 70 L330 330 L70 330 Z" fill="${C.darkGreen}"/>
      ${[110, 170, 230, 290].map((y, i) => `<path d="M${200 - (y - 70) * 0.5} ${y} Q200 ${y + 22} ${200 + (y - 70) * 0.5} ${y} L${200 + (y - 50) * 0.5} ${y + 16} Q200 ${y + 38} ${200 - (y - 50) * 0.5} ${y + 16} Z" fill="${[C.gold, C.red, C.ghost, C.gold][i]}"/>`).join("")}
      ${[[200, 100], [180, 140], [220, 150], [150, 200], [250, 200], [200, 210], [170, 186], [230, 186], [130, 260], [180, 270], [230, 270], [270, 260], [200, 250], [110, 314], [160, 316], [240, 316], [290, 314]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="10" fill="${[C.red, C.blue, C.purple, C.orange, C.magenta][i % 5]}"/>`).join("")}
      <rect x="180" y="330" width="40" height="40" fill="${C.brown}"/>
      <path d="M0 360 Q200 340 400 360 L400 400 L0 400 Z" fill="${C.ghost}"/>
      ${present(20, 340, 56, 46, C.red, C.gold)}${present(86, 352, 50, 36, C.teal, C.pink)}${present(264, 352, 50, 36, C.purple, C.lime)}${present(324, 340, 56, 46, C.gold, C.red)}`,
    ink: "",
  },
  {
    id: "ct-candy-canes",
    title: "Candy Cane Argyle",
    shapes: `
      ${diamonds(50, [C.ghost, C.mint, C.pink])}
      ${[80, 160, 240, 320].map((x, i) => `
        <path d="M${x} 360 L${x} 120 Q${x} 70 ${x + 40} 70 Q${x + 80} 70 ${x + 80} 120" fill="none" stroke="${C.ghost}" stroke-width="28" stroke-linecap="round"/>
        ${[0, 1, 2, 3, 4, 5].map((k) => `<rect x="${x - 14}" y="${150 + k * 36}" width="28" height="16" fill="${i % 2 ? C.green : C.red}"/>`).join("")}`).join("")}`,
    ink: "",
  },
  {
    id: "ct-reindeer",
    title: "Reindeer Night",
    shapes: `
      ${sunburst(200, 130, 30, [C.navy, C.darkPurple, C.blue])}
      <circle cx="200" cy="130" r="64" fill="${C.ghost}"/>
      <circle cx="180" cy="116" r="12" fill="${C.gray}"/><circle cx="218" cy="146" r="9" fill="${C.gray}"/>
      ${star(60, 50, 12, C.yellow)}${star(340, 60, 12, C.yellow)}${star(80, 200, 10, C.yellow)}${star(330, 210, 10, C.yellow)}${star(120, 140, 8, C.yellow)}${star(290, 120, 8, C.yellow)}
      <path d="M0 290 Q200 260 400 290 L400 400 L0 400 Z" fill="${C.ghost}"/>
      <defs><clipPath id="drift"><path d="M0 330 Q200 310 400 330 L400 400 L0 400 Z"/></clipPath></defs>
      <g clip-path="url(#drift)">${scales(-10, 320, 420, 80, 20, [C.ghost, C.sky, C.mint])}</g>
      ${[148, 172, 228, 252].map((x) => `<rect x="${x - 6}" y="250" width="12" height="62" rx="5" fill="${C.brown}"/>`).join("")}
      ${[148, 172, 228, 252].map((x) => `<rect x="${x - 7}" y="304" width="14" height="10" rx="3" fill="${C.slate}"/>`).join("")}
      <ellipse cx="200" cy="246" rx="70" ry="34" fill="${C.brown}"/>
      <ellipse cx="200" cy="256" rx="44" ry="18" fill="${C.tan}"/>
      <path d="M126 236 Q112 222 118 210 Q130 226 136 232 Z" fill="${C.cream}"/>
      <path d="M254 232 L266 190 L284 194 L274 236 Z" fill="${C.brown}"/>
      <ellipse cx="282" cy="186" rx="26" ry="18" fill="${C.brown}"/>
      <path d="M272 172 L258 140 L270 150 L272 128 L282 156 Z M290 172 L304 142 L294 152 L298 128 L286 158 Z" fill="${C.tan}"/>
      <circle cx="306" cy="190" r="8" fill="${C.red}"/>
      <rect x="252" y="210" width="34" height="10" rx="4" fill="${C.green}"/>
      ${pine(40, 380, 0.9, [C.darkGreen, C.green, C.darkGreen])}${pine(360, 380, 0.9, [C.green, C.darkGreen, C.green])}`,
    ink: `${eye(280, 182, 3)}`,
  },
  {
    id: "ct-cabin",
    title: "Winter Cabin",
    shapes: `
      ${sunburst(200, -40, 24, [C.blue, C.navy])}
      <path d="M0 250 Q200 220 400 250 L400 400 L0 400 Z" fill="${C.ghost}"/>
      <rect x="110" y="200" width="180" height="130" fill="${C.brown}"/>
      ${[204, 280, 306].map((y) => `<rect x="110" y="${y}" width="180" height="12" fill="${C.tan}"/>`).join("")}
      <path d="M90 210 L200 120 L310 210 Z" fill="${C.ghost}"/>
      <rect x="250" y="120" width="24" height="60" fill="${C.maroon}"/>
      ${window4(126, 228, 44, 40, C.yellow, C.gold, C.red)}${window4(230, 228, 44, 40, C.gold, C.yellow, C.red)}
      <path d="M182 330 L182 278 L218 278 L218 330 Z" fill="${C.red}"/>
      <circle cx="200" cy="296" r="11" fill="${C.green}"/>
      ${pine(50, 380, 1, [C.darkGreen, C.green, C.darkGreen])}${pine(350, 380, 1, [C.green, C.darkGreen, C.green])}
      <defs><clipPath id="snowbank"><path d="M0 350 Q200 330 400 350 L400 400 L0 400 Z"/></clipPath></defs>
      <path d="M0 350 Q200 330 400 350 L400 400 L0 400 Z" fill="${C.sky}"/>
      <g clip-path="url(#snowbank)">${scales(0, 340, 400, 60, 18, [C.sky, C.ghost, C.mint])}</g>
      ${star(330, 60, 10, C.yellow)}${star(80, 90, 9, C.yellow)}`,
    ink: `${flakes([[60, 60], [150, 40], [380, 130], [30, 150], [250, 50]], 9)}`,
  },
];
