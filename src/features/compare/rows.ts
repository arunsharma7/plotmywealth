import { successOf, type SimulationResult } from "../../engine";
import type { PlanData, YearlySnapshot } from "../../types";
import { formatCompactCurrency, roundCurrency } from "../../ui/charts";
import { outOf100 } from "../home/phrases";
import { TIE } from "../simulations/stress";

export interface Contender {
  id: string;
  name: string;
  plan: PlanData;
  /** In today's dollars. */
  snapshots: readonly YearlySnapshot[];
  simulated?: SimulationResult;
  historical?: SimulationResult;
}

export interface CompareRow {
  id: string;
  label: string;
  values: string[];
  strong?: boolean;
}

export const scoreOf = (item: Contender): number | null => {
  const success = item.simulated ? successOf(item.simulated) : null;
  return success === null ? null : outOf100(success);
};

export function compareRows(items: readonly Contender[]): CompareRow[] {
  const row = (id: string, label: string, value: (item: Contender) => string | number | null | undefined, strong = false): CompareRow =>
    ({ id, label, strong, values: items.map((item) => String(value(item) ?? "–")) });
  const retired = (item: Contender) => item.snapshots.find((year) => year.age >= (item.plan.settings.retirementAge ?? 65));
  return [
    row("score", "Lasts, of 100 scenarios", scoreOf, true),
    row("history", "Lasts, of all starts in history", (item) => {
      const runs = item.historical?.runs ?? [];
      return runs.length > 0 ? `${runs.filter((run) => run.failedAge === null).length} of ${runs.length}` : null;
    }),
    row("retire", "Retire at", (item) => item.plan.settings.retirementAge ?? 65),
    row("spending", "Spending in retirement", (item) => {
      const year = retired(item);
      return year && roundCurrency(year.expenses + year.loanPayments);
    }),
    row("start", "Savings when you stop", (item) => {
      const age = Math.max(item.plan.settings.retirementAge ?? 65, item.plan.settings.currentAge);
      const year = item.simulated?.years.find((entry) => entry.age === age);
      return year && formatCompactCurrency(year.p50);
    }),
    row("end", "Savings at the end", (item) => {
      const year = item.simulated?.years.at(-1);
      return year && formatCompactCurrency(year.p50);
    }),
    row("tax", "Tax over your life", (item) => formatCompactCurrency(item.snapshots.reduce((sum, year) => sum + year.taxes, 0))),
  ];
}

export type Verdict =
  | { kind: "waiting" }
  | { kind: "tie"; names: string[] }
  | { kind: "best"; name: string; score: number };

/** Who lasts most often, unless the gap could come from luck. */
export function verdictOf(items: readonly Contender[]): Verdict {
  const scored = items.map((item) => ({ name: item.name, score: scoreOf(item) }));
  if (scored.length < 2 || scored.some((item) => item.score === null)) return { kind: "waiting" };
  const ranked = scored.map((item) => ({ name: item.name, score: item.score ?? 0 })).sort((a, b) => b.score - a.score);
  const close = ranked.filter((item) => ranked[0].score - item.score <= TIE);
  return close.length > 1 ? { kind: "tie", names: close.map((item) => item.name) } : { kind: "best", ...ranked[0] };
}
