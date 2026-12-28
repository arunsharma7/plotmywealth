import type { MoneyMoves, PlanData, YearlySnapshot } from "../types";
import { deferredIn, taxStillOwed } from "./afterTax";
import { snapshotsToday, todayFactor } from "./display";
import { gainsRoom, isTaxableAccount, runProjection } from "./projection";
import { rmdStartAge } from "./rmd";

export interface Outcome {
  /** Savings in the last year in today's dollars, less the tax that is still owed on them. */
  worth: number;
  /** The same when brokerage growth is never taxed, because the account goes to heirs. */
  inherited: number;
  /** What tax takes of the 401(k) and IRA that is left then, 0.12 for 12%. */
  rateOnRest: number;
  /** Tax over the whole plan, in today's dollars. */
  tax: number;
  /** Bills that nothing could pay, over the whole plan. */
  short: number;
  years: YearlySnapshot[];
}

/**
 * One plan with average returns, reduced to the figures that tax moves are judged by. Leftover money counts
 * as invested here, also when the plan keeps it in cash. Otherwise a move that only shrinks the pile of idle
 * cash would look like a saving.
 */
export function outcomeOf(original: PlanData): Outcome {
  const plan: PlanData = { ...original, settings: { ...original.settings, surplus: "brokerage" } };
  const raw = runProjection(plan);
  const years = snapshotsToday(raw, plan.settings);
  const end = raw[raw.length - 1];
  const owed = taxStillOwed(plan, end);
  const deferred = deferredIn(plan, end);
  const today = todayFactor(plan.settings, end.year);
  return {
    years,
    worth: (end.savings - owed.deferred - owed.gains) * today,
    inherited: (end.savings - owed.deferred) * today,
    rateOnRest: deferred < 1 ? 0 : owed.deferred / deferred,
    tax: years.reduce((sum, year) => sum + year.taxes, 0),
    short: years.reduce((sum, year) => sum + year.shortfall, 0),
  };
}

export const withMoves = (plan: PlanData, moves: MoneyMoves): PlanData => ({ ...plan, settings: { ...plan.settings, ...moves } });

/** How much better off a move leaves the plan: more after tax at the end, or fewer unpaid bills. */
export const gainOf = (after: Outcome, before: Outcome): number => after.worth - before.worth - (after.short - before.short);

/** The same for someone who leaves the brokerage account to heirs, who usually owe nothing on its growth. */
export const inheritedGainOf = (after: Outcome, before: Outcome): number => after.inherited - before.inherited - (after.short - before.short);

export interface Trial {
  amount: number;
  gain: number;
  inheritedGain: number;
}

const tryOne = (amount: number, plan: PlanData, before: Outcome): Trial => {
  const after = outcomeOf(plan);
  return { amount, gain: gainOf(after, before), inheritedGain: inheritedGainOf(after, before) };
};

/** The trial to suggest: the largest gain among those that don't turn into a loss when the brokerage account is inherited. */
export function bestTrial<T extends Trial>(trials: readonly T[]): T | undefined {
  return trials.filter((trial) => trial.inheritedGain >= 0).sort((a, b) => b.gain - a.gain)[0];
}

export interface ConversionWindow {
  fromAge: number;
  toAge: number;
  trials: Trial[];
}

const startOf = (plan: PlanData): number => Math.max(plan.settings.currentAge, plan.settings.retirementAge ?? 65);

/** Yearly amounts worth trying, in round steps that suit the size of the 401(k). */
export function amountsFor(balance: number): number[] {
  const step = [5000, 10_000, 20_000, 30_000, 50_000, 100_000].find((size) => size * 60 >= balance) ?? 200_000;
  return [1, 2, 3, 4, 5, 6].map((times) => times * step);
}

/** The years in which conversions usually make sense: after work until 65, and from 65 until withdrawals are required. */
export function conversionSpans(plan: PlanData): { fromAge: number; toAge: number }[] {
  const { settings } = plan;
  const from = startOf(plan);
  const required = rmdStartAge(settings.currentYear - settings.currentAge);
  return [{ fromAge: from, toAge: Math.min(64, settings.maxAge) }, { fromAge: Math.max(65, from), toAge: Math.min(required - 1, settings.maxAge) }]
    .filter((span) => span.toAge >= span.fromAge);
}

/** Tries conversions of several sizes in each span, against the plan without any. */
export function tryConversions(plan: PlanData): ConversionWindow[] {
  const base = withMoves(plan, { conversion: undefined });
  const before = outcomeOf(base);
  const atStart = before.years.find((year) => year.age === startOf(plan));
  const balance = deferredIn(plan, atStart);
  if (balance < 1000) return [];
  return conversionSpans(plan).map((span) => ({
    ...span,
    trials: amountsFor(balance).map((amount) => tryOne(amount, withMoves(base, { conversion: { ...span, amount } }), before)),
  }));
}

/** From this age, money comes out of a 401(k) or IRA without a penalty. */
export const PENALTY_FREE_AGE = 60;

/** Tries taking part of each year's money from the 401(k) before the brokerage. */
export function tryMixes(plan: PlanData): { fromAge: number; trials: Trial[] } | null {
  const base = withMoves(plan, { drawMix: undefined });
  const before = outcomeOf(base);
  const fromAge = Math.max(PENALTY_FREE_AGE, startOf(plan));
  const start = before.years.find((year) => year.age === fromAge);
  const balance = deferredIn(plan, start);
  const brokerage = plan.accounts.filter(isTaxableAccount).reduce((sum, account) => sum + (start?.accounts[account.id] ?? 0), 0);
  if (balance < 1000 || brokerage < 1000) return null;
  return {
    fromAge,
    trials: amountsFor(balance).map((amount) => tryOne(amount, withMoves(base, { drawMix: { amount, fromAge } }), before)),
  };
}

/** The ages at which taking gains early is worth a look: after work, before Social Security and required withdrawals. */
export function harvestSpan(plan: PlanData): { fromAge: number; toAge: number } | null {
  const years = outcomeOf(withMoves(plan, { harvest: undefined })).years.filter((year) => year.age >= startOf(plan) && year.age < 75);
  const open = years.filter((year) => year.socialSecurity < 1 && gainsRoom(plan, year) > 0);
  const last = open.at(-1);
  return last ? { fromAge: open[0].age, toAge: last.age } : null;
}

export interface TaxMove {
  id: "conversion" | "mix" | "harvest";
  title: string;
  moves: MoneyMoves;
  gain: number;
}

/** A gain below this is noise next to the guesses in a plan. */
export const WORTH_IT = 5000;

const money = (value: number): string => `$${value.toLocaleString("en-US")}`;

/** The best version of each move that this plan doesn't make yet, the most useful first. */
export function taxMoves(plan: PlanData): TaxMove[] {
  const { settings } = plan;
  const found: TaxMove[] = [];
  if (!settings.conversion) {
    const options = tryConversions(plan).flatMap((span) => {
      const trial = bestTrial(span.trials);
      return trial ? [{ span, trial }] : [];
    }).sort((a, b) => b.trial.gain - a.trial.gain);
    const top = options.at(0);
    if (top) {
      const { fromAge, toAge } = top.span;
      found.push({
        id: "conversion", title: `Convert ${money(top.trial.amount)} a year to Roth from ${fromAge} to ${toAge}`,
        moves: { conversion: { fromAge, toAge, amount: top.trial.amount } }, gain: top.trial.gain,
      });
    }
  }
  if (!settings.drawMix && settings.drawOrder !== "deferredFirst") {
    const mixes = tryMixes(plan);
    const trial = mixes && bestTrial(mixes.trials);
    if (mixes && trial) {
      found.push({
        id: "mix", title: `Take ${money(trial.amount)} a year from the 401(k) before the brokerage`,
        moves: { drawMix: { amount: trial.amount, fromAge: mixes.fromAge } }, gain: trial.gain,
      });
    }
  }
  if (!settings.harvest) {
    const span = harvestSpan(plan);
    const trial = span && bestTrial([tryOne(0, withMoves(plan, { harvest: span }), outcomeOf(plan))]);
    if (span && trial) {
      found.push({
        id: "harvest", title: `Take gains at the 0% rate from ${span.fromAge} to ${span.toAge}`, moves: { harvest: span },
        gain: trial.gain,
      });
    }
  }
  return found.filter((move) => move.gain >= WORTH_IT).sort((a, b) => b.gain - a.gain);
}
