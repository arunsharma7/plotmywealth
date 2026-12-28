/**
 * What Social Security could pay if nothing changes in law. The 2026 Trustees Report expects the
 * combined reserves to run out in the third quarter of 2034. Income then covers 83% of benefits,
 * and that share falls gradually to 65% by 2100.
 */
export const TRUST_FUND = {
  lastFullYear: 2034,
  payable: 0.83,
  payableIn2100: 0.65,
  source: {
    topic: "Social Security reserves",
    title: "Social Security Administration: 2026 Trustees Report, highlights",
    url: "https://www.ssa.gov/oact/tr/2026/II_A_highlights.html",
    readOn: "2026-12-25",
  },
} as const;

/** Share of the promised benefit that would be paid in a year without a change in law. */
export function payableShare(year: number): number {
  const { lastFullYear, payable, payableIn2100 } = TRUST_FUND;
  if (year <= lastFullYear) return 1;
  const progress = Math.min(1, (year - lastFullYear) / (2100 - lastFullYear));
  return payable - (payable - payableIn2100) * progress;
}
