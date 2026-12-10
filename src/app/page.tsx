import Link from "next/link";
import { priceLabel } from "@/lib/price";

/** The kinds of pages on offer, one bubble each. Add a bubble here for each new kind. */
const CHOICES = [
  {
    href: "/photo",
    emoji: "📷",
    title: "Personalized color by number",
    blurb: "Turn your own photo into a printable page: family, pets, anything you love.",
    price: priceLabel("photo"),
    tint: "bg-violet-100 text-violet-950 hover:bg-violet-200 dark:bg-violet-950 dark:text-violet-100 dark:hover:bg-violet-900",
  },
  {
    href: "/mural",
    emoji: "🧩",
    title: "Group mural",
    blurb: "One photo split across 2 to 36 sheets. Everyone colors a piece, then put it together!",
    price: `from ${priceLabel("mural-2")}`,
    tint: "bg-sky-100 text-sky-950 hover:bg-sky-200 dark:bg-sky-950 dark:text-sky-100 dark:hover:bg-sky-900",
  },
  {
    href: "/seasonal",
    emoji: "🗓️",
    title: "Seasonal pages",
    blurb: "Twelve monthly color-by-number pictures, about 30 minutes each. One Letter-size page per month.",
    price: null,
    tint: "bg-rose-100 text-rose-950 hover:bg-rose-200 dark:bg-rose-950 dark:text-rose-100 dark:hover:bg-rose-900",
  },
  {
    href: "/halloween",
    emoji: "🎃",
    title: "Halloween pages",
    blurb: "Ready-made Halloween pictures to print and color: 15 for ages 5–6, plus 10 each for ages 7–9 and 10+. Choose numbers or age-appropriate math problems.",
    price: priceLabel("halloween"),
    tint: "bg-orange-100 text-orange-950 hover:bg-orange-200 dark:bg-orange-950 dark:text-orange-100 dark:hover:bg-orange-900",
  },
  {
    href: "/thanksgiving",
    emoji: "🦃",
    title: "Thanksgiving pages",
    blurb: "Ready-made Thanksgiving pictures to print and color: 15 for ages 5–6, plus 10 each for ages 7–9 and 10+. Choose numbers or age-appropriate math problems.",
    price: priceLabel("thanksgiving"),
    tint: "bg-amber-100 text-amber-950 hover:bg-amber-200 dark:bg-amber-950 dark:text-amber-100 dark:hover:bg-amber-900",
  },
  {
    href: "/christmas",
    emoji: "🎄",
    title: "Christmas pages",
    blurb: "Ready-made Christmas pictures to print and color: 15 for ages 5–6, plus 10 each for ages 7–9 and 10+. Choose numbers or age-appropriate math problems.",
    price: priceLabel("christmas"),
    tint: "bg-emerald-100 text-emerald-950 hover:bg-emerald-200 dark:bg-emerald-950 dark:text-emerald-100 dark:hover:bg-emerald-900",
  },
];

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-8 px-4 py-10 sm:px-8">
      <header className="text-center">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Color by Number</h1>
        <p className="mt-2 text-zinc-600 dark:text-zinc-400">Printable color-by-number pages. What would you like to color?</p>
      </header>
      <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {CHOICES.map((c) => (
          <li key={c.href}>
            <Link
              href={c.href}
              className={`flex h-full flex-col items-center gap-3 rounded-[2rem] px-6 py-8 text-center shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${c.tint}`}
            >
              <span className="text-6xl" aria-hidden>
                {c.emoji}
              </span>
              <span className="text-xl font-bold">{c.title}</span>
              <span className="opacity-80">{c.blurb}</span>
              {c.price && <span className="mt-auto rounded-full bg-white/70 px-3 py-1 text-sm font-semibold dark:bg-black/30">{c.price.startsWith("from") ? c.price : `${c.price} a page`}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
