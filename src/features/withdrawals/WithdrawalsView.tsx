import { useMemo, useState } from "react";
import {
  applyChanges, bestTrial, gainOf, inheritedGainOf, moneyKind, outcomeOf, preparePlan, rmdStartAge, successOf, tryMixes, withMoves, WORTH_IT, type SimulationResult,
} from "../../engine";
import { useSimulations } from "../../engine/useSimulationWorker";
import type { MoneyMoves, PlanChanges, PlanData, PlanSettings, YearlySnapshot } from "../../types";
import { formatCompactCurrency, formatFullCurrency, roundCurrency, SwingBars, TimeChart } from "../../ui/charts";
import { Button, Lines, Mark, NumberInput, Page, Section, SettingRow, Sources } from "../../ui/components";
import { outOf100 } from "../home/phrases";
import { planEvents } from "../planEvents";
import { MoveActions } from "../taxes/MoveActions";
import { moreOrLess, signed } from "../taxes/taxes";
import { AfterTaxNote, InheritedNote } from "../taxes/AfterTaxNote";

export interface WithdrawalsViewProps {
  plan: PlanData;
  /** In today's dollars. */
  snapshots: YearlySnapshot[];
  simulation: SimulationResult;
  onSelectYear: (year: number) => void;
  onSettings: (next: PlanSettings) => void;
  onUse: (changes: PlanChanges) => void;
  onVersion: (changes: PlanChanges) => void;
}

type MethodId = "planned" | "trim" | "share";
const DEFAULT_SHARE = 0.04;

/** Spending in a retirement year that ten in a hundred scenarios fall below. */
function leanTenth(result: SimulationResult | undefined): number | null {
  const values = (result?.runs ?? []).flatMap((run) => run.leanestYear ?? []).sort((a, b) => a - b);
  return values.length > 0 ? values[Math.floor(values.length * 0.1)] : null;
}

interface Method {
  id: MethodId;
  changes: PlanChanges;
  plan: PlanData;
}

/** The ways to set yearly spending, with the plan as each one would leave it. */
function methodsOf(plan: PlanData): { current: MethodId; share: number; hasExtras: boolean; methods: Method[] } {
  const extras = plan.expenses.filter((item) => !item.isEssential);
  const hasExtras = extras.length > 0;
  const share = plan.settings.spendShare ?? DEFAULT_SHARE;
  const current: MethodId = plan.settings.spendShare !== undefined ? "share" : hasExtras && extras.every((item) => item.canShrink) ? "trim" : "planned";
  const make = (id: MethodId, changes: PlanChanges): Method => ({ id, changes, plan: id === current ? plan : applyChanges(plan, changes) });
  const methods = [make("planned", { trimExtras: false, money: { spendShare: undefined } })];
  if (hasExtras) {
    methods.push(
      make("trim", { trimExtras: true, money: { spendShare: undefined } }),
      make("share", { trimExtras: false, money: { spendShare: share } }),
    );
  }
  return { current, share, hasExtras, methods };
}

export function WithdrawalsView({ plan, snapshots, simulation, onSelectYear, onSettings, onUse, onVersion }: WithdrawalsViewProps) {
  const { settings } = plan;
  const events = useMemo(() => planEvents(plan), [plan]);
  const retirementAge = Math.max(settings.retirementAge ?? 65, settings.currentAge);

  const accounts = useMemo(() => preparePlan(plan).accounts, [plan]);
  const balance = (kinds: readonly string[]) => snapshots.map((year) =>
    accounts.filter((account) => kinds.includes(moneyKind(account))).reduce((sum, account) => sum + (year.accounts[account.id] ?? 0), 0)
      + (kinds.includes("cash") ? year.unallocatedCash : 0));
  const lines = [
    { id: "deferred", label: "401(k) and IRA", color: "var(--money-deferred)", values: balance(["deferred"]) },
    { id: "taxable", label: "Cash and brokerage", color: "var(--money-taxable)", values: balance(["cash", "taxable"]), dash: "9 5" },
    { id: "free", label: "Roth", color: "var(--series-amber)", values: balance(["taxFree"]), dash: "2.5 4.5" },
  ].filter((line) => line.values.some((value) => value > 0.5));

  // How much to take
  const { current, share, hasExtras, methods } = useMemo(() => methodsOf(plan), [plan]);
  const others = useMemo(() => methods.filter((method) => method.id !== current).map((method) => method.plan), [current, methods]);
  const tests = useSimulations(others, { base: simulation });
  const resultOf = (id: MethodId): SimulationResult | undefined =>
    (id === current ? simulation : tests.results[methods.filter((method) => method.id !== current).findIndex((method) => method.id === id)]);
  const TEXT: Record<MethodId, { title: string; how: string }> = {
    planned: { title: "Spend what you planned", how: "The same every year, after inflation" },
    trim: { title: "Trim after bad markets", how: "Extras drop by a fifth while savings are more than a fifth behind" },
    share: { title: "Follow your savings", how: `Aim at ${Number((share * 100).toFixed(1))}% of savings a year, before tax. Extras rise or fall to fit, up to half more than planned` },
  };

  // Mixing in the 401(k)
  const mixes = useMemo(() => tryMixes(plan), [plan]);
  const bestMix = useMemo(() => (mixes ? bestTrial(mixes.trials) : undefined), [mixes]);
  const [ownMix, setOwnMix] = useState<NonNullable<PlanSettings["drawMix"]> | null>(null);
  const { amount, fromAge } = ownMix ?? settings.drawMix ?? { amount: bestMix?.amount ?? 10_000, fromAge: mixes?.fromAge ?? 60 };
  const triedMix = useMemo(() => ({ amount, fromAge }), [amount, fromAge]);
  const { mixGain, mixInherited } = useMemo(() => {
    if (!mixes) return { mixGain: 0, mixInherited: 0 };
    const [after, before] = [outcomeOf(withMoves(plan, { drawMix: triedMix })), outcomeOf(withMoves(plan, { drawMix: undefined }))];
    return { mixGain: gainOf(after, before), mixInherited: inheritedGainOf(after, before) };
  }, [mixes, plan, triedMix]);
  const ordered = settings.withdrawalStrategy !== "proportional";
  const deferredFirst = settings.drawOrder === "deferredFirst";

  // Coming up
  const at = (kinds: readonly string[]) => balance(kinds);
  const brokerage = at(["cash", "taxable"]);
  const emptyAt = snapshots.findIndex((year, index) => year.age >= retirementAge && brokerage[index] < 1 && (brokerage[index - 1] ?? 0) >= 1);
  const requiredAge = rmdStartAge(settings.currentYear - settings.currentAge);
  const firstRequired = snapshots.find((year) => year.rmds > 0.5);
  const coming = [
    ...(settings.currentAge < 60 && accounts.some((account) => moneyKind(account) === "deferred")
      ? [{ id: "open", title: "Age 59½", meta: "The 401(k) and IRA open without a penalty" }] : []),
    ...(emptyAt > 0 ? [{ id: "empty", title: `Age ${snapshots[emptyAt].age}`, meta: "Cash and brokerage are used up", onClick: () => onSelectYear(snapshots[emptyAt].year) }] : []),
    ...(firstRequired
      ? [{
        id: "required", title: `Age ${firstRequired.age}`, onClick: () => onSelectYear(firstRequired.year),
        meta: `First required withdrawal, about ${roundCurrency(firstRequired.rmds)}${firstRequired.leftover > 500 ? ". You don't need all of it, and the rest is saved" : ""}`,
      }] : []),
  ];

  const title = !ordered
    ? <>Every account pays <Mark>a share each year</Mark></>
    : deferredFirst
      ? <>The 401(k) pays first, then the brokerage, and <Mark>the Roth is kept for last</Mark></>
      : <>The brokerage pays first, then the 401(k), and <Mark>the Roth is kept for last</Mark></>;

  const putMix = (moves: MoneyMoves) => {
    setOwnMix(null);
    onUse({ money: moves });
  };

  return (
    <Page
      advice
      title={title}
      lead="Which savings pay each year decides your tax, and how long each kind lasts. Cash always goes first. Your own withdrawal rules under Saving win over this."
      aside={coming.length > 0 ? <section className="pmw-notes"><h2 className="pmw-h2">Coming up</h2><Lines items={coming} /></section> : undefined}
    >
      {lines.length > 0 && (
        <TimeChart
          label="What is in each kind of account by age" points={snapshots} lines={lines} events={events} height={330}
          onSelect={(index) => onSelectYear(snapshots[index].year)}
        />
      )}

      <Section title="How much to take each year" meta="Tested against the same scenarios">
        <div className={tests.isRunning ? "pmw-stale" : undefined} aria-busy={tests.isRunning}>
          <div className="pmw-methods">
            {methods.map((method) => {
              const result = resultOf(method.id);
              const success = result ? successOf(result) : null;
              const lean = leanTenth(result);
              return (
                <div key={method.id} className="pmw-method" data-current={method.id === current ? "" : undefined}>
                  <span className="pmw-line-text">
                    <span className="pmw-line-title">{TEXT[method.id].title}</span>
                    <span className="pmw-line-meta">{TEXT[method.id].how}</span>
                  </span>
                  <span className="pmw-method-figure"><b>{success === null ? "…" : outOf100(success)}</b><small>of 100 last</small></span>
                  <span className="pmw-method-figure"><b>{lean === null ? "…" : formatCompactCurrency(lean)}</b><small>in a lean year</small></span>
                  <Button size="sm" disabled={method.id === current} onClick={() => onUse(method.changes)}>{method.id === current ? "In use" : "Use this"}</Button>
                </div>
              );
            })}
          </div>
        </div>
        {!hasExtras
          ? <p className="pmw-small">All your spending is marked as a must-have. Mark some as nice to have under Spending, and the plan can cut it in bad years.</p>
          : <p className="pmw-small">A lean year is the lowest spending in retirement, in the worst tenth of scenarios. Loans, tax and health premiums that the plan adds come on top.</p>}
        {current === "share" && (
          <SettingRow title="Share of savings a year">
            <NumberInput scale={100} suffix="%" min={1} max={20} value={share} onChange={(value) => value !== undefined && onSettings({ ...settings, spendShare: value })} />
          </SettingRow>
        )}
      </Section>

      <Section title="What pays first">
        <SettingRow title="Order" note="Before 59½, money that costs a penalty comes last: after the brokerage and what you paid into a Roth">
          <select
            className="pmw-input" aria-label="Order" value={ordered ? settings.drawOrder ?? "brokerageFirst" : "proportional"}
            onChange={(event) => {
              const next = event.target.value;
              onSettings(next === "proportional"
                ? { ...settings, withdrawalStrategy: "proportional" }
                : { ...settings, withdrawalStrategy: "fixedPercent", drawOrder: next === "deferredFirst" ? "deferredFirst" : undefined });
            }}
          >
            <option value="brokerageFirst">Brokerage, 401(k), Roth</option>
            <option value="deferredFirst">401(k), brokerage, Roth</option>
            <option value="proportional">All at once, by size</option>
          </select>
        </SettingRow>
      </Section>

      {mixes && ordered && !deferredFirst && (
        <Section title="Mix in the 401(k) early" meta={`From ${mixes.fromAge}, in today's dollars`}>
          <p>
            {bestMix && bestMix.gain >= WORTH_IT
              ? `Taking about ${formatFullCurrency(bestMix.amount)} a year from the 401(k) before the brokerage fills low tax brackets that would go to waste.`
              : "Taking part from the 401(k) before the brokerage changes little in this plan."}
          </p>
          <SwingBars
            label={`What you gain or lose by ${settings.maxAge}, for each yearly amount`}
            selected={triedMix.fromAge === mixes.fromAge ? String(triedMix.amount) : null}
            onSelect={(id) => setOwnMix({ amount: Number(id), fromAge: mixes.fromAge })}
            bars={mixes.trials.map((trial) => ({ id: String(trial.amount), label: formatFullCurrency(trial.amount), value: trial.gain, text: signed(trial.gain) }))}
          />
          <div>
            <SettingRow title="From the 401(k) each year" note="Required withdrawals count towards it">
              <NumberInput prefix="$" min={0} max={10_000_000} value={triedMix.amount} onChange={(next) => setOwnMix({ fromAge, amount: next ?? 0 })} />
            </SettingRow>
          </div>
          <p role="status">That leaves <strong>{moreOrLess(mixGain)}</strong> after tax at {settings.maxAge}.<InheritedNote gain={mixGain} inherited={mixInherited} /></p>
          <MoveActions
            moves={{ drawMix: triedMix }}
            active={settings.drawMix?.amount === triedMix.amount && settings.drawMix.fromAge === triedMix.fromAge}
            remove={settings.drawMix ? { drawMix: undefined } : null}
            onUse={putMix} onVersion={(moves) => onVersion({ money: moves })}
          />
        </Section>
      )}

      <Sources>
        Required withdrawals start at {requiredAge} for you and use the IRS Uniform Lifetime Table (Publication 590-B). <AfterTaxNote age={settings.maxAge} /> Leaving a job at 55 or later can open its 401(k) without a penalty, and the plan doesn't count that.
      </Sources>
    </Page>
  );
}
