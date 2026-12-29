/**
 * Today's exchange rate helper for overseas assets, looked up from public reference rates.
 * Sends only the currency code: no amounts, accounts, or other plan data leave the browser.
 */

import { HAS_ACCOUNTS } from "../edition";

export const COMMON_CURRENCIES: { code: string; name: string }[] = [
  { code: "INR", name: "Indian rupee" },
  { code: "EUR", name: "Euro" },
  { code: "GBP", name: "British pound" },
  { code: "CAD", name: "Canadian dollar" },
  { code: "AUD", name: "Australian dollar" },
  { code: "JPY", name: "Japanese yen" },
  { code: "CHF", name: "Swiss franc" },
  { code: "SGD", name: "Singapore dollar" },
  { code: "MXN", name: "Mexican peso" },
  { code: "NZD", name: "New Zealand dollar" },
  { code: "HKD", name: "Hong Kong dollar" },
  { code: "KRW", name: "South Korean won" },
  { code: "BRL", name: "Brazilian real" },
  { code: "SEK", name: "Swedish krona" },
  { code: "NOK", name: "Norwegian krone" },
  { code: "DKK", name: "Danish krone" },
  { code: "PLN", name: "Polish zloty" },
  { code: "ZAR", name: "South African rand" },
  { code: "TRY", name: "Turkish lira" },
  { code: "CNY", name: "Chinese yuan" },
  { code: "AED", name: "UAE dirham" },
];

export type FxRateResult =
  | { ok: true; usdPerUnit: number; date: string; source: string }
  | { ok: false; error: string };

const FALLBACK_ERROR = "Could not look up today's rate — enter it manually";
const TIMEOUT_MS = 6000;

type CachedRate = { usdPerUnit: number; date: string; source: string };
const cache = new Map<string, CachedRate>();

/** Clears the in-memory rate cache. For tests. */
export function clearFxCache(): void {
  cache.clear();
}

const today = (): string => new Date().toISOString().slice(0, 10);

/**
 * Looks up how many US dollars one unit of `currencyCode` buys today.
 * Uses the public Frankfurter API (European Central Bank reference rates) and a 6-second timeout.
 */
export async function lookupUsdRate(currencyCode: string, fetchImpl?: typeof fetch): Promise<FxRateResult> {
  const code = currencyCode.trim().toUpperCase();
  if (code === "USD") {
    return { ok: true, usdPerUnit: 1, date: today(), source: "USD" };
  }
  if (!/^[A-Z]{3}$/.test(code)) {
    return { ok: false, error: "Enter a 3-letter currency code" };
  }

  const cached = cache.get(code);
  if (cached) return { ok: true, ...cached };

  const runFetch = fetchImpl ?? (HAS_ACCOUNTS ? fetch : undefined);
  if (!runFetch) return { ok: false, error: FALLBACK_ERROR };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await runFetch(`https://api.frankfurter.dev/v1/latest?from=USD&to=${code}`, { signal: controller.signal });
    if (!response.ok) return { ok: false, error: FALLBACK_ERROR };
    const data: unknown = await response.json();
    const rates = typeof data === "object" && data !== null && "rates" in data ? (data as { rates?: unknown }).rates : undefined;
    const raw = typeof rates === "object" && rates !== null ? (rates as Record<string, unknown>)[code] : undefined;
    const unitsPerUsd = typeof raw === "number" ? raw : NaN;
    if (!Number.isFinite(unitsPerUsd) || unitsPerUsd <= 0) return { ok: false, error: FALLBACK_ERROR };
    const rawDate = typeof data === "object" && data !== null && "date" in data ? (data as { date?: unknown }).date : undefined;
    const date = typeof rawDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : today();
    const result: CachedRate = { usdPerUnit: 1 / unitsPerUsd, date, source: "Frankfurter (ECB)" };
    cache.set(code, result);
    return { ok: true, ...result };
  } catch {
    return { ok: false, error: FALLBACK_ERROR };
  } finally {
    clearTimeout(timer);
  }
}

/** Converts an amount in local currency to whole US dollars, never negative. */
export function toUsdEquivalent(localAmount: number, usdPerUnit: number): number {
  return Math.round(Math.max(0, localAmount) * Math.max(0, usdPerUnit));
}
