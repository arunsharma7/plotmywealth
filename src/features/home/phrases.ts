/** Scenarios out of 100. A plan with even one failed run never reads as 100, and one that ever lasts never reads as 0. */
export function outOf100(successRate: number): number {
  if (successRate >= 100 || successRate <= 0) return Math.round(successRate);
  return Math.min(99, Math.max(1, Math.round(successRate)));
}

/** A success rate as people would say it: "about 3 of 4 scenarios". */
export function futuresPhrase(successRate: number): { before: string; share: string; after: string } {
  if (successRate >= 98.5) return { before: "in ", share: "almost every", after: " scenario" };
  if (successRate < 1.5) return { before: "in ", share: "almost no", after: " scenario" };
  const options: readonly [number, string][] = [
    [95, "19 of 20"], [90, "9 of 10"], [80, "8 of 10"], [75, "3 of 4"], [70, "7 of 10"], [60, "6 of 10"], [50, "half"],
    [40, "4 of 10"], [30, "3 of 10"], [25, "1 of 4"], [20, "2 of 10"], [10, "1 of 10"], [5, "1 of 20"],
  ];
  const [, share] = options.reduce((best, item) =>
    Math.abs(item[0] - successRate) < Math.abs(best[0] - successRate) ? item : best);
  return share === "half"
    ? { before: "in about ", share, after: " of all scenarios" }
    : { before: "in about ", share, after: " scenarios" };
}
