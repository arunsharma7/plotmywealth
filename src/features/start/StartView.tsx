import { useEffect, useMemo, useState } from "react";
import { loanPayoffSummary, planFromAnswers, successOf, type FirstAnswers, type HousingKind, type SavingsBuckets, type SavingsKind } from "../../engine";
import { useSimulation } from "../../engine/useSimulationWorker";
import type { PlanData } from "../../types";
import { FanChart } from "../../ui/charts";
import { Button, Mark, NumberInput, Page } from "../../ui/components";
import { pickTextFile } from "../../ui/files";
import { futuresPhrase } from "../home/phrases";
import { planEvents } from "../planEvents";
import { EntryFrame } from "./EntryFrame";

export interface StartViewProps {
  /** The plan in this browser that a new one takes the place of. */
  replaces: string | null;
  planName: string;
  signedIn: boolean;
  /** What was filled in before the page was left. */
  answers: FirstAnswers | null;
  onAnswers: (answers: FirstAnswers) => void;
  onDone: (plan: PlanData) => void;
  onFile: (raw: string) => void;
  onHome: () => void;
  onLeave: (() => void) | null;
  onSignIn: (() => void) | null;
}

const FIRST: FirstAnswers = {
  age: 40, partnerAge: 38, yearlyPay: 140_000, monthlySpending: 6_500, savings: 180_000, savingsKind: "401k",
  buckets: { "401k": 140_000, brokerage: 40_000 }, retirementAge: 64, housing: "rent",
};

const BUCKET_ORDER: readonly SavingsKind[] = ["401k", "roth", "brokerage", "cash"];
const BUCKET_LABEL: Record<SavingsKind, string> = {
  "401k": "Saved in 401(k)s and IRAs",
  roth: "Saved in Roth accounts",
  brokerage: "Saved in brokerage accounts",
  cash: "Saved in cash",
};

const totalOf = (buckets: SavingsBuckets): number =>
  BUCKET_ORDER.reduce((sum, kind) => sum + Math.max(0, buckets[kind] ?? 0), 0);

/** A stored answer with Roth or cash savings must open on the four-account view, never relabel them as brokerage. */
const opensExpanded = (answers: FirstAnswers): boolean => {
  if (answers.buckets) return (answers.buckets.roth ?? 0) > 0 || (answers.buckets.cash ?? 0) > 0;
  return answers.savingsKind === "roth" || answers.savingsKind === "cash";
};

export function StartView({ replaces, planName, signedIn, answers: before, onAnswers, onDone, onFile, onHome, onLeave, onSignIn }: StartViewProps) {
  const [answers, setAnswers] = useState(before ?? FIRST);
  const [expanded, setExpanded] = useState(() => opensExpanded(before ?? FIRST));
  const touched = answers !== (before ?? FIRST);
  useEffect(() => { if (touched) onAnswers(answers); }, [answers, onAnswers, touched]);
  const alone = answers.partnerAge === undefined;
  const plan = useMemo(() => planFromAnswers(answers, new Date().getFullYear(), planName), [answers, planName]);
  const { result, isRunning, error } = useSimulation(plan, { full: true });
  const success = successOf(result);
  const phrase = success === null ? null : futuresPhrase(success);
  const events = useMemo(() => planEvents(plan), [plan]);
  const buckets: SavingsBuckets = answers.buckets ?? { [answers.savingsKind]: answers.savings };
  const hasRothOrCash = (buckets.roth ?? 0) > 0 || (buckets.cash ?? 0) > 0;
  const showExpanded = expanded || hasRothOrCash;
  const canCollapse = !hasRothOrCash;

  const blank = (key: "age" | "partnerAge" | "yearlyPay" | "monthlySpending" | "retirementAge", label: string, min: number, max: number) => {
    const money = max > 200;
    const value = answers[key] ?? 0;
    const digits = money ? value.toLocaleString("en-US").length + 1 : 2;
    return (
      <span className="pmw-blank" style={{ "--chars": Math.max(2, digits) } as React.CSSProperties}>
        {money && <span aria-hidden="true">$</span>}
        <NumberInput
          className="pmw-blank-input" label={label} grouped={money} value={value} min={min} max={max}
          onChange={(next) => setAnswers((current) => ({ ...current, [key]: next }))}
        />
      </span>
    );
  };

  const moneyBlank = (value: number, label: string, onChange: (next: number) => void) => {
    const digits = value.toLocaleString("en-US").length + 1;
    return (
      <span className="pmw-blank" style={{ "--chars": Math.max(2, digits) } as React.CSSProperties}>
        <span aria-hidden="true">$</span>
        <NumberInput
          className="pmw-blank-input" label={label} grouped value={value} min={0} max={1_000_000_000}
          onChange={(next) => onChange(next ?? 0)}
        />
      </span>
    );
  };

  const setBuckets = (update: (current: SavingsBuckets) => SavingsBuckets) => {
    setAnswers((current) => {
      const currentBuckets = current.buckets ?? { [current.savingsKind]: current.savings };
      const next = update(currentBuckets);
      return { ...current, buckets: next, savings: totalOf(next) };
    });
  };

  const setBucket = (kind: SavingsKind, value: number) =>
    setBuckets((current) => ({ ...current, [kind]: value }));

  const setHousing = (kind: HousingKind) => {
    setAnswers((current) => {
      if (kind === "mortgage") {
        return {
          ...current,
          housing: "mortgage",
          mortgagePayment: current.mortgagePayment ?? Math.min(2_000, Math.round(current.monthlySpending * 0.35)),
          mortgageBalance: current.mortgageBalance ?? 280_000,
          homeValue: current.homeValue ?? 550_000,
        };
      }
      if (kind === "owned") {
        return { ...current, housing: "owned", homeValue: current.homeValue ?? 550_000 };
      }
      return { ...current, housing: "rent" };
    });
  };

  const housing = answers.housing ?? "rent";
  const mortgageLoan = housing === "mortgage" ? plan.liabilities.find((item) => item.id === "mortgage") : undefined;
  const payoff = mortgageLoan ? loanPayoffSummary(mortgageLoan, plan.settings, plan) : null;
  // Only offered when Roth and cash are zero, so collapsing never reclassifies or hides them.
  const collapseBuckets = () => setExpanded(false);

  const we = alone ? "I" : "We";
  const answer = phrase
    ? <>Looks like it lasts to {plan.settings.maxAge} {phrase.before}<Mark>{phrase.share}</Mark>{phrase.after}</>
    : error ? "The test could not run" : "Working it out";

  return (
    <EntryFrame onHome={onHome} action={onLeave ? { label: "Back", run: onLeave } : onSignIn ? { label: "Sign in", run: onSignIn } : undefined}>
      <div className="pmw-start">
        <Page title="Your plan, in five sentences" lead="Rough numbers are fine. Change anything that is underlined, and the answer follows.">
          <div className="pmw-sentences">
            {alone
              ? <p>I'm {blank("age", "Your age", 18, 90)}.</p>
              : <p>I'm {blank("age", "Your age", 18, 90)} and my partner is {blank("partnerAge", "Your partner's age", 18, 90)}.</p>}
            <p>{we} earn {blank("yearlyPay", "Yearly income before tax", 0, 50_000_000)} a year before tax.</p>
            <p>
              {we} spend {blank("monthlySpending", "Spending a month", 0, 5_000_000)} a month, and {alone ? "I" : "we"}{" "}
              <select
                className="pmw-blank-select" aria-label="Housing" value={housing}
                onChange={(event) => setHousing(event.target.value as HousingKind)}
              >
                <option value="rent">rent.</option>
                <option value="mortgage">have a home loan.</option>
                <option value="owned">{alone ? "own my home paid off." : "own our home paid off."}</option>
              </select>
              {housing === "mortgage" && (
                <span className="pmw-sentence-sub pmw-sub-ledger" role="group" aria-label="Home loan details">
                  <span className="pmw-sub-row">
                    <span className="pmw-sub-label">Loan payment<small>Part of the ${answers.monthlySpending.toLocaleString("en-US")}</small></span>
                    <span className="pmw-sub-value">
                      {moneyBlank(answers.mortgagePayment ?? 0, "Monthly home loan payment", (next) => setAnswers((current) => ({ ...current, mortgagePayment: next })))}
                      <span className="pmw-sub-unit">/ mo</span>
                    </span>
                  </span>
                  <span className="pmw-sub-row">
                    <span className="pmw-sub-label">Balance left</span>
                    <span className="pmw-sub-value">
                      {moneyBlank(answers.mortgageBalance ?? 0, "Home loan balance left", (next) => setAnswers((current) => ({ ...current, mortgageBalance: next })))}
                    </span>
                  </span>
                  <span className="pmw-sub-row">
                    <span className="pmw-sub-label">Home value today</span>
                    <span className="pmw-sub-value">
                      {moneyBlank(answers.homeValue ?? 0, "Home value today", (next) => setAnswers((current) => ({ ...current, homeValue: next })))}
                    </span>
                  </span>
                  {payoff && (
                    <span className="pmw-sentence-note">
                      {payoff.startsWith("Paid off") ? `${payoff} · at an assumed 6% rate, editable later` : payoff}
                    </span>
                  )}
                </span>
              )}
              {housing === "owned" && (
                <span className="pmw-sentence-sub pmw-sub-ledger" role="group" aria-label="Home details">
                  <span className="pmw-sub-row">
                    <span className="pmw-sub-label">Home value today</span>
                    <span className="pmw-sub-value">
                      {moneyBlank(answers.homeValue ?? 0, "Home value today", (next) => setAnswers((current) => ({ ...current, homeValue: next })))}
                    </span>
                  </span>
                </span>
              )}
            </p>
            <p>
              {showExpanded
                ? (
                  <>
                    {we}'ve saved {moneyBlank(buckets["401k"] ?? 0, BUCKET_LABEL["401k"], (next) => setBucket("401k", next))} in 401(k)s and IRAs,{" "}
                    {moneyBlank(buckets.roth ?? 0, BUCKET_LABEL.roth, (next) => setBucket("roth", next))} in Roth accounts,{" "}
                    {moneyBlank(buckets.brokerage ?? 0, BUCKET_LABEL.brokerage, (next) => setBucket("brokerage", next))} in brokerage, and{" "}
                    {moneyBlank(buckets.cash ?? 0, BUCKET_LABEL.cash, (next) => setBucket("cash", next))} in cash.
                  </>
                )
                : (
                  <>
                    {we}'ve saved {moneyBlank(buckets["401k"] ?? 0, BUCKET_LABEL["401k"], (next) => setBucket("401k", next))} in 401(k)s and IRAs, and{" "}
                    {moneyBlank(buckets.brokerage ?? 0, "Saved in cash and brokerage", (next) => setBuckets((current) => ({
                      "401k": current["401k"] ?? 0,
                      roth: 0,
                      brokerage: next,
                      cash: 0,
                    })))} in cash and brokerage.
                  </>
                )}
              {(!showExpanded || canCollapse) && (
                <span className="pmw-sentence-action">
                  <button
                    type="button" className="pmw-link" aria-expanded={showExpanded}
                    onClick={() => (showExpanded ? collapseBuckets() : setExpanded(true))}
                  >
                    {showExpanded ? "Use two totals instead" : "Break down by account"}
                  </button>
                </span>
              )}
            </p>
            <p>{alone ? "I'd" : "We'd"} like to stop work when I'm {blank("retirementAge", "Age you want to stop work", 18, 90)}.</p>
          </div>
          <div className="pmw-entry-links">
            <button type="button" className="pmw-link" onClick={() => setAnswers((current) => ({ ...current, partnerAge: alone ? current.age : undefined }))}>
              {alone ? "I'm planning with a partner" : "I'm planning on my own"}
            </button>
            <button type="button" className="pmw-link pmw-link-strong" onClick={() => onDone(plan)}>See the full answer</button>
            <button type="button" className="pmw-link" onClick={() => pickTextFile("application/json,.json", onFile)}>Start from a plan file</button>
          </div>
        </Page>

        <section className="pmw-start-answer" aria-label="Your answer so far" aria-live="polite" aria-busy={isRunning}>
          <span className="pmw-small">So far</span>
          <h2>{answer}</h2>
          {answers.age < answers.retirementAge && answers.yearlyPay > 0 && (
            <span className="pmw-small">
              Pay stops at {answers.retirementAge}{answers.age < 67 ? " · Social Security from 67" : ""}
            </span>
          )}
          {result.years.length > 0 && (
            <div className={isRunning ? "pmw-stale" : undefined}>
              <FanChart label={`Range of savings by age, to ${plan.settings.maxAge}`} data={result.years} events={events} height={250} />
            </div>
          )}
          <Button variant="primary" block onClick={() => onDone(plan)}>See the full answer</Button>
          <span className="pmw-small">
            {replaces && !signedIn ? `This takes the place of "${replaces}". Undo brings it back until you close the page. ` : ""}
            We fill in the rest, such as returns, inflation and Social Security, then show you each guess.
          </span>
        </section>
      </div>
    </EntryFrame>
  );
}
