// The site owner's review page: reads the fix reports and shared photos, which the public key
// can't. Server only: it uses the project's secret key (SUPABASE_SECRET_KEY) and a password
// (REVIEW_PASSWORD), both set in the hosting's environment settings, never in the code.

import { createHash, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { UNCOUNTED_PAGES } from "@/lib/feedback";

const SUPABASE_URL = "https://axdbxneqepcrlpfmwtjv.supabase.co";
const BUCKET = "shared-photos";
/** How long a photo link on the review page works, in seconds. */
const PHOTO_LINK_SECONDS = 60 * 60;
export const REVIEW_COOKIE = "review";

/** What's missing before the page can work (environment settings), or null. */
export function reviewSetupMissing(): string[] | null {
  const missing = ["SUPABASE_SECRET_KEY", "REVIEW_PASSWORD"].filter((name) => !process.env[name]);
  return missing.length ? missing : null;
}

/** The cookie value that proves the password was entered (a hash, not the password). */
export function passwordToken(password: string): string {
  return createHash("sha256").update(`color-by-number review:${password}`).digest("hex");
}

/** Whether `token` matches the review password's. */
export function tokenOk(token: string | undefined): boolean {
  const password = process.env.REVIEW_PASSWORD;
  if (!password || !token) return false;
  const want = Buffer.from(passwordToken(password));
  const got = Buffer.from(token);
  return want.length === got.length && timingSafeEqual(want, got);
}

/** Whether this request comes from someone who entered the review password. */
export async function signedIn(): Promise<boolean> {
  return tokenOk((await cookies()).get(REVIEW_COOKIE)?.value);
}

function headers(): Record<string, string> {
  const key = process.env.SUPABASE_SECRET_KEY!;
  // New secret keys go in `apikey`; an older service-role key (a JWT) also as a bearer token.
  return key.startsWith("eyJ") ? { apikey: key, Authorization: `Bearer ${key}` } : { apikey: key };
}

export interface Fix {
  tool?: string;
  part?: string;
  parts?: string[];
  how?: string;
  from_rgb?: number[];
  to_rgb?: number[];
  at?: number[];
}

export interface Report {
  id: string;
  created_at: string;
  device: string | null;
  print_size: string | null;
  difficulty: string | null;
  people: number | null;
  faces: number | null;
  shapes_before: number | null;
  colors_before: number | null;
  note: string | null;
  photo_path: string | null;
  fixes: Fix[];
  reviewed_at: string | null;
}

/** The reports, newest first: only the new ones (not yet marked reviewed) unless `all`. */
export async function loadReports(all: boolean): Promise<Report[]> {
  const fields = "id,created_at,device,print_size,difficulty,people,faces,shapes_before,colors_before,note,photo_path,fixes,reviewed_at";
  const filter = all ? "" : "&reviewed_at=is.null";
  const res = await fetch(`${SUPABASE_URL}/rest/v1/fix_reports?select=${fields}${filter}&order=created_at.desc&limit=200`, {
    headers: headers(),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Couldn't load the reports (${res.status}).`);
  return res.json();
}

/** A link to a shared photo that works for an hour; with `download`, it saves the file. */
export async function photoLink(path: string, download = false): Promise<string | null> {
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/sign/${BUCKET}/${path}`, {
    method: "POST",
    headers: { ...headers(), "Content-Type": "application/json" },
    body: JSON.stringify({ expiresIn: PHOTO_LINK_SECONDS }),
    cache: "no-store",
  });
  if (!res.ok) return null;
  const { signedURL } = (await res.json()) as { signedURL?: string };
  if (!signedURL) return null;
  const url = `${SUPABASE_URL}/storage/v1${signedURL}`;
  return download ? `${url}&download=${encodeURIComponent(path.split("/").pop() ?? "photo.jpg")}` : url;
}

export interface VisitStats {
  /** Visits in the last `days` days, today's, and the counts by where people came from. */
  days: number;
  total: number;
  today: number;
  bySource: [string, number][];
  byPage: [string, number][];
  /** Counting started later than `days` ago (the counts were reset): when, else undefined. */
  since?: string;
  /** People who made a page from a photo (see countTry): how many, today's, and of what. */
  tried: number;
  triedToday: number;
  triedByKind: [string, number][];
}

/** Visits are counted from here on (the counts were reset then; older visits are kept, just not counted). */
const VISITS_COUNTED_FROM = "2026-10-17T16:48:00Z";

/** When the owner last reset the counts (from the review page's button), if ever. */
async function countsResetAt(): Promise<string | null> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/review_settings?key=eq.counts_reset_at&select=value`, { headers: headers(), cache: "no-store" });
  if (!res.ok) return null;
  const rows = (await res.json()) as { value: string }[];
  return rows[0]?.value ?? null;
}

/** Starts the visit and try counts over from now (nothing is deleted; older ones just aren't counted). */
export async function resetCounts(): Promise<void> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/review_settings?on_conflict=key`, {
    method: "POST",
    headers: { ...headers(), "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ key: "counts_reset_at", value: new Date().toISOString(), updated_at: new Date().toISOString() }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Couldn't reset the counts (${res.status}).`);
}

/** How many people visited lately, and where from (Facebook, Instagram, a shared link…). */
export async function loadVisitStats(days = 7): Promise<VisitStats> {
  const lastDays = new Date(Date.now() - days * 86_400_000).toISOString();
  const reset = (await countsResetAt()) ?? VISITS_COUNTED_FROM;
  const countedFrom = reset > VISITS_COUNTED_FROM ? reset : VISITS_COUNTED_FROM;
  const since = lastDays > countedFrom ? lastDays : countedFrom;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/visits?select=source,page,created_at&created_at=gte.${since}&limit=50000`, {
    headers: headers(),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Couldn't load the visits (${res.status}).`);
  // Visits counted on the review, privacy and terms pages before those stopped counting.
  const rows = ((await res.json()) as { source: string | null; page: string | null; created_at: string }[]).filter(
    (r) => r.source !== "keepalive" && !UNCOUNTED_PAGES.some((p) => r.page === p || r.page?.startsWith(p + "/")),
  );
  // "Today" in the owner's time zone.
  const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { timeZone: "America/Denver" });
  const today = day(new Date().toISOString());
  const count = (key: (r: (typeof rows)[number]) => string) => {
    const m = new Map<string, number>();
    for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1]);
  };
  // Tries: pages made from a photo, counted since the same time (none before tries were counted).
  const triesRes = await fetch(`${SUPABASE_URL}/rest/v1/tries?select=kind,print_size,created_at&created_at=gte.${since}&limit=50000`, {
    headers: headers(),
    cache: "no-store",
  });
  const tries = triesRes.ok ? ((await triesRes.json()) as { kind: string | null; print_size: string | null; created_at: string }[]) : [];
  const kinds = new Map<string, number>();
  for (const t of tries) {
    const k = t.kind === "photo" ? `Photo, ${t.print_size ?? "?"}` : t.kind === "mural-gallery" ? "Mural, a gallery picture" : `Mural, ${t.print_size ?? "?"}`;
    kinds.set(k, (kinds.get(k) ?? 0) + 1);
  }
  return {
    tried: tries.length,
    triedToday: tries.filter((t) => day(t.created_at) === today).length,
    triedByKind: [...kinds].sort((a, b) => b[1] - a[1]),
    days,
    total: rows.length,
    today: rows.filter((r) => day(r.created_at) === today).length,
    bySource: count((r) => r.source ?? "not tracked yet"),
    byPage: count((r) => r.page ?? "?"),
    since: since === countedFrom ? since : undefined,
  };
}

/** Marks a report reviewed (or new again). */
export async function setReviewed(id: string, reviewed: boolean): Promise<void> {
  await setManyReviewed([id], reviewed);
}

/** Marks several reports reviewed (or new again) at once. */
export async function setManyReviewed(ids: string[], reviewed: boolean): Promise<void> {
  const ok = ids.filter((id) => /^[0-9a-f-]{36}$/.test(id));
  if (!ok.length) return;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/fix_reports?id=in.(${ok.join(",")})`, {
    method: "PATCH",
    headers: { ...headers(), "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({ reviewed_at: reviewed ? new Date().toISOString() : null }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Couldn't update the report (${res.status}).`);
}
