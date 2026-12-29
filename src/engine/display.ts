import type { PlanSettings, YearlySnapshot } from "../types";
import type { SimulationResult, SimulationYear } from "./percentiles";

/** What a dollar of a later year is worth in the plan's first year. */
export function todayFactor(settings: PlanSettings, year: number): number {
  return Math.pow(1 + settings.inflationRate, settings.currentYear - year);
}

/** Fields of a snapshot that are not amounts of money. */
const NOT_MONEY = new Set(["year", "age"]);

function scale<T>(value: T, factor: number): T {
  if (typeof value === "number") return (value * factor) as T;
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, NOT_MONEY.has(key) ? item : scale(item, factor)]),
  ) as T;
}

/** The app shows every amount in today's dollars. The engine works in the dollars of each year. */
export function snapshotsToday(snapshots: readonly YearlySnapshot[], settings: PlanSettings): YearlySnapshot[] {
  return snapshots.map((snapshot) => scale(snapshot, todayFactor(settings, snapshot.year)));
}

export function simulationToday(result: SimulationResult, settings: PlanSettings): SimulationResult {
  const last = result.years.at(-1);
  if (!last) return result;
  const end = todayFactor(settings, last.year);
  const toToday = (years: readonly SimulationYear[]): SimulationYear[] => years.map(({ successRate, ...year }) => ({
    ...scale(year, todayFactor(settings, year.year)),
    successRate,
  }));
  return {
    years: toToday(result.years),
    runs: result.runs.map((run) => ({ ...run, endSavings: run.endSavings * end })),
    ...(result.firstSuccess === undefined ? {} : { firstSuccess: result.firstSuccess }),
    ...(result.openings ? { openings: result.openings.map((item) => ({ ...item, years: toToday(item.years) })) } : {}),
  };
}
