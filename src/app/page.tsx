import Link from "next/link";
import { priceLabel } from "@/lib/price";

type Choice = {
  href: string;
  emoji: string;
  title: string;
  blurb: string;
  price: string | null;
  priceDisplay?: string;
  tint: string;
};

const PERSONALIZED_CHOICES: Choice[] = [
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
];

const ADULT_SEASONAL: Choice = {
  href: "/seasonal",
  emoji: "🗓️",
  title: "Twelve monthly pages",
  blurb: "Twelve detailed monthly pictures, about 30 minutes each, printed on Letter-size paper.",
  price: priceLabel("seasonal"),
  priceDisplay: `${priceLabel("seasonal")} each · ${priceLabel("seasonal-all")} for all 12`,
  tint: "bg-rose-100 text-rose-950 hover:bg-rose-200 dark:bg-rose-950 dark:text-rose-100 dark:hover:bg-rose-900",
};

const KIDS_HOLIDAY_CHOICES: Choice[] = [
  {
    href: "/halloween",
    emoji: "🎃",
    title: "Halloween pages",
    blurb: "Ready-made Halloween pictures for ages 5–6, 7–9, and 10+. Choose numbers or age-appropriate math problems.",
    price: priceLabel("halloween"),
    priceDisplay: `${priceLabel("halloween")} each · ${priceLabel("halloween-all")} for all in one age range`,
    tint: "bg-orange-100 text-orange-950 hover:bg-orange-200 dark:bg-orange-950 dark:text-orange-100 dark:hover:bg-orange-900",
  },
  {
    href: "/thanksgiving",
    emoji: "🦃",
    title: "Thanksgiving pages",
    blurb: "Ready-made Thanksgiving pictures for ages 5–6, 7–9, and 10+. Choose numbers or age-appropriate math problems.",
    price: priceLabel("thanksgiving"),
    priceDisplay: `${priceLabel("thanksgiving")} each · ${priceLabel("thanksgiving-all")} for all in one age range`,
    tint: "bg-amber-100 text-amber-950 hover:bg-amber-200 dark:bg-amber-950 dark:text-amber-100 dark:hover:bg-amber-900",
  },
  {
    href: "/christmas",
    emoji: "🎄",
    title: "Christmas pages",
    blurb: "Ready-made Christmas pictures for ages 5–6, 7–9, and 10+. Choose numbers or age-appropriate math problems.",
    price: priceLabel("christmas"),
    priceDisplay: `${priceLabel("christmas")} each · ${priceLabel("christmas-all")} for all in one age range`,
    tint: "bg-emerald-100 text-emerald-950 hover:bg-emerald-200 dark:bg-emerald-950 dark:text-emerald-100 dark:hover:bg-emerald-900",
  },
];

function ChoiceCard({ choice }: { choice: Choice }) {
  return (
    <li>
      <Link
        href={choice.href}
        className={`flex h-full flex-col items-center gap-3 rounded-[2rem] px-6 py-8 text-center shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${choice.tint}`}
      >
        <span className="text-6xl" aria-hidden>{choice.emoji}</span>
        <span className="text-xl font-bold">{choice.title}</span>
        <span className="opacity-80">{choice.blurb}</span>
        {choice.price && (
          <span className="mt-auto rounded-full bg-white/70 px-3 py-1 text-sm font-semibold dark:bg-black/30">
            {choice.priceDisplay ?? (choice.price.startsWith("from") ? choice.price : `${choice.price} a page`)}
          </span>
        )}
      </Link>
    </li>
  );
}

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-10 px-4 py-10 sm:px-8">
      <header className="text-center">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Color by Number</h1>
        <p className="mt-2 text-zinc-600 dark:text-zinc-400">Printable color-by-number pages. What would you like to color?</p>
      </header>

      <section aria-labelledby="personalized-heading">
        <h2 id="personalized-heading" className="mb-4 text-xl font-bold tracking-tight">Make a page of your own</h2>
        <ul className="grid gap-5 sm:grid-cols-2">
          {PERSONALIZED_CHOICES.map((choice) => <ChoiceCard key={choice.href} choice={choice} />)}
        </ul>
      </section>

      <section aria-labelledby="adult-seasonal-heading">
        <h2 id="adult-seasonal-heading" className="mb-4 text-xl font-bold tracking-tight">Adult seasonal pages</h2>
        <ul className="grid gap-5 sm:grid-cols-2">
          <ChoiceCard choice={ADULT_SEASONAL} />
        </ul>
      </section>

      <section aria-labelledby="kids-holidays-heading">
        <h2 id="kids-holidays-heading" className="mb-1 text-xl font-bold tracking-tight">Kids holiday pages</h2>
        <p className="mb-4 text-sm text-zinc-600 dark:text-zinc-400">Pick a holiday, then choose an age range and coloring style.</p>
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {KIDS_HOLIDAY_CHOICES.map((choice) => <ChoiceCard key={choice.href} choice={choice} />)}
        </ul>
      </section>
    </main>
  );
}
