import type { LifeAbroad } from "../../types";

/** An amount in the money of the country, at today's rate. Null until a currency and a rate are set. */
export function inMoneyOf(abroad: LifeAbroad, dollars: number): string | null {
  if (!abroad.rate || abroad.currency?.length !== 3) return null;
  const amount = Math.round(dollars / abroad.rate / 100) * 100;
  try {
    return `${new Intl.NumberFormat("en-US", { style: "currency", currency: abroad.currency, maximumFractionDigits: 0 }).format(amount)} at today's rate`;
  } catch {
    return null;
  }
}
