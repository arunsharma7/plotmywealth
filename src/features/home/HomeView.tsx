import { useMemo } from "react";
import { isExamplePlan, roomLevers, saferLevers, SECURE_RATE, successOf, type Lever, type SimulationResult } from "../../engine";
import { useSimulations } from "../../engine/useSimulationWorker";
import type { PlanData, YearlySnapshot } from "../../types";
import { FanChart, formatCompactCurrency, roundCurrency, TimeChart, useRoomBelow } from "../../ui/charts";
import { Button, Explained, Facts, Lines, Mark, Notes, Page, Section, Sources } from "../../ui/components";
import type { ExplainTopic } from "../explain/topics";
import { FUTURES, TESTED_AGAINST } from "../markets";
import type { PageId } from "../pages";
import { planEvents } from "../planEvents";
import type { EditableItemType } from "../types";
import { guessLines } from "./guesses";
import { planInsights } from "./insights";
import { futuresPhrase, outOf100 } from "./phrases";

export interface HomeViewProps {
  plan: PlanData;
  /** In today's dollars. */
  snapshots: YearlySnapshot[];
  simulation: SimulationResult;
  isRunning: boolean;
  error: string | null;
  selectedYear: number | null;
  onSelectYear: (year: number) => void;
  onExplain: (topic: ExplainTopic) => void;
  onOpenLever: (lever: Lever) => void;
  onGo: (page: PageId) => void;
  onEditItem: (type: EditableItemType, id: string | null) => void;
  /** Set while the plan isn't in an account: how long it lasts, and how to keep it. */
  keep: { text: string; onSignUp: (() => void) | null; onDownload: () => void } | null;
  onStart: () => void;
  onGuessesChecked: () => void;
}

/** The legend under the chart and the row of key figures, with the space around them. */
const BELOW_CHART = 190;

export function HomeView({
  plan, snapshots, simulation, isRunning, error, selectedYear,
  onSelectYear, onExplain, onOpenLever, onGo, onEditItem, keep, onStart, onGuessesChecked,
}: HomeViewProps) {
  const { settings } = plan;
  const [chartRef, room] = useRoomBelow(BELOW_CHART, 220);
  const success = successOf(simulation);
  const secure = success !== null && success >= SECURE_RATE;
  const levers = useMemo(() => (secure ? roomLevers(plan) : saferLevers(plan)), [plan, secure]);
  const leverPlans = useMemo(() => levers.map((lever) => lever.plan), [levers]);
  const { results: leverResults } = useSimulations(leverPlans, { base: simulation });
  const events = useMemo(() => planEvents(plan), [plan]);

  const retirementAge = settings.retirementAge ?? 65;
  const working = settings.currentAge < retirementAge;
  const retirementYear = settings.currentYear + retirementAge - settings.currentAge;
  const atRetirement = simulation.years.find((year) => year.age === Math.max(retirementAge, settings.currentAge));
  const firstRetired = snapshots.find((year) => year.age >= retirementAge);
  const lifetimeTax = snapshots.reduce((sum, year) => sum + year.taxes, 0);
  const savingsToday = plan.accounts.reduce((sum, account) => sum + account.startingBalance, 0);

  const example = isExamplePlan(plan);
  // Advice on made-up figures would only confuse.
  const guesses = guessLines(plan);
  const insights = example ? [] : planInsights(plan, snapshots, new Date().getFullYear()).map((item) => ({
    id: item.id,
    title: item.title,
    body: item.body,
    action: {
      label: item.go.label,
      run: () => {
        onGo(item.go.page);
        if (item.go.item) onEditItem(item.go.item.type, item.go.item.id);
      },
    },
  }));

  const phrase = success === null ? null : futuresPhrase(success);
  // Without spending every plan lasts, which would say nothing.
  const noSpending = plan.expenses.length === 0 && plan.liabilities.length === 0;
  const title = noSpending
    ? "Add what you spend to see how long your money lasts"
    : phrase
    ? <>{example ? "In this example, the" : "Your"} money lasts to {settings.maxAge} {phrase.before}<Mark>{phrase.share}</Mark>{phrase.after}</>
    : error ? "The test could not run" : `Testing your money to age ${settings.maxAge}`;

  return (
    <Page
      advice
      title={title}
      lead={(
        <>
          {working ? `${example ? "This person stops" : "You stop"} work at ${retirementAge}, in ${retirementYear}. ` : `You are ${settings.currentAge}, and retired. `}
          Tested against {TESTED_AGAINST}, in today's dollars.{" "}
          <Explained onClick={() => onExplain("success")}>See how this is worked out</Explained>
        </>
      )}
      aside={insights.length > 0 ? <Notes title="Worth a look" items={insights} /> : undefined}
    >
      {example && (
        <div className="pmw-callout">
          <div>
            <h2 className="pmw-h2">These are made-up figures, not yours</h2>
            <p className="pmw-small">
              A 35-year-old who earns $120,000 and spends $58,800 a year. Five short questions give you your own answer.
            </p>
          </div>
          <Button variant="primary" onClick={onStart}>Test my plan</Button>
        </div>
      )}
      {noSpending && <div className="pmw-actions"><Button variant="primary" onClick={() => onGo("spending")}>Add spending</Button></div>}
      {!example && keep && (
        <div className="pmw-callout">
          <div><p><strong>Keep this plan.</strong> {keep.text}</p></div>
          <div className="pmw-actions">
            {keep.onSignUp && <Button variant="primary" onClick={keep.onSignUp}>Save my plan</Button>}
            <Button variant={keep.onSignUp ? "secondary" : "primary"} onClick={keep.onDownload}>Download it</Button>
          </div>
        </div>
      )}
      {error && <div className="pmw-alert pmw-alert-danger" role="alert">{error}. Change something in the plan, or reload the page.</div>}

      <div ref={chartRef} className={isRunning && simulation.years.length > 0 ? "pmw-stale" : undefined} aria-busy={isRunning}>
        {simulation.years.length > 0
          ? (
            <FanChart
              label={`Range of savings by age across ${FUTURES} simulated futures, to age ${settings.maxAge}`}
              data={simulation.years}
              events={events}
              selectedYear={selectedYear}
              onSelectYear={onSelectYear}
              height={380}
              maxHeight={room}
            />
          )
          : !error && (
            // The one path with steady returns is there at once, so nobody waits in front of an empty space.
            <>
              <TimeChart
                label={`Savings by age with the same return every year, to age ${settings.maxAge}`}
                points={snapshots}
                lines={[{ id: "steady", label: "With the same return every year", color: "var(--series-forest)", values: snapshots.map((year) => year.savings) }]}
                events={events}
                height={380}
                maxHeight={room}
              />
              <span className="pmw-hidden" role="status">Running 1,000 futures</span>
            </>
          )}
      </div>

      <Facts items={[
        {
          label: "Savings today",
          value: <Explained onClick={() => onExplain("savings")}>{formatCompactCurrency(savingsToday)}</Explained>,
          note: `${plan.accounts.length} ${plan.accounts.length === 1 ? "account" : "accounts"}`,
        },
        {
          label: working ? "When you retire" : "End of this year",
          value: atRetirement ? formatCompactCurrency(atRetirement.p50) : "–",
          note: atRetirement ? `${formatCompactCurrency(atRetirement.p10)} to ${formatCompactCurrency(atRetirement.p90)}` : undefined,
        },
        {
          label: "Retirement spending",
          value: firstRetired
            ? <Explained onClick={() => onExplain("retirement-spending")}>{roundCurrency(firstRetired.expenses + firstRetired.loanPayments)}</Explained>
            : "–",
          note: "a year, plus tax",
        },
        {
          label: "Tax over your life",
          value: <Explained onClick={() => onExplain("lifetime-tax")}>{formatCompactCurrency(lifetimeTax)}</Explained>,
          note: settings.stateTaxRate ? "federal, payroll and state" : "federal and payroll",
        },
      ]} />

      {guesses.length > 0 && (
        <Section title="Our guesses, most important first" meta="Checking them makes the answer yours">
          <Lines items={guesses.map(({ page, ...line }) => ({ ...line, onClick: () => onGo(page) }))} />
          <div className="pmw-actions"><Button onClick={onGuessesChecked}>These look right</Button></div>
        </Section>
      )}

      {levers.length > 0 && !noSpending && (
        <Section title={secure ? "What you could afford" : "What would help most"} meta="Futures out of 100 that last">
          <div className="pmw-levers">
            {levers
              .map((lever, index) => ({ lever, to: leverResults[index] ? successOf(leverResults[index]) : null }))
              .sort((a, b) => (secure ? 0 : (b.to ?? 0) - (a.to ?? 0)))
              .map(({ lever, to }) => {
                const from = outOf100(success ?? 0);
                const next = to === null ? null : outOf100(to);
                return (
                  <button key={lever.label} type="button" className="pmw-lever" onClick={() => onOpenLever(lever)}>
                    <span className="pmw-lever-name">{lever.label}</span>
                    <span className="pmw-lever-bar" aria-hidden="true">
                      <span style={{ width: `${Math.min(from, next ?? from)}%` }} />
                      {next !== null && next !== from && <span className={next > from ? "gain" : "drop"} style={{ width: `${Math.abs(next - from)}%` }} />}
                    </span>
                    <span className="pmw-lever-value">{next === null || success === null ? "…" : next === from ? `${from}, no change` : `${from} to ${next}`}</span>
                  </button>
                );
              })}
          </div>
          <div className="pmw-actions"><Button onClick={() => onGo("what-if")}>Try your own mix</Button></div>
        </Section>
      )}

      <Sources>
        The best and worst tenth of futures lie outside the chart.
        Tax uses the 2027 federal rules.
      </Sources>
    </Page>
  );
}
