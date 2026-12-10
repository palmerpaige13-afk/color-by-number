"use client";

import Link from "next/link";
import { noSaving, Watermark } from "@/app/watermark";
import { useEffect, useRef, useState } from "react";
import type { HalloweenDesign } from "@/lib/halloween/designs";
import type { Holiday, HolidayTheme } from "@/lib/holidays";
import { drawHalloweenPage, makeHalloweenPage, previewSvg, withDecimals, withFractions, withMath, withTimes, type HalloweenPage } from "@/lib/halloween/make";
import { Checkout, paymentsOn } from "@/app/checkout";
import { pagePdf, pagesPdf, saveFile } from "@/lib/page-pdf";
import { PRODUCTS, priceLabel } from "@/lib/price";
import { fitOnPaper, fontFraction } from "@/lib/print";

/** The pages print on Letter paper. */
const FIT = fitOnPaper(1, "letter");
/** Numbers a quarter bigger than the usual smallest size, for younger colorers. */
const FONT_FRAC = fontFraction(FIT.w) * 1.25;
/** Older kids' pages: the usual smallest size, so their pictures can have smaller shapes. */
const OLDER_FONT_FRAC = fontFraction(FIT.w);

/** Who the pages are for: ages 5–6, 7–9 (harder pages), or 10 and up (the hardest). */
type Age = "young" | "older" | "teen";
/**
 * What's in each shape: its number, or a problem whose answer gives the color (adding or
 * take-away, multiplication, or multiplying a fraction or a decimal).
 */
type Problems = "numbers" | "add" | "times" | "fractions" | "decimals";
/** The choices of what's in each shape, for each age. */
const PROBLEMS_FOR: Record<Age, Problems[]> = {
  young: ["numbers", "add", "times"],
  older: ["numbers", "add", "times"],
  teen: ["numbers", "times", "fractions", "decimals"],
};
/** How each choice of what's in the shapes is shown. */
const PROBLEM_TILES: Record<Problems, { art: string; title: string; detail: string }> = {
  numbers: { art: "7", title: "Numbers", detail: "Color each shape by its number" },
  add: { art: "3 + 4", title: "Adding & take-away", detail: "Problems up to 20" },
  times: { art: "6 × 7", title: "Multiplication", detail: "Times tables up to 10 × 10" },
  fractions: { art: "¾ × 8", title: "Fractions", detail: "Multiply a fraction by a whole number" },
  decimals: { art: "0.4 × 6", title: "Decimals", detail: "Multiply a decimal by a whole number" },
};
/** Makes a page's problems of each kind. */
const MAKERS: Record<Exclude<Problems, "numbers">, (hp: HalloweenPage) => HalloweenPage> = {
  add: withMath,
  times: withTimes,
  fractions: withFractions,
  decimals: withDecimals,
};
/** A gallery picture's drawing, with numbers or with math problems. */
const thumbKey = (d: HalloweenDesign, problems: Problems) => (problems === "numbers" ? d.id : `${d.id}:${problems}`);

const previewUrl = (d: HalloweenDesign) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(previewSvg(d))}`;
/** Gallery pictures are drawn at this share of the page's full size. */
const THUMB_SCALE = 0.5;

/** Each design's page, made once and shared by its gallery picture and the big view. */
const pages = new Map<string, Promise<HalloweenPage>>();
function pageFor(d: HalloweenDesign, fontFrac: number): Promise<HalloweenPage> {
  let p = pages.get(d.id);
  if (!p) {
    p = makeHalloweenPage(d, fontFrac);
    p.catch(() => pages.delete(d.id));
    pages.set(d.id, p);
  }
  return p;
}

/** Each design's page with each kind of math problem instead of numbers, made once. */
const mathPages = new Map<string, HalloweenPage>();
function mathFor(hp: HalloweenPage, problems: Exclude<Problems, "numbers">): HalloweenPage {
  const key = `${hp.design.id}:${problems}`;
  let m = mathPages.get(key);
  if (!m) mathPages.set(key, (m = MAKERS[problems](hp)));
  return m;
}

/** A holiday's gallery of ready-made pages (see lib/holidays). */
export function HolidayGallery({ holiday }: { holiday: Holiday }) {
  const th = holiday.theme;
  /** Who the pages are for: each age has its own set of pages. */
  const [age, setAge] = useState<Age>("young");
  const set = age === "teen" ? holiday.teen : age === "older" ? holiday.older : holiday;
  const DESIGNS = set.designs;
  const fontFrac = age === "young" ? FONT_FRAC : OLDER_FONT_FRAC;
  const pageOf = (d: HalloweenDesign) => pageFor(d, fontFrac);
  /** What's in each shape. */
  const [problems, setProblems] = useState<Problems>("numbers");
  const math = problems !== "numbers";
  /** The answers are in the color key (not the colors' own numbers, as with adding). */
  const answersInKey = math && problems !== "add";
  /** The page as shown and downloaded: with math problems when chosen. */
  const shown = (hp: HalloweenPage) => (problems !== "numbers" ? mathFor(hp, problems) : hp);
  const [chosen, setChosen] = useState<HalloweenDesign | null>(null);
  const [made, setMade] = useState<HalloweenPage | null>(null);
  const [colored, setColored] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Pages paid for this visit (each download is paid for once), and the checkout box is open. */
  const [paid, setPaid] = useState<Set<string>>(new Set());
  const [paying, setPaying] = useState(false);
  /** The checkout box for all the pages at once is open. */
  const [payingAll, setPayingAll] = useState(false);
  const [busyAll, setBusyAll] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pageRef = useRef<HTMLElement>(null);
  /** Gallery pictures shown with numbers instead of colored in, and their drawings. */
  const [numbered, setNumbered] = useState<Record<string, boolean>>({});
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  /** Whether every gallery picture shows numbers (true), none does (false), or some do (null). */
  const allNumbered = DESIGNS.every((d) => numbered[d.id]) ? true : DESIGNS.some((d) => numbered[d.id]) ? null : false;

  /** Draws the numbered gallery picture of `d`, if it isn't drawn yet. */
  async function drawThumb(d: HalloweenDesign, withProblems = problems) {
    const key = thumbKey(d, withProblems);
    if (thumbs[key]) return;
    // Let the spinner show before the page is made (it holds the main thread briefly).
    await new Promise((r) => setTimeout(r, 30));
    try {
      const canvas = document.createElement("canvas");
      const hp = await pageOf(d);
      await drawHalloweenPage(canvas, withProblems !== "numbers" ? mathFor(hp, withProblems) : hp, "outline", THUMB_SCALE);
      const url = canvas.toDataURL("image/png");
      setThumbs((t) => ({ ...t, [key]: url }));
    } catch {
      setNumbered((n) => ({ ...n, [d.id]: false }));
    }
  }

  /** Switches to another age's pages (what's in the shapes stays, if that age has it). */
  function chooseAge(a: Age) {
    setAge(a);
    if (!PROBLEMS_FOR[a].includes(problems)) setProblems("numbers");
    setChosen(null);
    setMade(null);
    setColored(false);
    setNumbered({});
    latest.current = null;
  }

  /** Switches between numbers and the two kinds of math problems; the numbered gallery pictures are redrawn. */
  async function chooseProblems(p: Problems) {
    setProblems(p);
    for (const d of DESIGNS) if (numbered[d.id]) await drawThumb(d, p);
  }

  function toggleNumbers(d: HalloweenDesign) {
    const on = !numbered[d.id];
    setNumbered((n) => ({ ...n, [d.id]: on }));
    if (on) drawThumb(d);
  }

  async function showAll(on: boolean) {
    setNumbered(Object.fromEntries(DESIGNS.map((d) => [d.id, on])));
    // One at a time, so the page stays responsive while they're made.
    if (on) for (const d of DESIGNS) await drawThumb(d);
  }

  useEffect(() => {
    if (made && canvasRef.current) drawHalloweenPage(canvasRef.current, problems !== "numbers" ? mathFor(made, problems) : made, colored ? "colored" : "outline");
  }, [made, colored, problems]);

  /** The design last picked: a page finished for an earlier pick is dropped. */
  const latest = useRef<HalloweenDesign | null>(null);

  function choose(d: HalloweenDesign) {
    latest.current = d;
    setChosen(d);
    setMade(null);
    setError(null);
    setColored(false);
    pageOf(d)
      .then((hp) => {
        if (latest.current !== d) return;
        if (hp.unnumbered) console.warn(`${d.id}: ${hp.unnumbered} shapes too small for a number`);
        setMade(hp);
      })
      .catch(() => latest.current === d && setError("Sorry, that page couldn't be made. Try another."));
    requestAnimationFrame(() => {
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      pageRef.current?.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
    });
  }

  async function download(hp = made) {
    if (!hp) return;
    setBusy("Preparing your PDF…");
    await new Promise((r) => setTimeout(r, 30));
    try {
      const page = shown(hp);
      saveFile(await pagePdf(page.page, FIT, (c, _page, view, s) => drawHalloweenPage(c, page, view, s)), `${holiday.id}-${hp.design.id}${math ? `-${problems}` : ""}.pdf`);
    } catch {
      setError("Sorry, something went wrong making the PDF.");
    } finally {
      setBusy(null);
    }
  }

  /** Every page in one PDF (the bundle). */
  async function downloadAll() {
    setBusyAll(true);
    setError(null);
    await new Promise((r) => setTimeout(r, 30));
    try {
      const all = [];
      for (const d of DESIGNS) all.push(shown(await pageOf(d)));
      const pdf = await pagesPdf(all.map((hp) => ({ page: hp.page, fit: FIT, draw: (c, _page, view, s) => drawHalloweenPage(c, hp, view, s) })));
      saveFile(pdf, `${holiday.id}-all-pages${age === "teen" ? "-ages-10-up" : age === "older" ? "-ages-7-9" : ""}${math ? `-${problems}` : ""}.pdf`);
    } catch {
      setError("Sorry, something went wrong making the PDF.");
    } finally {
      setBusyAll(false);
    }
  }
  const allPaid = DESIGNS.every((d) => paid.has(d.id));
  /** What all the pages would cost one at a time, as people see it. */
  const separatelyCents = DESIGNS.length * PRODUCTS[set.product].cents;
  const separately = `$${(separatelyCents / 100).toFixed(separatelyCents % 100 ? 2 : 0)}`;

  /** This page has to be paid for before it downloads. */
  const mustPay = paymentsOn && !!chosen && !paid.has(chosen.id);

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-8 px-4 py-10 sm:px-8">
      <header>
        <Link href="/" className="text-sm font-semibold text-violet-700 hover:underline dark:text-violet-300">
          ← All pages
        </Link>
        <h1 className="mt-3 text-3xl font-bold tracking-tight">
          {holiday.title} {holiday.emoji}
        </h1>
        <p className="mt-1 text-zinc-600 dark:text-zinc-400">{holiday.intro}</p>
      </header>

      <section aria-label="Pick your pages" className="flex flex-col gap-5 rounded-2xl border-2 border-zinc-200 p-4 sm:p-5 dark:border-zinc-800">
        <div className="flex flex-col gap-2">
          <h2 className="text-lg font-bold">1. Who&apos;s coloring?</h2>
          <div role="radiogroup" aria-label="Age" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {(["young", "older", "teen"] as const).map((a) => (
              <ChoiceTile
                key={a}
                th={th}
                checked={age === a}
                onPick={() => age !== a && chooseAge(a)}
                art={a === "teen" ? "🧑" : a === "older" ? "👦" : "🧒"}
                title={a === "teen" ? "Ages 10+" : a === "older" ? "Ages 7–9" : "Ages 5–6"}
                detail={
                  a === "teen"
                    ? `${holiday.teen.designs.length} hardest pages, the most shapes`
                    : a === "older"
                      ? `${holiday.older.designs.length} harder pages, smaller shapes`
                      : `${holiday.designs.length} pages, bigger shapes`
                }
                row
              />
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <h2 className="text-lg font-bold">2. What&apos;s in each shape?</h2>
          <div
            role="radiogroup"
            aria-label="Numbers or math problems"
            className={`grid grid-cols-1 gap-3 ${PROBLEMS_FOR[age].length === 4 ? "sm:grid-cols-4" : "sm:grid-cols-3"}`}
          >
            {PROBLEMS_FOR[age].map((p) => (
              <ChoiceTile key={p} th={th} checked={problems === p} onPick={() => problems !== p && chooseProblems(p)} {...PROBLEM_TILES[p]} row />
            ))}
          </div>
          {math && (
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              {answersInKey
                ? "Every shape has a problem. Solve it, then find its answer in the color key: that's the color to use."
                : "Every shape has an adding or take-away problem. Its answer is the color's number."}
            </p>
          )}
        </div>
      </section>

      <section className={`flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center ${th.banner}`}>
        <div className="flex-1">
          <p className={`font-bold ${th.bannerTitle}`}>{holiday.emoji} Get all {DESIGNS.length} pages for {priceLabel(set.bundle)}</p>
          <p className={`text-sm ${th.bannerText}`}>
            Every design in one PDF, each with its color key: {separately} if bought one by one.
          </p>
        </div>
        <button
          type="button"
          disabled={busyAll}
          onClick={() => (paymentsOn && !allPaid ? setPayingAll(true) : downloadAll())}
          className={`shrink-0 rounded-full px-5 py-2 font-semibold text-white transition-colors disabled:opacity-60 ${th.button}`}
        >
          {busyAll ? "Preparing all the pages…" : paymentsOn && !allPaid ? `Buy all ${DESIGNS.length}: ${priceLabel(set.bundle)}` : `Download all ${DESIGNS.length}`}
        </button>
      </section>
      {payingAll && (
        <Checkout
          product={set.bundle}
          onClose={() => setPayingAll(false)}
          onPaid={() => {
            setPaid(new Set(DESIGNS.map((d) => d.id)));
            setPayingAll(false);
            downloadAll();
          }}
        />
      )}

      <div className="-mb-4 flex items-center justify-end gap-2">
        <span className="text-sm text-zinc-500">Show all:</span>
        <div role="radiogroup" aria-label="Show all pictures" className="flex rounded-full border-2 border-zinc-200 p-0.5 dark:border-zinc-800">
          {[false, true].map((on) => (
            <button
              key={String(on)}
              type="button"
              role="radio"
              aria-checked={allNumbered === on}
              onClick={() => allNumbered !== on && showAll(on)}
              className={`rounded-full px-3 py-1 text-sm font-semibold transition-colors ${
                allNumbered === on ? th.on : `text-zinc-600 dark:text-zinc-400 ${th.hoverText}`
              }`}
            >
              {on ? (math ? "With problems" : "With numbers") : "Colored"}
            </button>
          ))}
        </div>
      </div>

      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {DESIGNS.map((d) => {
          const showNumbers = !!numbered[d.id];
          const thumb = thumbs[thumbKey(d, problems)];
          return (
            <li
              key={d.id}
              className={`flex flex-col gap-2 rounded-2xl border-2 bg-white p-2 transition-colors dark:bg-zinc-900 ${
                chosen?.id === d.id ? th.chosen : `border-zinc-200 dark:border-zinc-800 ${th.hoverBorder}`
              }`}
            >
              <button
                type="button"
                onClick={() => choose(d)}
                aria-pressed={chosen?.id === d.id}
                aria-label={`Open ${d.title}`}
                className="relative aspect-square w-full overflow-hidden rounded-xl bg-white"
                {...noSaving}
              >
                {showNumbers && thumb && <Watermark tile={80} />}
                {showNumbers && thumb ? (
                  // eslint-disable-next-line @next/next/no-img-element -- drawn on the page
                  <img src={thumb} alt="" draggable={false} className="h-full w-full" />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element -- a small inline drawing
                  <img src={previewUrl(d)} alt="" className={`h-full w-full ${showNumbers ? "opacity-30" : ""}`} />
                )}
                {showNumbers && !thumb && (
                  <span className="absolute inset-0 grid place-items-center">
                    <span className={`h-7 w-7 animate-spin rounded-full border-4 ${th.spinner}`} aria-hidden />
                  </span>
                )}
              </button>
              <div className="flex items-center justify-between gap-2 px-1">
                <span className="text-sm font-semibold">{d.title}</span>
                <button
                  type="button"
                  aria-pressed={showNumbers}
                  onClick={() => toggleNumbers(d)}
                  className={`shrink-0 rounded-full border-2 border-zinc-300 px-2.5 py-0.5 text-xs font-semibold text-zinc-700 transition-colors dark:border-zinc-700 dark:text-zinc-300 ${th.hoverBorderStrong}`}
                >
                  {showNumbers ? "Colored" : math ? "Math" : "Numbers"}
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      {chosen && (
        <section ref={pageRef} className="flex scroll-mt-4 flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-bold">{chosen.title}</h2>
            {made && (
              <span className="text-sm text-zinc-500">
                {made.page.shapes} shapes · {made.page.key.length} colors
              </span>
            )}
            <div className="ml-auto flex flex-wrap gap-2">
              <button
                type="button"
                aria-pressed={colored}
                disabled={!made}
                onClick={() => setColored(!colored)}
                className={`rounded-full border-2 border-zinc-300 px-4 py-1.5 text-sm font-semibold text-zinc-700 transition-colors disabled:opacity-40 dark:border-zinc-700 dark:text-zinc-300 ${th.hoverBorderStrong}`}
              >
                {colored ? (math ? "Show math" : "Show numbers") : "Show finished"}
              </button>
              <button
                type="button"
                disabled={!made || !!busy}
                onClick={() => (mustPay ? setPaying(true) : download())}
                className={`rounded-full px-5 py-1.5 text-sm font-semibold text-white transition-colors disabled:opacity-40 ${th.button}`}
              >
                {busy ?? `Download PDF (Letter)${mustPay ? `: ${priceLabel(set.product)}` : ""}`}
              </button>
            </div>
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          {paying && made && (
            <Checkout
              product={set.product}
              onClose={() => setPaying(false)}
              onPaid={() => {
                setPaid((p) => new Set(p).add(made.design.id));
                setPaying(false);
                download(made);
              }}
            />
          )}
          <div className="relative mx-auto aspect-square w-full max-w-xl overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800" {...noSaving}>
            {made && !(paid.has(made.design.id)) && <Watermark />}
            {made ? (
              <canvas ref={canvasRef} className="h-full w-full rounded-xl" aria-label={`${chosen.title} color-by-number page`} />
            ) : (
              <div className="absolute inset-0 grid place-items-center">
                <span className={`h-8 w-8 animate-spin rounded-full border-4 ${th.spinner}`} aria-hidden />
              </div>
            )}
          </div>
          {made && math && (
            <p className="text-center text-sm text-zinc-600 dark:text-zinc-400">
              {answersInKey ? "Solve each problem, then find its answer in the key: that's the color to use." : "Solve each problem: its answer is the number of the color to use."}
            </p>
          )}
          {made && (
            <ul className="flex flex-wrap justify-center gap-3" aria-label="Color key">
              {shown(made).page.key.map(({ n, rgb, markerCode }) => (
                <li key={n} className="flex items-center gap-1.5">
                  <span className="h-7 w-7 rounded-md border border-zinc-300" style={{ background: `rgb(${rgb.join(",")})` }} />
                  <span className="font-semibold">{shown(made).page.answers?.[n - 1] ?? n}{markerCode ? ` · ${markerCode}` : ""}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </main>
  );
}

/** One choice of a "Pick your pages" step: a big tile, with a check when it's the one chosen. */
function ChoiceTile({ th, checked, onPick, art, title, detail, row = false }: {
  th: HolidayTheme;
  checked: boolean;
  onPick: () => void;
  art: string;
  title: string;
  detail: string;
  /** On a phone, laid out as a row (its picture beside the words), the tiles stacked. */
  row?: boolean;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      onClick={onPick}
      className={`relative flex rounded-xl border-2 p-3 text-left transition-colors ${
        row ? "flex-row items-center gap-3 pr-10 sm:flex-col sm:items-start sm:gap-0.5 sm:pr-3" : "flex-col items-start gap-0.5"
      } ${
        checked ? `${th.chosen} ${th.banner}` : `border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900 ${th.hoverBorder}`
      }`}
    >
      {checked && (
        <span className={`absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-full text-sm font-bold ${th.on}`} aria-hidden>
          ✓
        </span>
      )}
      <span className={`font-bold leading-tight ${row ? "w-12 shrink-0 text-lg sm:w-auto sm:text-2xl" : "text-2xl"}`} aria-hidden>
        {art}
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="font-bold">{title}</span>
        <span className="text-sm text-zinc-600 dark:text-zinc-400">{detail}</span>
      </span>
    </button>
  );
}
