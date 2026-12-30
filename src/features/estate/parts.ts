import type { Estate } from "../../engine";

/** What an estate is made of, and how each part reaches the people who inherit. */
export function estateParts(estate: Estate) {
  return [
    { id: "things", label: "House and other things", value: estate.things, color: "var(--money-benefit)", note: "Past gains usually go untaxed" },
    { id: "taxable", label: "Brokerage and cash", value: estate.taxable, color: "var(--money-taxable)", note: "Past gains usually go untaxed" },
    { id: "deferred", label: "401(k) and IRA", value: estate.deferred, color: "var(--money-deferred)", note: "Heirs pay income tax as they take it out" },
    { id: "free", label: "Roth", value: estate.taxFree, color: "var(--money-free)", note: "Usually free of tax" },
  ].filter((part) => part.value > 500);
}

/** What heirs keep and what tax takes from the estate. */
export function heirSplitParts(estate: Estate) {
  if (estate.total <= 500 || estate.worth <= 500) return [];
  return [
    { id: "kept", label: "Kept by heirs", value: estate.worth, color: "var(--series-forest)" },
    { id: "heirTax", label: "401(k) and IRA tax", value: estate.heirTax, color: "var(--series-terracotta)" },
    { id: "estateTax", label: "Estate tax", value: estate.federalTax + estate.stateTax, color: "var(--series-amber)" },
  ].filter((part) => part.value > 500);
}
