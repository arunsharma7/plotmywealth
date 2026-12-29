import { describe, expect, it } from "vitest";
import { applyChanges, factorsOf, getDefaultPlan, runHistoricalSimulation, runRealMarketSimulation, runProjection, type SimulationResult } from "../../engine";
import { splitWork } from "../../engine/useSimulationWorker";
import type { PlanData } from "../../types";
import { compareRows, scoreOf, verdictOf, type Contender } from "../compare/rows";
import { hardestStarts, hundredOf, onlyOpening, openingRows, rankFactors, squareRuns, weakestOpening } from "../simulations/stress";

const result = (successRate: number, failedAges: number[] = [], runs = 1000): SimulationResult => ({
  years: [{ age: 95, year: 2086, p10: 0, p25: 0, p50: 0, p75: 0, p90: 0, successRate }],
  runs: Array.from({ length: runs }, (_, index) => ({ failedAge: failedAges[index] ?? null, endSavings: 0 })),
});
const contender = (name: string, successRate: number, plan: PlanData = getDefaultPlan()): Contender =>
  ({ id: name, name, plan, snapshots: runProjection(plan), simulated: result(successRate) });

describe("a hundred squares", () => {
  it("add up to 100 and match the headline", () => {
    const failed = [...Array<number>(60).fill(70), ...Array<number>(173).fill(88)];
    const split = hundredOf(result(76.7, failed), 95, 45);
    expect(split).toEqual({ lasting: 77, late: 17, early: 6, splitAge: 80 });
  });

  it("show one miss even when only one run in a thousand fails", () => {
    expect(hundredOf(result(99.9, [90]), 95, 45)).toMatchObject({ lasting: 99, late: 1, early: 0 });
    expect(hundredOf(result(100), 95, 45)).toMatchObject({ lasting: 100, late: 0, early: 0 });
  });
});

describe("the four ways retirement can begin", () => {
  const part = (id: "bull" | "ordinary" | "slump", count: number, successRate: number) => ({ id, count, years: result(successRate).years });
  const all: SimulationResult = {
    ...result(80), runs: [{ failedAge: 70, endSavings: 0, opening: "slump" }, { failedAge: null, endSavings: 5, opening: "bull" }],
    openings: [part("bull", 333, 100), part("ordinary", 333, 80), part("slump", 334, 60)],
  };

  it("have shares that add up to 100", () => {
    const rows = openingRows(all);
    expect(rows.map((row) => row.share)).toEqual([33, 33, 34]);
    expect(rows.map((row) => row.lasts)).toEqual([100, 80, 60]);
    expect(openingRows(result(80))).toEqual([]);
  });

  it("can be looked at one at a time, and name the weak spot only when it stands out", () => {
    expect(onlyOpening(all, "slump")).toMatchObject({ years: [{ successRate: 60 }], runs: [{ failedAge: 70 }] });
    expect(onlyOpening(all, null)).toBe(all);
    expect(weakestOpening(openingRows(all), 80)).toBe("slump");
    expect(weakestOpening(openingRows(all), 65)).toBeNull();
  });
});

describe("the run behind each square", () => {
  const runs: SimulationResult["runs"] = [
    ...Array.from({ length: 80 }, (_, index) => ({ failedAge: null, endSavings: index, opening: index < 40 ? "bull" as const : "ordinary" as const })),
    ...Array.from({ length: 20 }, (_, index) => ({ failedAge: 70 + index, endSavings: 0, opening: "slump" as const })),
  ];
  const whole: SimulationResult = { ...result(80), runs };

  it("goes from the best scenario to the worst, with the color of its square", () => {
    const split = hundredOf(whole, 95, 45);
    const squares = squareRuns(whole, null, split);
    expect(squares).toHaveLength(100);
    expect(new Set(squares).size).toBe(100);
    expect(squares[0]).toBe(79);
    expect(runs[squares[99]].failedAge).toBe(70);
    squares.forEach((run, square) => expect(runs[run].failedAge === null).toBe(square < split.lasting));
  });

  it("stays within one kind of start", () => {
    const split = hundredOf({ ...result(0), runs: runs.slice(80) }, 95, 45);
    const squares = squareRuns(whole, "slump", split);
    expect(squares).toHaveLength(100);
    expect(squares.every((run) => runs[run].opening === "slump")).toBe(true);
  });
});

describe("the hardest starts", () => {
  it("list the earliest failures first, then the closest call", () => {
    const runs = [
      { startYear: 1928, failedAge: null, endSavings: 900 }, { startYear: 1929, failedAge: 88, endSavings: 0 },
      { startYear: 1930, failedAge: 80, endSavings: 0 }, { startYear: 1931, failedAge: null, endSavings: 100 },
    ];
    const list = hardestStarts(runs, 0);
    expect(list.map((item) => item.year)).toEqual([1930, 1929, 1931]);
    expect(list[0].afterRetiring).toBeTypeOf("number");
    expect(hardestStarts(runs, 95)[0].afterRetiring).toBeNull();
  });
});

describe("what matters most", () => {
  it("pairs each result with its input and puts the widest swing first", () => {
    const factors = factorsOf(getDefaultPlan()).filter((item) => ["retire", "benefit"].includes(item.id));
    const ranked = rankFactors(factors, [result(70), result(75), result(40)], 72);
    expect(ranked.map((item) => [item.id, item.worseScore, item.betterScore, item.low, item.high]))
      .toEqual([["benefit", 40, null, 40, 72], ["retire", 70, 75, 70, 75]]);
  });
});

describe("comparing", () => {
  it("calls a small gap a tie", () => {
    expect(verdictOf([contender("a", 80), contender("b", 83)])).toEqual({ kind: "tie", names: ["b", "a"] });
    expect(verdictOf([contender("a", 80), contender("b", 84), contender("c", 20)])).toEqual({ kind: "best", name: "b", score: 84 });
    expect(verdictOf([contender("a", 80)])).toEqual({ kind: "waiting" });
    expect(verdictOf([contender("a", 80), { ...contender("b", 80), simulated: undefined }])).toEqual({ kind: "waiting" });
  });

  it("fills every row for every version, with a dash while a test runs", () => {
    const plan = getDefaultPlan();
    const later = applyChanges(plan, { retirementAge: 66 });
    const items = [
      { ...contender("a", 0, plan), simulated: runRealMarketSimulation(plan, 40), historical: runHistoricalSimulation(plan) },
      { ...contender("b", 0, later), simulated: undefined },
    ];
    const rows = compareRows(items);
    expect(rows.every((row) => row.values.length === 2)).toBe(true);
    expect(rows.find((row) => row.id === "retire")?.values).toEqual(["60", "66"]);
    expect(rows.find((row) => row.id === "score")?.values).toEqual([String(scoreOf(items[0])), "–"]);
    expect(rows.find((row) => row.id === "history")?.values[0]).toMatch(/^\d+ of \d+$/);
  });
});

describe("sharing tests out over workers", () => {
  it("covers every plan once and leaves a processor free", () => {
    for (const [count, processors] of [[1, 8], [3, 8], [13, 8], [13, 2], [4, undefined]] as const) {
      const parts = splitWork(count, processors);
      expect(parts.flatMap(([from, to]) => Array.from({ length: to - from }, (_, index) => from + index))).toEqual(Array.from({ length: count }, (_, index) => index));
      expect(parts.length).toBeLessThanOrEqual(Math.max(1, (processors ?? 2) - 1));
    }
  });
});
