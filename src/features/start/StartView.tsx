import { useEffect, useMemo, useState } from "react";
import { planFromAnswers, successOf, type FirstAnswers, type SavingsKind } from "../../engine";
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
  onLeave: (() => void) | null;
  onSignIn: (() => void) | null;
}

const FIRST: FirstAnswers = {
  age: 40, partnerAge: 38, yearlyPay: 140_000, monthlySpending: 6_500, savings: 180_000, savingsKind: "401k", retirementAge: 64,
};

const KINDS: readonly { id: SavingsKind; label: string }[] = [
  { id: "401k", label: "401(k)s and IRAs" }, { id: "brokerage", label: "a brokerage account" }, { id: "roth", label: "Roth accounts" }, { id: "cash", label: "cash" },
];

export function StartView({ replaces, planName, signedIn, answers: before, onAnswers, onDone, onFile, onLeave, onSignIn }: StartViewProps) {
  const [answers, setAnswers] = useState(before ?? FIRST);
  const touched = answers !== (before ?? FIRST);
  useEffect(() => { if (touched) onAnswers(answers); }, [answers, onAnswers, touched]);
  const alone = answers.partnerAge === undefined;
  const plan = useMemo(() => planFromAnswers(answers, new Date().getFullYear(), planName), [answers, planName]);
  const { result, isRunning, error } = useSimulation(plan, { full: true });
  const success = successOf(result);
  const phrase = success === null ? null : futuresPhrase(success);
  const events = useMemo(() => planEvents(plan), [plan]);

  const blank = (key: "age" | "partnerAge" | "yearlyPay" | "monthlySpending" | "savings" | "retirementAge", label: string, min: number, max: number) => {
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

  const we = alone ? "I" : "We";
  const answer = phrase
    ? <>Looks like it lasts to {plan.settings.maxAge} {phrase.before}<Mark>{phrase.share}</Mark>{phrase.after}</>
    : error ? "The test could not run" : "Working it out";

  return (
    <EntryFrame action={onLeave ? { label: "Back", run: onLeave } : onSignIn ? { label: "Sign in", run: onSignIn } : undefined}>
      <div className="pmw-start">
        <Page title="Your plan, in five sentences" lead="Rough numbers are fine. Change anything that is underlined, and the answer follows.">
          <div className="pmw-sentences">
            {alone
              ? <p>I'm {blank("age", "Your age", 18, 90)}.</p>
              : <p>I'm {blank("age", "Your age", 18, 90)} and my partner is {blank("partnerAge", "Your partner's age", 18, 90)}.</p>}
            <p>{we} earn {blank("yearlyPay", "Yearly income before tax", 0, 50_000_000)} a year before tax.</p>
            <p>{we} spend {blank("monthlySpending", "Spending a month", 0, 5_000_000)} a month, home loan or rent included.</p>
            <p>
              {we}'ve saved {blank("savings", "Total savings", 0, 1_000_000_000)}, mostly in{" "}
              <select
                className="pmw-blank-select" aria-label="Where most of the savings are" value={answers.savingsKind}
                onChange={(event) => setAnswers((current) => ({ ...current, savingsKind: event.target.value as SavingsKind }))}
              >
                {KINDS.map((kind) => <option key={kind.id} value={kind.id}>{kind.label}</option>)}
              </select>.
            </p>
            <p>{alone ? "I'd" : "We'd"} like to stop work when I'm {blank("retirementAge", "Age you want to stop work", 18, 90)}.</p>
          </div>
          <div className="pmw-entry-links">
            <button type="button" className="pmw-link" onClick={() => setAnswers((current) => ({ ...current, partnerAge: alone ? current.age : undefined }))}>
              {alone ? "I'm planning with a partner" : "I'm planning on my own"}
            </button>
            <button type="button" className="pmw-link" onClick={() => pickTextFile("application/json,.json", onFile)}>Start from a plan file</button>
          </div>
        </Page>

        <section className="pmw-start-answer" aria-label="Your answer so far" aria-live="polite" aria-busy={isRunning}>
          <span className="pmw-small">So far</span>
          <h2>{answer}</h2>
          {result.years.length > 0 && (
            <div className={isRunning ? "pmw-stale" : undefined}>
              <FanChart label={`Range of savings by age, to ${plan.settings.maxAge}`} data={result.years} events={events} height={250} />
            </div>
          )}
          <Button variant="primary" block onClick={() => onDone(plan)}>See the full answer</Button>
          <span className="pmw-small">
            {replaces && !signedIn ? `This takes the place of "${replaces}" . Undo brings it back until you close the page. ` : ""}
            We fill in the rest, such as returns, inflation and Social Security, and show you each guess next.
          </span>
        </section>
      </div>
    </EntryFrame>
  );
}
