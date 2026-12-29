import { useMemo, useState } from "react";
import { applyChanges, describeChanges, isUnchanged, runProjection, snapshotsToday, successOf, type SimulationResult } from "../../engine";
import { useSimulation } from "../../engine/useSimulationWorker";
import type { PlanChanges, PlanData, PlanVersion } from "../../types";
import { FanChart, formatCompactCurrency, roundCurrency } from "../../ui/charts";
import { Button, Facts, Field, Mark, Page, Sources } from "../../ui/components";
import { outOf100 } from "../home/phrases";
import { planEvents } from "../planEvents";
import { MixControls } from "./controls";

export interface WhatIfViewProps {
  plan: PlanData;
  simulation: SimulationResult;
  mix: PlanChanges;
  onMix: (next: PlanChanges) => void;
  /** The version these changes were taken from, when there is one. */
  editing: PlanVersion | null;
  onSave: (name: string) => void;
  onUse: () => void;
}

function against(now: number | null, base: number | null): string {
  if (now === null || base === null) return "…";
  if (now === base) return "No difference";
  return `${Math.abs(now - base)} ${now > base ? "more" : "fewer"} of 100`;
}

export function WhatIfView({ plan, simulation, mix, onMix, editing, onSave, onUse }: WhatIfViewProps) {
  const [name, setName] = useState<string | null>(null);
  const mixed = useMemo(() => applyChanges(plan, mix), [plan, mix]);
  const { result, isRunning, error } = useSimulation(mixed, { base: simulation });
  const events = useMemo(() => planEvents(mixed), [mixed]);
  const firstRetired = useMemo(() => {
    const retirementAge = mixed.settings.retirementAge ?? 65;
    return snapshotsToday(runProjection(mixed), mixed.settings).find((year) => year.age >= retirementAge);
  }, [mixed]);

  const changes = describeChanges(mix);
  const same = isUnchanged(mix);
  const success = successOf(result);
  const planSuccess = successOf(simulation);
  const score = success === null ? null : outOf100(success);
  const base = planSuccess === null ? null : outOf100(planSuccess);
  const { maxAge } = plan.settings;
  const last = result.years.at(-1);

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    const text = (name ?? "").trim();
    if (!text) return;
    onSave(text);
    setName(null);
  };

  const suggestion = editing?.name ?? changes.slice(0, 2).join(", ");
  const verdict = (
    <p className={`pmw-mix-score ${isRunning ? "pmw-stale" : ""}`} role="status" aria-busy={isRunning}>
      <strong>{score === null ? "…" : `${score} of 100`}</strong>
      <span>{same ? "Your plan as it is" : `${against(score, base)}${score === base ? "" : " than your plan"}`}</span>
    </p>
  );

  return (
    <Page
      advice
      title={score === null
        ? "Try a change"
        : same
          ? <>Your plan lasts in <Mark>{score} of 100</Mark> scenarios. What if you changed it?</>
          : <>{changes.length === 1 ? changes[0] : `With ${changes.length} changes`}, and it lasts in <Mark>{score} of 100</Mark> scenarios</>}
      lead="Move something and the answer follows. Nothing changes in your plan until you say so."
    >
      {error && <div className="pmw-alert pmw-alert-danger" role="alert">{error}</div>}
      <div className="pmw-mix">
        <div className="pmw-mix-result">
          <div className={isRunning ? "pmw-stale" : undefined} aria-busy={isRunning}>
            {result.years.length > 0
              ? (
                <FanChart
                  label={`Range of savings by age to ${maxAge}, with your changes`}
                  data={result.years}
                  other={same ? undefined : { label: "Your plan now", data: simulation.years }}
                  events={events}
                  height={340}
                />
              )
              : <div className="pmw-chart-wait" role="status">Running 1,000 scenarios</div>}
          </div>
          <Facts items={[
            { label: "Against your plan", value: same ? "–" : against(score, base), note: base === null ? undefined : `it lasts in ${base} of 100` },
            { label: "Spending in retirement", value: firstRetired ? roundCurrency(firstRetired.expenses + firstRetired.loanPayments) : "–", note: "a year, plus tax" },
            { label: `Middle scenario at ${maxAge}`, value: last ? formatCompactCurrency(last.p50) : "–", note: "in savings" },
          ]} />
        </div>

        <section className="pmw-mix-panel" aria-label="Change something">
          {verdict}
          <MixControls plan={plan} changes={mix} onChange={onMix} />
          {name !== null
            ? (
              <form className="pmw-form-stack" onSubmit={save}>
                <Field label="Name of this version">
                  <input className="pmw-input" autoFocus required maxLength={60} value={name} onChange={(event) => setName(event.target.value)} />
                </Field>
                <div className="pmw-actions">
                  <Button type="submit" variant="primary">Save and compare</Button>
                  <Button onClick={() => setName(null)}>Cancel</Button>
                </div>
              </form>
            )
            : (
              <div className="pmw-actions">
                <Button variant="primary" disabled={same} onClick={() => setName(suggestion.slice(0, 60))}>{editing ? "Save the version" : "Save as a version"}</Button>
                <Button disabled={same} onClick={onUse}>Put it in my plan</Button>
                <Button disabled={same} onClick={() => onMix({})}>Reset</Button>
              </div>
            )}
        </section>
      </div>
      <Sources>
        Every mix meets the first 1,000 of your plan's scenarios, so the difference comes from your change and not from luck. Treat a gap of 3 or less as a tie.
      </Sources>
    </Page>
  );
}
