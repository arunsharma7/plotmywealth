import { useMemo, useState } from "react";
import {
  applyChanges, describeChanges, isUnchanged, roomLevers, runProjection, saferLevers, SECURE_RATE, snapshotsToday, successOf, type Lever, type SimulationResult,
} from "../../engine";
import { useSimulations } from "../../engine/useSimulationWorker";
import type { StoredPlan } from "../../storage";
import type { PlanData } from "../../types";
import { TimeChart } from "../../ui/charts";
import { Button, Lines, Mark, Page, Section, Sources } from "../../ui/components";
import { planEvents } from "../planEvents";
import { compareRows, verdictOf, type Contender } from "./rows";

export interface CompareViewProps {
  plan: PlanData;
  simulation: SimulationResult;
  /** Other saved plans, without the open one. */
  otherPlans: readonly StoredPlan[];
  onNewVersion: () => void;
  onEditVersion: (id: string) => void;
  onUseVersion: (id: string) => void;
  onDeleteVersion: (id: string) => void;
  onSaveLever: (lever: Lever) => void;
}

/** More than this doesn't fit a phone, and its lines can't be told apart. */
const MAX_SHOWN = 3;
const LOOKS = [
  { color: "var(--series-forest)", dash: undefined },
  { color: "var(--series-cobalt)", dash: "9 5" },
  { color: "var(--series-amber)", dash: "2.5 4.5" },
];
const BASE_ID = "plan";

export function CompareView({
  plan, simulation, otherPlans, onNewVersion, onEditVersion, onUseVersion, onDeleteVersion, onSaveLever,
}: CompareViewProps) {
  const [picked, setPicked] = useState<string[] | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const versions = useMemo(() => plan.versions ?? [], [plan.versions]);

  const all = useMemo(() => [
    { id: BASE_ID, name: "Your plan", plan },
    ...versions.map((item) => ({ id: item.id, name: item.name, plan: applyChanges(plan, item.changes) })),
    ...otherPlans.map((item) => ({ id: `saved-${item.id}`, name: item.name, plan: item.plan })),
  ], [plan, versions, otherPlans]);
  const chosen = useMemo(() => {
    const ids = picked ?? [BASE_ID, ...versions.slice(-(MAX_SHOWN - 1)).map((item) => item.id)];
    return all.filter((item) => ids.includes(item.id)).slice(0, MAX_SHOWN);
  }, [all, picked, versions]);
  const plans = useMemo(() => (chosen.length > 1 ? chosen.map((item) => item.plan) : []), [chosen]);
  const simulated = useSimulations(plans, { base: simulation });
  const historical = useSimulations(plans, { kind: "historical" });
  const projections = useMemo(() => chosen.map((item) => snapshotsToday(runProjection(item.plan), item.plan.settings)), [chosen]);
  const items: Contender[] = chosen.map((item, index) => ({
    ...item, snapshots: projections[index], simulated: simulated.results[index], historical: historical.results[index],
  }));

  const toggle = (id: string) => {
    const now = chosen.map((item) => item.id);
    setPicked(now.includes(id) ? now.filter((item) => item !== id) : [...now, id].slice(-MAX_SHOWN));
  };

  const verdict = verdictOf(items);
  const quote = (name: string) => (name === "Your plan" ? name : `“${name}”`);
  const title = chosen.length < 2
    ? all.length < 2 ? "Make a version of your plan to compare" : "Pick two or three to compare"
    : verdict.kind === "waiting"
      ? "Comparing"
      : verdict.kind === "best"
        ? <>{quote(verdict.name)} lasts most often, in <Mark>{verdict.score} of 100</Mark> scenarios</>
        : <>{verdict.names.map(quote).join(" and ")} are <Mark>too close to call</Mark></>;

  // Lines share one age axis, so a plan that starts or ends elsewhere stays in the table only.
  const { currentAge, maxAge } = chosen[0]?.plan.settings ?? plan.settings;
  const onChart = items.filter((item) => item.simulated && item.plan.settings.currentAge === currentAge && item.plan.settings.maxAge === maxAge);
  const running = simulated.isRunning;
  const success = successOf(simulation);
  const levers = success !== null && success >= SECURE_RATE ? roomLevers(plan) : saferLevers(plan);

  return (
    <Page
      title={title}
      lead="Every version meets the same 1,000 scenarios. Only what you changed is different."
      aside={(
        <section className="pmw-notes">
          <h2 className="pmw-h2">How to read this</h2>
          <div className="pmw-note"><p>A gap of 3 or less in 100 is too small to choose by. Then pick the one you'd rather live.</p></div>
          <div className="pmw-note">
            <h3>Versions stay in step</h3>
            <p>A version stores only what you changed. Edit your plan, and every version follows.</p>
          </div>
        </section>
      )}
    >
      {(simulated.error ?? historical.error) && <div className="pmw-alert pmw-alert-danger" role="alert">{simulated.error ?? historical.error}</div>}

      {all.length > 2 && (
        <fieldset className="pmw-chips">
          <legend className="pmw-small">Compare up to {MAX_SHOWN}</legend>
          {all.map((item) => {
            const at = chosen.findIndex((entry) => entry.id === item.id);
            return (
              <button key={item.id} type="button" className="pmw-chip" aria-pressed={at >= 0} onClick={() => toggle(item.id)}>
                <i aria-hidden="true" style={at >= 0 ? { background: LOOKS[at].color } : undefined} />{item.name}
              </button>
            );
          })}
        </fieldset>
      )}

      {chosen.length > 1 && (
        <div className={running ? "pmw-stale" : undefined} aria-busy={running}>
          {onChart.length > 0
            ? (
              <TimeChart
                label="Middle scenario of each version, savings by age"
                points={onChart[0].simulated?.years ?? []}
                lines={onChart.map((item) => {
                  const look = LOOKS[chosen.findIndex((entry) => entry.id === item.id)];
                  return { id: item.id, label: item.name, ...look, values: (item.simulated?.years ?? []).map((year) => year.p50) };
                })}
                events={planEvents(onChart[0].plan)}
                height={320}
              />
            )
            : <div className="pmw-chart-wait" role="status">Running 1,000 scenarios for each</div>}
          {items.length > onChart.length && onChart.length > 0 && <p className="pmw-small">A plan with another age or end is only in the table.</p>}
        </div>
      )}

      {chosen.length > 1 && (
        <table className="pmw-data pmw-compare">
          <caption className="pmw-hidden">What each version comes to</caption>
          <thead>
            <tr>
              <td />
              {items.map((item) => <th key={item.id} scope="col" className="num">{item.name}</th>)}
            </tr>
          </thead>
          <tbody>
            {compareRows(items).map((row) => (
              <tr key={row.id} className={row.strong ? "selected" : undefined}>
                <th scope="row">{row.label}</th>
                {row.values.map((value, index) => <td key={items[index].id} className="num">{value}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {versions.length > 0 && (
        <Section title="Versions of this plan">
          <div className="pmw-versions">
            {versions.map((item) => (
              <div key={item.id} className="pmw-version">
                <span className="pmw-line-text">
                  <span className="pmw-line-title">{item.name}</span>
                  <span className="pmw-line-meta">{isUnchanged(item.changes) ? "Same as the plan" : describeChanges(item.changes).join(" · ")}</span>
                </span>
                {asking === item.id
                  ? (
                    <span className="pmw-actions" role="group" aria-label={`Remove ${item.name}`}>
                      <Button variant="danger" size="sm" autoFocus onClick={() => { setAsking(null); onDeleteVersion(item.id); }}>Remove it</Button>
                      <Button size="sm" onClick={() => setAsking(null)}>Keep it</Button>
                    </span>
                  )
                  : (
                    <span className="pmw-actions">
                      <Button size="sm" aria-label={`Use ${item.name} as my plan`} onClick={() => onUseVersion(item.id)}>Use it</Button>
                      <Button size="sm" aria-label={`Change ${item.name}`} onClick={() => onEditVersion(item.id)}>Change</Button>
                      <Button size="sm" aria-label={`Remove ${item.name}`} onClick={() => setAsking(item.id)}>Remove</Button>
                    </span>
                  )}
              </div>
            ))}
          </div>
        </Section>
      )}

      {versions.length === 0 && levers.length > 0 && (
        <Section title="Start with one of these" meta="Saved as a version, not in your plan">
          <Lines items={levers.map((lever) => ({ id: lever.label, title: lever.label, onClick: () => onSaveLever(lever) }))} />
        </Section>
      )}
      <div className="pmw-actions"><Button variant={versions.length === 0 ? "primary" : "secondary"} onClick={onNewVersion}>Make {versions.length === 0 ? "your own" : "another"} version</Button></div>

      <Sources>Savings are the middle scenario in today's dollars. Tax is worked out with average returns.</Sources>
    </Page>
  );
}
