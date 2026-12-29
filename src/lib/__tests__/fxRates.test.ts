import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearFxCache, COMMON_CURRENCIES, lookupUsdRate, toUsdEquivalent } from "../fxRates";

const FALLBACK = "Could not look up today's rate — enter it manually";

function response(body: unknown, init: { ok?: boolean; status?: number } = {}): Response {
  return {
    ok: init.ok ?? true,
    status: init.status ?? 200,
    json: async () => body,
  } as Response;
}

describe("lookupUsdRate", () => {
  beforeEach(() => clearFxCache());
  afterEach(() => vi.useRealTimers());

  it("returns 1 for USD without calling the network", async () => {
    const fetchImpl = vi.fn();
    const result = await lookupUsdRate(" usd ", fetchImpl as unknown as typeof fetch);
    expect(result).toMatchObject({ ok: true, usdPerUnit: 1, source: "USD" });
    if (result.ok) expect(result.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("inverts the Frankfurter rate to dollars per unit and sends only the currency code", async () => {
    const fetchImpl = vi.fn(async () => response({ date: "2026-12-29", rates: { INR: 85 } }));
    const result = await lookupUsdRate("inr", fetchImpl as unknown as typeof fetch);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.usdPerUnit).toBeCloseTo(1 / 85, 12);
      expect(result.date).toBe("2026-12-29");
      expect(result.source).toBeTruthy();
    }
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.frankfurter.dev/v1/latest?from=USD&to=INR");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("caches a rate for the session until the cache is cleared", async () => {
    const fetchImpl = vi.fn(async () => response({ date: "2026-12-29", rates: { EUR: 0.8 } }));
    const first = await lookupUsdRate("EUR", fetchImpl as unknown as typeof fetch);
    const second = await lookupUsdRate(" eur ", fetchImpl as unknown as typeof fetch);
    expect(second).toEqual(first);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    clearFxCache();
    await lookupUsdRate("EUR", fetchImpl as unknown as typeof fetch);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("rejects anything that is not a 3-letter code, without fetching", async () => {
    const fetchImpl = vi.fn();
    const fetchTyped = fetchImpl as unknown as typeof fetch;
    for (const code of ["", "IN", "RUPEE", "123", "INRR"]) {
      await expect(lookupUsdRate(code, fetchTyped)).resolves.toEqual({ ok: false, error: "Enter a 3-letter currency code" });
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("falls back cleanly on an unsupported currency, an HTTP error, or a bad rate", async () => {
    const cases: (() => Response)[] = [
      () => response({ message: "not found" }, { ok: false, status: 404 }),
      () => response({ date: "2026-12-29", rates: {} }),
      () => response({ date: "2026-12-29", rates: { AED: 0 } }),
      () => response({ date: "2026-12-29", rates: { AED: -1 } }),
      () => response({ date: "2026-12-29", rates: { AED: "lots" } }),
      () => response({ date: "2026-12-29", rates: { AED: true } }),
      () => response({ date: "2026-12-29", rates: { AED: [3.67] } }),
      () => response({ date: "2026-12-29" }),
    ];
    for (const [index, make] of cases.entries()) {
      clearFxCache();
      const fetchImpl = vi.fn(async () => make());
      const result = await lookupUsdRate(`X${String.fromCharCode(65 + index)}D`, fetchImpl as unknown as typeof fetch);
      expect(result).toEqual({ ok: false, error: FALLBACK });
    }
  });

  it("does not cache a failure: the next lookup for the same code fetches again", async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(response({ message: "not found" }, { ok: false, status: 404 }))
      .mockResolvedValue(response({ date: "2026-12-29", rates: { GBP: 0.8 } }));
    const fetchTyped = fetchImpl as unknown as typeof fetch;
    await expect(lookupUsdRate("GBP", fetchTyped)).resolves.toEqual({ ok: false, error: FALLBACK });
    const ok = await lookupUsdRate("GBP", fetchTyped);
    expect(ok).toMatchObject({ ok: true, usdPerUnit: 1.25 });
    await expect(lookupUsdRate("GBP", fetchTyped)).resolves.toEqual(ok);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("falls back to today's date when the returned date is not a day", async () => {
    const fetchImpl = vi.fn(async () => response({ date: "29/12/2026", rates: { CHF: 0.9 } }));
    const result = await lookupUsdRate("CHF", fetchImpl as unknown as typeof fetch);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(result.date).not.toBe("29/12/2026");
    }
  });

  it("falls back cleanly when the network fails", async () => {
    const fetchImpl = vi.fn(async () => { throw new Error("offline"); });
    await expect(lookupUsdRate("GBP", fetchImpl as unknown as typeof fetch)).resolves.toEqual({ ok: false, error: FALLBACK });
  });

  it("aborts a hanging request after 6 seconds and falls back cleanly", async () => {
    vi.useFakeTimers();
    const fetchImpl = vi.fn((_url: string, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
    }));
    const pending = lookupUsdRate("JPY", fetchImpl as unknown as typeof fetch);
    await vi.advanceTimersByTimeAsync(5999);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await expect(pending).resolves.toEqual({ ok: false, error: FALLBACK });
  });
});

describe("toUsdEquivalent", () => {
  it("converts local currency to whole dollars, never below zero", () => {
    expect(toUsdEquivalent(100_000, 0.0118)).toBe(1180);
    expect(toUsdEquivalent(100, 0.5)).toBe(50);
    expect(toUsdEquivalent(10, 0.1234)).toBe(1);
    expect(toUsdEquivalent(-500, 0.5)).toBe(0);
    expect(toUsdEquivalent(500, -0.5)).toBe(0);
    expect(toUsdEquivalent(0, 0.0118)).toBe(0);
  });
});

describe("COMMON_CURRENCIES", () => {
  it("lists the currencies people can pick, with unique codes and names", () => {
    const codes = COMMON_CURRENCIES.map((item) => item.code);
    expect(codes).toEqual(["INR", "EUR", "GBP", "CAD", "AUD", "JPY", "CHF", "SGD", "MXN", "NZD", "HKD", "KRW", "BRL", "SEK", "NOK", "DKK", "PLN", "ZAR", "TRY", "CNY", "AED"]);
    expect(new Set(codes).size).toBe(codes.length);
    expect(COMMON_CURRENCIES.every((item) => /^[A-Z]{3}$/.test(item.code) && item.name.length > 0)).toBe(true);
  });
});
