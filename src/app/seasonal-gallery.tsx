"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { drawHalloweenPage, makeHalloweenPage } from "@/lib/halloween/make";
import { makePage, type Photo } from "@/lib/make-page";
import { drawPage, type Page } from "@/lib/page";
import { pagePdf, pagesPdf, saveFile, type DrawSheet } from "@/lib/page-pdf";
import { fitOnPaper, fontFraction, type Fit } from "@/lib/print";
import { SEASONAL_PAGES, type SeasonalPageEntry } from "@/lib/seasonal";
import { closestDeliMarker } from "@/lib/marker-colors";
import { Checkout, paymentsOn } from "@/app/checkout";
import { priceLabel } from "@/lib/price";

interface MadeSeasonalPage {
  page: Page;
  fit: Fit;
  draw: DrawSheet;
}

async function makeSeasonalPage(entry: SeasonalPageEntry): Promise<MadeSeasonalPage> {
  if (entry.src) {
    const response = await fetch(entry.src);
    if (!response.ok) throw new Error("The seasonal picture couldn't be loaded");
    const file = await response.blob();
    // Seasonal illustrations are whole scenes, so don't run portrait/subject detection.
    const photo: Photo = {
      file,
      full: await createImageBitmap(file, { imageOrientation: "from-image" }),
      frame: null,
      found: new Map(),
    };
    const made = await makePage(photo, {
      printSize: "letter",
      // Keep small details such as the skaters' legs in this adult-level page.
      difficulty: "expert",
      maxShapes: 300,
      paletteSize: entry.paletteSize,
      faces: false,
      zoomOut: true,
      ownColors: false,
    });
    // Match only seasonal pages to the user's Deli marker set. Merge colors that resolve
    // to the same marker, and update each region's number to the resulting key entry.
    const byMarker = new Map<string, { n: number; rgb: [number, number, number]; markerCode: string }>();
    const oldToNew = new Map<number, number>();
    for (const key of made.page.key) {
      const marker = closestDeliMarker(key.rgb);
      let entry = byMarker.get(marker.code);
      if (!entry) {
        entry = { n: byMarker.size + 1, rgb: marker.rgb, markerCode: marker.code };
        byMarker.set(marker.code, entry);
      }
      oldToNew.set(key.n, entry.n);
    }
    made.page.key = [...byMarker.values()];
    made.page.numbers = made.page.numbers.map((layer) => Uint8Array.from(layer, (n) => n ? (oldToNew.get(n) ?? n) : 0));
    const draw: DrawSheet = entry.id === "seasonal-november"
      ? (canvas, page, view, scale) => {
          drawPage(canvas, page, view, scale);
          // Preserve the turkey's small eye, which is lost when its tiny source detail
          // gets simplified into the surrounding plumage.
          const ctx = canvas.getContext("2d");
          if (!ctx) return;
          const x = canvas.width * (261 / 332);
          const y = canvas.height * (187 / 500);
          ctx.save();
          ctx.fillStyle = view === "colored" ? "#D9A86C" : "#FFFFFF";
          ctx.strokeStyle = "#222222";
          ctx.lineWidth = Math.max(1, canvas.width * 0.003);
          ctx.beginPath();
          ctx.ellipse(x, y, canvas.width * 0.021, canvas.height * 0.011, -0.08, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#25180F";
          ctx.beginPath();
          ctx.ellipse(x, y, canvas.width * 0.012, canvas.height * 0.008, -0.08, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#FFF8E8";
          ctx.beginPath();
          ctx.arc(x + canvas.width * 0.004, y - canvas.height * 0.003, canvas.width * 0.003, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      : drawPage;
    return { page: made.page, fit: made.fit, draw };
  }
  const design = entry.design!;
  const fit = fitOnPaper(400 / (design.height ?? 400), "letter");
  const made = await makeHalloweenPage(design, fontFraction(fit.w));
  return {
    page: made.page,
    fit,
    draw: (canvas, _page, view, scale) => drawHalloweenPage(canvas, made, view, scale),
  };
}

export function SeasonalGallery() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [selected, setSelected] = useState<SeasonalPageEntry | null>(null);
  const [made, setMade] = useState<MadeSeasonalPage | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [paid, setPaid] = useState<Set<string>>(new Set());
  const [paidAll, setPaidAll] = useState(false);
  const [paying, setPaying] = useState(false);
  const [payingAll, setPayingAll] = useState(false);

  useEffect(() => {
    if (made && canvasRef.current) void made.draw(canvasRef.current, made.page, revealed ? "colored" : "outline", 1);
  }, [made, revealed]);

  async function choose(entry: SeasonalPageEntry) {
    setSelected(entry);
    setMade(null);
    setRevealed(false);
    setError(null);
    setBusy("Making your color-by-number page…");
    await new Promise((resolve) => setTimeout(resolve, 20));
    try {
      setMade(await makeSeasonalPage(entry));
    } catch {
      setError("Sorry, this seasonal page couldn't be made. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  async function download() {
    if (!made || !selected) return;
    setBusy("Preparing your Letter-size PDF…");
    setError(null);
    await new Promise((resolve) => setTimeout(resolve, 20));
    try {
      const pdf = await pagePdf(
        made.page,
        made.fit,
        made.draw,
      );
      saveFile(pdf, `seasonal-${selected.month.toLowerCase()}.pdf`);
    } catch {
      setError("Sorry, the PDF couldn't be prepared. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  async function downloadAll() {
    setBusy("Preparing all 12 Letter-size PDFs…");
    setError(null);
    await new Promise((resolve) => setTimeout(resolve, 20));
    try {
      const madePages: MadeSeasonalPage[] = [];
      for (const entry of SEASONAL_PAGES) {
        setBusy(`Preparing ${entry.month}…`);
        madePages.push(await makeSeasonalPage(entry));
      }
      const pdf = await pagesPdf(madePages.map(({ page, fit, draw }) => ({ page, fit, draw })));
      saveFile(pdf, "adult-seasonal-pages-all-12-months.pdf");
    } catch {
      setError("Sorry, the seasonal collection couldn't be prepared. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-7 px-4 py-10 sm:px-8">
      <header>
        <Link href="/" className="text-sm font-semibold text-violet-700 hover:underline dark:text-violet-300">← All pages</Link>
        <h1 className="mt-3 text-3xl font-bold tracking-tight">Adult Seasonal Color by Number 🌷</h1>
        <p className="mt-2 text-zinc-600 dark:text-zinc-400">
          Pick a month to color its seasonal picture. Each page takes about 30 minutes and prints on one Letter-size sheet.
        </p>
      </header>

      <section className="flex flex-col gap-3 rounded-2xl bg-rose-50 p-4 dark:bg-rose-950/40 sm:flex-row sm:items-center">
        <div className="flex-1">
          <p className="font-bold text-rose-950 dark:text-rose-100">Get all 12 adult seasonal pages for {priceLabel("seasonal-all")}</p>
          <p className="text-sm text-rose-900/80 dark:text-rose-200/80">Each month includes its Letter-size page and color key. Save $8 compared with buying all 12 separately.</p>
        </div>
        <button
          type="button"
          disabled={!!busy}
          onClick={() => (paymentsOn && !paidAll ? setPayingAll(true) : void downloadAll())}
          className="shrink-0 rounded-full bg-rose-700 px-5 py-2 font-semibold text-white transition hover:bg-rose-800 disabled:opacity-60"
        >
          {busy?.startsWith("Preparing all") ? busy : paymentsOn && !paidAll ? `Buy all 12: ${priceLabel("seasonal-all")}` : "Download all 12"}
        </button>
      </section>
      {payingAll && (
        <Checkout
          product="seasonal-all"
          onClose={() => setPayingAll(false)}
          onPaid={() => {
            setPaidAll(true);
            setPayingAll(false);
            void downloadAll();
          }}
        />
      )}

      <section aria-label="Choose a month" className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
        {SEASONAL_PAGES.map((entry) => (
          <button
            key={entry.id}
            type="button"
            onClick={() => void choose(entry)}
            aria-pressed={selected?.id === entry.id}
            className={`flex min-h-36 flex-col items-center justify-center gap-2 rounded-2xl border-2 p-4 text-center transition hover:-translate-y-0.5 hover:shadow-sm ${
              selected?.id === entry.id
                ? "border-violet-500 bg-violet-50 dark:bg-violet-950/40"
                : "border-zinc-200 bg-white hover:border-violet-300 dark:border-zinc-800 dark:bg-zinc-950"
            }`}
          >
            <span className="text-4xl" aria-hidden>{entry.emoji}</span>
            <span className="font-bold">{entry.month}</span>
            <span className="text-sm text-zinc-600 dark:text-zinc-400">{entry.title}</span>
            <span className="text-xs text-zinc-500">About 30 minutes</span>
          </button>
        ))}
      </section>

      {busy && <p role="status" className="text-center font-medium text-violet-700 dark:text-violet-300">{busy}</p>}
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800 dark:bg-red-950 dark:text-red-200">{error}</p>}

      {made && selected && (
        <section className="flex flex-col items-center gap-4 rounded-2xl border border-zinc-200 p-4 dark:border-zinc-800 sm:p-6">
          <div className="w-full text-center">
            <h2 className="text-xl font-bold">{selected.month}: {selected.title}</h2>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">One Letter-size color-by-number page with its color key and finished picture.</p>
          </div>
          <canvas ref={canvasRef} className="h-auto w-full max-w-2xl rounded-md border border-zinc-200 dark:border-zinc-700" aria-label={revealed ? `${selected.title}, finished picture` : `${selected.title}, numbered color-by-number page`} />
          <div className="grid w-full max-w-2xl grid-cols-4 gap-2 sm:grid-cols-6">
            {made.page.key.map(({ n, rgb, markerCode }) => (
              <div key={n} className="flex items-center gap-2 rounded-lg border border-zinc-200 px-2 py-1.5 text-sm dark:border-zinc-700">
                <span className="h-5 w-5 shrink-0 rounded border border-zinc-300" style={{ backgroundColor: `rgb(${rgb.join(",")})` }} />
                <span className="font-mono font-semibold">{n}{markerCode ? ` · ${markerCode}` : ""}</span>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap justify-center gap-3">
            <button type="button" onClick={() => setRevealed((v) => !v)} className="rounded-full border border-zinc-300 px-5 py-2 font-semibold hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800">
              {revealed ? "Show numbered page" : "Show finished picture"}
            </button>
            <button
              type="button"
              onClick={() => (paymentsOn && !paidAll && !paid.has(selected.id) ? setPaying(true) : void download())}
              disabled={!!busy}
              className="rounded-full bg-violet-600 px-5 py-2 font-semibold text-white hover:bg-violet-700 disabled:opacity-60"
            >
              {busy?.startsWith("Preparing your") ? busy : paymentsOn && !paidAll && !paid.has(selected.id) ? `Buy this page: ${priceLabel("seasonal")}` : "Download Letter-size PDF"}
            </button>
          </div>
          {paying && (
            <Checkout
              product="seasonal"
              onClose={() => setPaying(false)}
              onPaid={() => {
                setPaid((previous) => new Set(previous).add(selected.id));
                setPaying(false);
                void download();
              }}
            />
          )}
        </section>
      )}
    </main>
  );
}
