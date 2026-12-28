import type { Bracket, RuleSource } from "./types";

/** Washington State's estate tax for deaths from July 2026 on. Its amounts don't rise with inflation. */
export const WASHINGTON_ESTATE: { exclusion: number; brackets: readonly Bracket[]; source: RuleSource } = {
  exclusion: 3_000_000,
  brackets: [
    [1_000_000, 0.10], [2_000_000, 0.14], [3_000_000, 0.15], [4_000_000, 0.16], [6_000_000, 0.18], [7_000_000, 0.19], [9_000_000, 0.195], [Infinity, 0.20],
  ],
  source: {
    topic: "Washington estate tax",
    title: "Washington State Department of Revenue, estate tax tables",
    url: "https://dor.wa.gov/taxes-rates/other-taxes/estate-tax-tables",
    readOn: "2026-12-26",
  },
};
