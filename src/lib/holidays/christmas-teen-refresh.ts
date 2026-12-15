// A fresh set of ten detailed Christmas designs for the 10+ gallery.
import { C, INK, eye, line, star, type HalloweenDesign } from "@/lib/halloween/designs";
import { glass, petals, present, sunburst, window4 } from "@/lib/holidays/older";

const f = (n: number) => n.toFixed(1);

function fir(cx: number, base: number, s: number, colors = [C.darkGreen, C.green, C.darkGreen]) {
  return (
    `<rect x="${f(cx - 7*s)}" y="${f(base - 18*s)}" width="${f(14*s)}" height="${f(18*s)}" fill="${C.brown}"/>` +
    colors.map((color, i) => {
      const top = base - 18*s - (i+1)*38*s, w = (72-i*13)*s;
      return `<path d="M${f(cx-w/2)} ${f(top+48*s)} L${cx} ${f(top)} L${f(cx+w/2)} ${f(top+48*s)} Z" fill="${color}"/>`;
    }).join("")
  );
}

function holly(cx: number, cy: number, s = 1) {
  return (
    `<path d="M${cx} ${cy} Q${cx-22*s} ${cy-28*s} ${cx-48*s} ${cy-16*s} Q${cx-28*s} ${cy+4*s} ${cx} ${cy} Z M${cx} ${cy} Q${cx+22*s} ${cy-28*s} ${cx+48*s} ${cy-16*s} Q${cx+28*s} ${cy+4*s} ${cx} ${cy} Z" fill="${C.darkGreen}"/>` +
    `<circle cx="${cx-10*s}" cy="${cy+4*s}" r="${8*s}" fill="${C.red}"/><circle cx="${cx+10*s}" cy="${cy+4*s}" r="${8*s}" fill="${C.maroon}"/><circle cx="${cx}" cy="${cy-10*s}" r="${8*s}" fill="${C.red}"/>`
  );
}

function bauble(cx: number, cy: number, r: number, fill: string, band: string) {
  return `<rect x="${f(cx-r*.2)}" y="${f(cy-r-12)}" width="${f(r*.4)}" height="14" fill="${C.gold}"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/><path d="M${f(cx-r)} ${f(cy-r*.18)} L${f(cx+r)} ${f(cy-r*.18)} L${f(cx+r)} ${f(cy+r*.18)} L${f(cx-r)} ${f(cy+r*.18)} Z" fill="${band}"/>`;
}

function snow(points: [number, number][]) {
  return points.map(([x,y],i) => `<path d="M${x-7} ${y} L${x+7} ${y} M${x} ${y-7} L${x} ${y+7} M${x-5} ${y-5} L${x+5} ${y+5}" stroke="${i%2?C.cream:C.ghost}" stroke-width="3" stroke-linecap="round"/>`).join("");
}

function reindeer(cx: number, cy: number, s: number, coat: string) {
  return '<g transform="translate(' + cx + ' ' + cy + ') scale(' + s + ')">' +
    '<ellipse cx="0" cy="0" rx="27" ry="13" fill="' + coat + '"/>' +
    '<path d="M-22 0 Q-36 -5 -42 3 Q-35 12 -22 8 Z" fill="' + C.tan + '"/>' +
    '<path d="M13 -5 Q20 -17 31 -17 L39 -11 L31 -4 L18 4 Z" fill="' + coat + '"/>' +
    '<ellipse cx="37" cy="-11" rx="11" ry="8" fill="' + coat + '"/>' +
    '<path d="M37 -17 Q41 -34 47 -38 M42 -27 L34 -33 M44 -32 L51 -31 M32 -18 Q29 -34 24 -37 M29 -27 L22 -30" fill="none" stroke="' + C.tan + '" stroke-width="3" stroke-linecap="round"/>' +
    '<path d="M-13 8 L-18 28 M-4 9 L-2 29 M15 7 L21 27 M22 3 L30 22" stroke="' + coat + '" stroke-width="6" stroke-linecap="round"/>' +
    '<path d="M-21 28 L-13 28 M-6 29 L2 29 M17 27 L25 27 M27 22 L34 22" stroke="' + C.slate + '" stroke-width="4" stroke-linecap="round"/>' +
    '<path d="M-4 -11 Q4 -18 12 -10 L10 -5 Q3 -8 -2 -5 Z" fill="' + C.red + '"/>' +
    '<circle cx="38" cy="-12" r="2.4" fill="' + C.slate + '"/></g>';
}

export const CHRISTMAS_TEEN_REFRESHED: HalloweenDesign[] = [
  {
    id: "ct-new-aurora",
    title: "Aurora Over the Chapel",
    shapes: `
      <rect width="400" height="400" fill="${C.navy}"/>
      <path d="M-20 112 Q70 18 154 88 Q250 166 420 26 L420 94 Q250 210 150 132 Q66 64 -20 160 Z" fill="${C.teal}"/>
      <path d="M-20 150 Q66 72 145 132 Q250 215 420 90 L420 146 Q250 260 142 174 Q64 112 -20 204 Z" fill="${C.darkGreen}"/>
      <path d="M0 270 L72 166 L128 236 L202 126 L280 236 L338 164 L420 276 L420 400 L0 400 Z" fill="${C.blue}"/>
      <path d="M38 210 L72 166 L104 210 L82 201 L72 188 L61 204 Z M165 184 L202 126 L247 194 L216 176 L201 151 L187 177 Z M315 202 L338 164 L370 216 L345 194 Z" fill="${C.ghost}"/>
      <path d="M0 300 Q100 270 200 304 Q300 264 400 296 L400 400 L0 400 Z" fill="${C.ghost}"/>
      ${fir(42, 340, 1.3)}${fir(356, 344, 1.4, [C.green,C.darkGreen,C.green])}
      <rect x="168" y="250" width="64" height="100" fill="${C.maroon}"/><path d="M154 258 L200 207 L246 258 Z" fill="${C.slate}"/>
      <path d="M184 246 L200 220 L216 246 Z" fill="${C.gold}"/><rect x="192" y="302" width="16" height="48" fill="${C.brown}"/>
      ${window4(173,270,18,24,C.yellow,C.gold,C.tan)}${window4(209,270,18,24,C.gold,C.yellow,C.tan)}
      ${star(52,50,14,C.yellow)}${star(285,50,10,C.cream)}${star(360,118,12,C.cream)}
      ${[[105,42],[248,35],[320,205],[25,220],[285,252]].map(([x,y])=>`<circle cx="${x}" cy="${y}" r="4" fill="${C.cream}"/>`).join("")}`,
    ink: snow([[125,42],[310,62],[90,218],[375,224],[272,300]]),
  },
  {
    id: "ct-new-market",
    title: "Christmas Market at Dusk",
    shapes: `
      <rect width="400" height="400" fill="${C.darkPurple}"/>
      ${glass(200,108,[42,78,118,162],16,[C.navy,C.blue,C.purple,C.teal])}
      <path d="M0 274 L400 274 L400 400 L0 400 Z" fill="${C.slate}"/><path d="M0 338 L400 302 L400 400 L0 400 Z" fill="${C.gray}"/>
      ${[0,1,2,3,4,5].map(i=>`<path d="M${40+i*68} 400 L${180+i*8} 274 L${201+i*8} 274 L${82+i*55} 400 Z" fill="${i%2?C.slate:C.gray}"/>`).join("")}
      <path d="M0 238 L128 238 L128 330 L0 330 Z" fill="${C.maroon}"/><path d="M-8 238 L64 188 L140 238 Z" fill="${C.red}"/>
      <path d="M270 236 L400 236 L400 328 L270 328 Z" fill="${C.darkGreen}"/><path d="M258 236 L330 184 L412 236 Z" fill="${C.green}"/>
      ${[18,54,90,306,346,386].map((x,i)=>`<rect x="${x}" y="252" width="22" height="36" fill="${[C.yellow,C.gold,C.cream][i%3]}"/>`).join("")}
      <path d="M130 250 Q200 231 270 250 L270 262 Q200 244 130 262 Z" fill="${C.gold}"/>
      ${[142,164,186,208,230,252].map((x,i)=>`<circle cx="${x}" cy="${253+(i%2)*7}" r="5" fill="${i%2?C.red:C.green}"/>`).join("")}
      <rect x="190" y="134" width="20" height="112" fill="${C.brown}"/><path d="M174 158 L226 158 L218 205 Q200 223 182 205 Z" fill="${C.gold}"/>
      <path d="M180 164 L220 164 L214 198 Q200 211 186 198 Z" fill="${C.yellow}"/><path d="M200 205 L200 235" stroke="${C.gold}" stroke-width="5"/>
      ${star(48,42,12,C.cream)}${star(350,54,14,C.yellow)}${star(278,46,8,C.cream)}`,
    ink: snow([[84,142],[304,150],[162,70],[230,92]]),
  },
  {
    id: "ct-new-cardinal",
    title: "Cardinal in Winter Holly",
    shapes: `
      <rect width="400" height="400" fill="${C.ghost}"/>
      ${glass(200,200,[65,115,170,240],12,[C.sky,C.ghost,C.mint,C.cream])}
      <path d="M42 356 Q170 306 352 92 M132 318 Q110 228 62 184 M214 238 Q252 186 322 164 M274 166 Q280 111 250 76" fill="none" stroke="${C.brown}" stroke-width="14" stroke-linecap="round"/>
      ${[[84,190],[120,238],[306,174],[260,118],[192,270]].map(([x,y],i)=>`<path d="M${x} ${y} Q${x-30} ${y-42} ${x-66} ${y-32} Q${x-45} ${y+2} ${x} ${y} Z" fill="${i%2?C.darkGreen:C.green}"/><path d="M${x} ${y} L${x-54} ${y-27}" stroke="${C.lime}" stroke-width="3"/>`).join("")}
      <ellipse cx="192" cy="194" rx="72" ry="52" transform="rotate(-30 192 194)" fill="${C.red}"/>
      <path d="M150 208 Q176 124 248 146 Q276 157 286 190 Q248 177 223 196 Q190 225 150 208 Z" fill="${C.maroon}"/>
      <path d="M161 214 Q104 222 76 258 Q134 254 178 228 Z" fill="${C.red}"/><path d="M246 158 Q250 105 287 96 L283 150 Q273 166 246 158 Z" fill="${C.maroon}"/>
      <circle cx="260" cy="166" r="26" fill="${C.red}"/><path d="M280 163 L321 174 L282 184 Z" fill="${C.gold}"/>
      <path d="M256 145 Q282 119 293 132 Q286 153 265 157 Z" fill="${C.slate}"/>
      ${[[70,238],[92,250],[116,242],[318,154],[333,160],[322,176],[243,92],[255,83]].map(([x,y],i)=>`<circle cx="${x}" cy="${y}" r="${i%3===0?10:7}" fill="${i%2?C.red:C.maroon}"/>`).join("")}
      <path d="M150 223 L174 236 L164 252 M200 222 L218 235 L209 250" fill="none" stroke="${C.gold}" stroke-width="5"/>`,
    ink: `${eye(270,160,4)}` + snow([[53,74],[354,78],[92,318],[337,276]]),
  },
  {
    id: "ct-new-conservatory",
    title: "Winter Conservatory",
    shapes: `
      <rect width="400" height="400" fill="${C.navy}"/><path d="M28 352 L28 128 Q200 -6 372 128 L372 352 Z" fill="${C.slate}"/>
      <path d="M46 340 L46 136 Q200 22 354 136 L354 340 Z" fill="${C.sky}"/>
      <path d="M46 225 L354 225 M46 294 L354 294 M120 92 L120 350 M200 43 L200 350 M280 92 L280 350" stroke="${C.ghost}" stroke-width="10"/>
      <path d="M28 352 L200 22 L372 352 Z" fill="none" stroke="${C.gold}" stroke-width="8"/>
      <path d="M0 352 L400 352 L400 400 L0 400 Z" fill="${C.brown}"/><path d="M24 352 Q200 326 376 352" fill="none" stroke="${C.tan}" stroke-width="8"/>
      ${petals(112,258,10,42,15,32,[C.red,C.maroon])}${petals(112,258,8,25,10,22,[C.red,C.orange])}<circle cx="112" cy="258" r="17" fill="${C.gold}"/>
      ${petals(292,244,12,38,13,28,[C.magenta,C.red])}${petals(292,244,8,20,9,20,[C.pink,C.maroon])}<circle cx="292" cy="244" r="15" fill="${C.yellow}"/>
      ${[90,130,270,315].map((x,i)=>`<path d="M${x} 354 L${x-22} 297 L${x} 309 L${x+14} 272 L${x+30} 316 L${x+44} 301 L${x+24} 354 Z" fill="${i%2?C.green:C.darkGreen}"/>`).join("")}
      ${present(168,310,64,48,C.teal,C.gold)}`,
    ink: snow([[82,116],[160,84],[244,96],[322,124]]),
  },
  {
    id: "ct-new-deco",
    title: "Gilded Art Deco Baubles",
    shapes: `
      ${sunburst(200,200,24,[C.navy,C.darkPurple,C.slate])}<circle cx="200" cy="200" r="150" fill="${C.gold}"/>
      <circle cx="200" cy="200" r="140" fill="${C.darkGreen}"/>
      ${glass(200,200,[32,62,96,132],12,[C.red,C.maroon,C.gold,C.green,C.teal])}<circle cx="200" cy="200" r="20" fill="${C.cream}"/>
      ${bauble(98,112,34,C.blue,C.gold)}${bauble(302,112,34,C.purple,C.cream)}${bauble(98,300,34,C.red,C.gold)}${bauble(302,300,34,C.teal,C.yellow)}
      ${star(200,36,22,C.yellow)}${star(200,364,22,C.yellow)}
      ${Array.from({length:8},(_,i)=>{const a=i*Math.PI/4,x=200+116*Math.cos(a),y=200+116*Math.sin(a);return `<circle cx="${f(x)}" cy="${f(y)}" r="7" fill="${i%2?C.cream:C.red}"/>`}).join("")}
      <path d="M200 50 L200 74 M200 326 L200 350" stroke="${C.gold}" stroke-width="6"/>`,
    ink: snow([[200,200],[98,112],[302,112],[98,300],[302,300]]),
  },
  {
    id: "ct-new-nutcracker",
    title: "The Nutcracker's Stage",
    shapes: `
      <rect width="400" height="400" fill="${C.navy}"/><path d="M22 28 L92 28 L92 360 L22 360 Z M308 28 L378 28 L378 360 L308 360 Z" fill="${C.maroon}"/>
      ${[42,62,82,328,348,368].map(x=>`<path d="M${x} 34 L${x+10} 34 L${x+10} 354 L${x} 354 Z" fill="${C.red}"/>`).join("")}
      <path d="M20 30 Q200 86 380 30 L380 70 Q200 118 20 70 Z" fill="${C.gold}"/>${star(200,52,25,C.yellow)}
      <path d="M68 360 L332 360 L360 400 L40 400 Z" fill="${C.brown}"/>
      <path d="M110 120 L290 120 L276 162 L124 162 Z" fill="${C.gold}"/>
      <rect x="154" y="172" width="92" height="124" rx="14" fill="${C.red}"/><rect x="164" y="180" width="72" height="26" fill="${C.cream}"/>
      <rect x="174" y="212" width="52" height="16" fill="${C.blue}"/><path d="M150 168 L250 168 L238 146 L162 146 Z" fill="${C.darkGreen}"/>
      <rect x="170" y="108" width="60" height="48" rx="12" fill="${C.peach}"/>
      <path d="M166 120 L174 72 L190 92 L200 64 L212 92 L228 72 L234 120 Z" fill="${C.maroon}"/><rect x="166" y="116" width="68" height="14" fill="${C.gold}"/>
      <path d="M176 151 Q200 173 224 151 L216 183 Q200 194 184 183 Z" fill="${C.ghost}"/>
      <rect x="128" y="190" width="24" height="80" rx="12" fill="${C.blue}"/><rect x="248" y="190" width="24" height="80" rx="12" fill="${C.blue}"/>
      <rect x="168" y="294" width="28" height="68" fill="${C.slate}"/><rect x="204" y="294" width="28" height="68" fill="${C.slate}"/>
      ${[0,1,2,3,4].map(i=>`<circle cx="${138+i*31}" cy="226" r="5" fill="${i%2?C.yellow:C.cream}"/>`).join("")}
      ${present(46,328,54,42,C.teal,C.gold)}${present(300,326,54,44,C.purple,C.cream)}`,
    ink: `${eye(186,108,4)}${eye(214,108,4)}${line("M182 139 Q200 147 218 139",3)}`,
  },
  {
    id: "ct-new-fox",
    title: "Winter Bunny in the Fir Forest",
    shapes: `
      <rect width="400" height="400" fill="${C.navy}"/>
      ${glass(200,155,[54,105,160,230],12,[C.blue,C.darkPurple,C.teal,C.navy])}
      <circle cx="320" cy="66" r="38" fill="${C.yellow}"/><circle cx="306" cy="53" r="9" fill="${C.gold}"/>
      ${fir(28,370,1.55)}${fir(374,372,1.6,[C.green,C.darkGreen,C.green])}
      <path d="M0 312 Q100 284 200 310 Q300 278 400 306 L400 400 L0 400 Z" fill="${C.ghost}"/>
      <path d="M0 352 Q100 328 190 350 Q300 320 400 346 L400 400 L0 400 Z" fill="${C.sky}"/>
      <path d="M220 178 Q195 142 204 70 Q211 48 227 68 Q244 112 242 177 Z" fill="${C.ghost}"/>
      <path d="M258 171 Q251 115 279 56 Q294 38 301 64 Q297 126 278 180 Z" fill="${C.ghost}"/>
      <path d="M218 151 Q207 117 211 84 Q229 119 232 160 Z" fill="${C.pink}"/>
      <path d="M268 148 Q270 108 286 76 Q286 119 278 157 Z" fill="${C.pink}"/>
      <ellipse cx="192" cy="304" rx="67" ry="59" fill="${C.ghost}"/>
      <path d="M208 272 Q208 223 243 207 Q271 205 283 236 Q291 262 274 290 L264 329 L222 342 Q199 332 196 311 Z" fill="${C.cream}"/>
      <ellipse cx="128" cy="294" rx="20" ry="22" fill="${C.cream}"/>
      <path d="M218 292 Q239 276 264 290 L278 322 Q266 335 246 324 L220 313 Z" fill="${C.ghost}"/>
      <path d="M226 326 Q247 315 272 326 L291 350 Q282 363 260 355 L226 354 Z" fill="${C.cream}"/>
      <ellipse cx="186" cy="356" rx="42" ry="17" fill="${C.cream}"/>
      <path d="M151 352 Q180 340 210 352 L217 363 L150 363 Z" fill="${C.tan}"/>
      <path d="M219 200 Q211 172 228 155 Q248 139 269 154 Q289 168 287 193 Q286 219 264 229 L232 220 Z" fill="${C.ghost}"/>
      <ellipse cx="276" cy="199" rx="25" ry="18" fill="${C.cream}"/>
      <ellipse cx="292" cy="196" rx="8" ry="6" fill="${C.pink}"/>
      <path d="M230 223 Q250 240 273 225" fill="none" stroke="${C.gold}" stroke-width="5"/>
      <path d="M224 229 L216 244 L228 240 Z M270 229 L278 244 L266 240 Z" fill="${C.red}"/>
      ${star(72,58,12,C.cream)}${star(180,45,9,C.yellow)}${star(358,130,9,C.cream)}`,
    ink: `${eye(258,183,4)}` + snow([[78,142],[330,280],[154,92],[252,56],[112,220]]),
  },
  {
    id: "ct-new-window",
    title: "Frosted Window & Candlelight",
    shapes: `
      <rect width="400" height="400" fill="${C.slate}"/><rect x="42" y="28" width="316" height="322" fill="${C.gold}"/>
      <rect x="54" y="40" width="292" height="298" fill="${C.sky}"/>
      <path d="M200 40 L200 338 M54 188 L346 188" stroke="${C.cream}" stroke-width="12"/>
      ${glass(126,114,[28,58,92],8,[C.ghost,C.sky,C.mint,C.cream])}${glass(274,114,[28,58,92],8,[C.ghost,C.sky,C.mint,C.cream])}
      ${[0,1,2,3,4,5,6,7].map(i=>{const x=65+i*40;return `<path d="M${x} 48 l8 12 -8 12 -8-12 Z" fill="${i%2?C.ghost:C.cream}"/>`}).join("")}
      <rect x="82" y="350" width="236" height="16" fill="${C.brown}"/><path d="M96 350 Q200 328 304 350 L294 366 L106 366 Z" fill="${C.tan}"/>
      <rect x="176" y="270" width="48" height="82" rx="8" fill="${C.cream}"/><path d="M184 270 Q200 252 216 270 Z" fill="${C.gold}"/>
      <path d="M200 236 Q218 260 200 276 Q182 260 200 236 Z" fill="${C.orange}"/>
      ${holly(150,315,.9)}${holly(250,315,.9)}
      ${[105,136,264,295].map((x,i)=>`<circle cx="${x}" cy="${i%2?300:284}" r="10" fill="${C.red}"/>`).join("")}
      ${[0,1,2,3].map(i=>`<ellipse cx="${92+i*72}" cy="378" rx="22" ry="11" fill="${i%2?C.green:C.darkGreen}"/>`).join("")}`,
    ink: snow([[86,98],[310,160],[106,250],[292,72]]),
  },
  {
    id: "ct-new-sleigh",
    title: "Sleigh Above the Alpine Pass",
    shapes: `
      <rect width="400" height="400" fill="${C.navy}"/>
      <circle cx="318" cy="68" r="46" fill="${C.gold}"/><circle cx="318" cy="68" r="35" fill="${C.cream}"/>
      ${[0,1,2,3,4,5,6,7,8].map(i=>star(28+i*43,38+(i%3)*34,6+(i%2)*3,i%2?C.cream:C.yellow)).join("")}
      <path d="M0 288 L62 210 L110 264 L166 188 L216 264 L274 204 L330 272 L370 230 L410 286 L410 400 L0 400 Z" fill="${C.blue}"/>
      <path d="M35 245 L62 210 L91 246 L66 233 L62 224 L54 237 Z M140 224 L166 188 L193 233 L171 219 L166 202 L159 218 Z M250 238 L274 204 L300 246 L278 230 L274 218 L266 234 Z" fill="${C.ghost}"/>
      <path d="M0 327 Q90 299 184 326 Q286 294 400 323 L400 400 L0 400 Z" fill="${C.ghost}"/>
      <path d="M0 358 Q130 332 250 357 Q320 341 400 355 L400 400 L0 400 Z" fill="${C.sky}"/>
      ${fir(22,365,1.15)}${fir(378,367,1.2,[C.green,C.darkGreen,C.green])}
      <path d="M132 166 Q151 146 168 150 M132 173 Q150 158 168 164 M132 180 Q150 170 168 178" fill="none" stroke="${C.gold}" stroke-width="3"/>
      ${reindeer(190,157,.82,C.tan)}${reindeer(253,145,.82,C.brown)}${reindeer(316,134,.76,C.tan)}
      <path d="M38 211 Q73 229 126 218 Q143 214 150 199 M42 220 Q78 238 130 228 Q150 224 158 207" fill="none" stroke="${C.gold}" stroke-width="7" stroke-linecap="round"/>
      <path d="M48 156 L133 156 L124 202 Q112 219 79 216 Q55 213 48 193 Z" fill="${C.red}"/>
      <path d="M56 165 L124 165 L117 197 Q106 207 81 204 Q63 202 56 188 Z" fill="${C.maroon}"/>
      <path d="M48 158 Q38 144 47 132 Q55 145 65 148 L74 158 Z M130 158 Q145 144 140 130 Q130 143 118 148 L108 158 Z" fill="${C.gold}"/>
      <path d="M55 154 Q83 126 112 154 Z" fill="${C.tan}"/><circle cx="84" cy="149" r="20" fill="${C.red}"/>
      <path d="M66 145 Q65 126 84 118 Q104 126 102 145 Z" fill="${C.maroon}"/><path d="M68 143 Q84 151 101 143 L99 150 L70 150 Z" fill="${C.ghost}"/>
      <circle cx="84" cy="117" r="7" fill="${C.ghost}"/><path d="M104 151 Q121 137 137 145 L147 160 L128 169 L111 162 Z" fill="${C.green}"/>
      <path d="M108 151 Q122 144 136 151" fill="none" stroke="${C.gold}" stroke-width="4"/>
      <path d="M154 165 Q166 164 170 158 M154 174 Q166 173 171 166 M154 184 Q166 181 174 175" fill="none" stroke="${C.gold}" stroke-width="3"/>
      <path d="M0 286 Q130 275 250 289 Q320 276 400 286" fill="none" stroke="${C.cream}" stroke-width="5"/>`,
    ink: `${eye(90,145,3)}` + snow([[90,94],[228,62],[350,180],[190,225],[300,236]]),
  },
  {
    id: "ct-new-oldtown",
    title: "Snowfall in the Old Town",
    shapes: `
      <rect width="400" height="400" fill="${C.blue}"/><circle cx="316" cy="76" r="44" fill="${C.cream}"/>
      ${[0,1,2,3,4,5].map(i=>star(34+i*64,34+(i%2)*42,8+(i%3)*2,i%2?C.yellow:C.cream)).join("")}
      <path d="M0 224 L0 148 L54 100 L106 148 L106 260 L0 260 Z" fill="${C.maroon}"/><path d="M0 148 L54 100 L108 148 Z" fill="${C.gold}"/>
      <path d="M296 218 L296 142 L348 98 L400 142 L400 258 L296 258 Z" fill="${C.darkGreen}"/><path d="M286 142 L348 90 L410 142 Z" fill="${C.red}"/>
      <rect x="154" y="122" width="92" height="194" fill="${C.tan}"/><path d="M138 128 L200 64 L262 128 Z" fill="${C.maroon}"/>
      <rect x="177" y="42" width="46" height="82" fill="${C.gold}"/><path d="M168 46 L200 12 L232 46 Z" fill="${C.red}"/>
      <circle cx="200" cy="78" r="20" fill="${C.cream}"/><path d="M200 78 L200 64 M200 78 L211 82" stroke="${INK}" stroke-width="3"/>
      ${window4(26,170,26,38,C.yellow,C.gold,C.tan)}${window4(64,170,26,38,C.gold,C.yellow,C.tan)}
      ${window4(312,164,26,38,C.yellow,C.gold,C.tan)}${window4(352,164,26,38,C.gold,C.yellow,C.tan)}
      ${window4(166,154,24,34,C.yellow,C.gold,C.brown)}${window4(210,154,24,34,C.gold,C.yellow,C.brown)}
      <path d="M0 280 Q200 248 400 280 L400 400 L0 400 Z" fill="${C.ghost}"/><path d="M0 340 Q200 304 400 340 L400 400 L0 400 Z" fill="${C.sky}"/>
      ${[54,104,296,350].map((x,i)=>`<path d="M${x} 280 L${x-8} 250 L${x+8} 250 Z" fill="${i%2?C.green:C.darkGreen}"/>`).join("")}`,
    ink: snow([[92,72],[130,202],[276,68],[354,224],[244,222],[58,274]]),
  },
];
