import { afterEach, describe, expect, it, vi } from "vitest";
import { getDefaultPlan } from "../defaults";
import { simulationToday } from "../display";
import { savedExampleResult } from "../example";
import { FULL_RUNS, runRealMarketSimulation } from "../realMarkets";

/** The example starts in the year it is opened, so the file holds a few years ahead. */
const FIRST_YEARS = [2026, 2027, 2028, 2029, 2030];

function rowsFor(year: number): number[][] {
  vi.setSystemTime(new Date(year, 5, 1));
  const plan = getDefaultPlan();
  return simulationToday(runRealMarketSimulation(plan, FULL_RUNS), plan.settings).years
    .map(({ p10, p25, p50, p75, p90, successRate }) => [...[p10, p25, p50, p75, p90].map(Math.round), Math.round(successRate * 10) / 10]);
}

describe("the example's saved result", () => {
  afterEach(() => vi.useRealTimers());

  it("is what the engine says today", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const lines = FIRST_YEARS.map((year) => `  "${year}": [\n${rowsFor(year).map((row) => `    ${JSON.stringify(row)}`).join(",\n")}\n  ]`);
    await expect(`{\n${lines.join(",\n")}\n}\n`).toMatchFileSnapshot("../exampleYears.json");
  }, 180_000);

  it("is only for the untouched example, in a year that the file holds", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2027, 0, 1));
    const plan = getDefaultPlan();
    const years = savedExampleResult(plan)!.years;
    expect(years[0]).toMatchObject({ age: 35, year: 2027 });
    expect(years.at(-1)).toMatchObject({ age: plan.settings.maxAge });
    expect(savedExampleResult({ ...plan, settings: { ...plan.settings, retirementAge: 61 } })).toBeNull();
    vi.setSystemTime(new Date(2040, 0, 1));
    expect(savedExampleResult()).toBeNull();
  });
});
