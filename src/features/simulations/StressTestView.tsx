import { useMemo, useState } from "react";
import {
  BOND_RETURN, DEFAULT_RUNS, historicalStarts, realReturnOver, STOCK_SWING, successOf, type SimulationResult,
} from "../../engine";
import { useSimulation } from "../../engine/useSimulationWorker";
import type { PlanData } from "../../types";
import { FanChart, formatCompactCurrency, formatPercent, StartsChart } from "../../ui/charts";
import { Button, DataTable, Explained, Facts, Lines, Mark, Page, Section, Sources, Tabs } from "../../ui/components";
import type { ExplainTopic } from "../explain/topics";
import { outOf100 } from "../home/phrases";
import type { PageId } from "../pages";
import { realReturn } from "../plan/labels";
import { planEvents } from "../planEvents";
import { HundredFutures } from "./HundredFutures";
import { hardestStarts, hundredOf, TIE, type HardStart } from "./stress";
import { useRankedFactors } from "./useRankedFactors";
import { WhatMatters } from "./WhatMatters";

export interface StressTestViewProps {
  plan: PlanData;
  simulation: SimulationResult;
  isRunning: boolean;
  error: string | null;
  selectedYear: number | null;
  onSelectYear: (year: number) => void;
  onExplain: (topic: ExplainTopic) => void;
  onGo: (page: PageId) => void;
}

type Mode = "simulated" | "history" | "matters";

const START_COLUMNS = [
  { id: "year", label: "Started", value: (row: HardStart) => row.year },
  { id: "end", label: "Money", value: (row: HardStart) => (row.failedAge === null ? "Lasted, the closest call" : `Ran out at ${row.failedAge}`) },
  {
    id: "stocks", label: "Stocks, first ten years retired", number: true,
    value: (row: HardStart) => (row.afterRetiring === null ? "–" : `${formatPercent(row.afterRetiring)} a year`),
  },
];

export function StressTestView({ plan, simulation, isRunning, error, selectedYear, onSelectYear, onExplain, onGo }: StressTestViewProps) {
  const [mode, setMode] = useState<Mode>("simulated");
  const past = useSimulation(plan, "historical");
  const events = useMemo(() => planEvents(plan), [plan]);
  const starts = useMemo(() => historicalStarts(plan), [plan]);
  const { settings } = plan;
  const { maxAge } = settings;

  const success = successOf(simulation);
  const score = success === null ? null : outOf100(success);
  const factors = useRankedFactors(plan, score, mode === "matters");

  const pastRuns = past.result.runs;
  const lasted = pastRuns.filter((run) => run.failedAge === null).length;
  const pastShare = pastRuns.length > 0 ? outOf100((lasted / pastRuns.length) * 100) : null;
  const failedAges = simulation.runs.flatMap((run) => run.failedAge ?? []).sort((a, b) => a - b);
  const last = simulation.years.at(-1);
  const problem = mode === "history" ? past.error : mode === "matters" ? error ?? factors.error : error;

  const top = factors.ranked[0];
  const title = problem
    ? "The test could not run"
    : mode === "simulated"
      ? (score === null ? "Running the test" : <>In <Mark>{score} of 100</Mark> futures the money lasts to {maxAge}</>)
      : mode === "history"
        ? starts.length === 0
          ? "This plan is longer than our history"
          : pastRuns.length === 0 ? "Running the test" : <>Your plan would have lasted through <Mark>{lasted} of {pastRuns.length}</Mark> starts in history</>
        : !top
          ? "Trying one change at a time"
          : top.high - top.low <= TIE ? "No single change moves this plan much" : <>{top.subject} <Mark>matters most</Mark></>;

  const lead = mode === "simulated"
    ? <>Each square is one future, with its own run of good and bad years. <Explained onClick={() => onExplain("success")}>How the futures are made</Explained></>
    : mode === "history"
      ? <>We replay it from every year since 1928 that has enough history after it, with what stocks, bonds and prices really did. <Explained onClick={() => onExplain("market-history")}>Where the figures come from</Explained></>
      : "We move one input at a time and run the test again. A longer bar deserves more of your attention.";

  const assumed = (
    <section className="pmw-notes">
      <h2 className="pmw-h2">What we assumed</h2>
      <Lines items={[
        { id: "real", title: "Return after inflation", meta: "A year, on average", value: formatPercent(realReturn(settings, BOND_RETURN)) },
        { id: "swing", title: "Yearly swing of stocks", meta: "Two years in three stay within this of the average", value: formatPercent(STOCK_SWING, 0) },
        { id: "inflation", title: "Inflation", value: formatPercent(settings.inflationRate) },
        { id: "fees", title: "Fees", value: formatPercent(settings.feeRate ?? 0) },
        { id: "runs", title: "Futures", value: DEFAULT_RUNS.toLocaleString("en-US") },
      ]} />
      <Button onClick={() => onGo("assumptions")}>Change assumptions</Button>
    </section>
  );

  const stockReturn = realReturnOver(1928, 2025 - 1928 + 1, settings.stockAllocation);
  const historyNote = (
    <section className="pmw-notes">
      <h2 className="pmw-h2">Which number to trust</h2>
      <div className="pmw-note">
        <p>
          {score !== null && pastShare !== null && `History says ${pastShare} of 100. The simulation says ${score} of 100. `}
          {stockReturn !== null && `Your mix of stocks and bonds grew by ${formatPercent(stockReturn)} a year after inflation since 1928. We assume ${formatPercent(realReturn(settings, BOND_RETURN))} ahead.`}
        </p>
      </div>
      <div className="pmw-note">
        <p>The starts overlap, so they are far from separate tests. US markets also did better than most. We suggest you plan on the lower number.</p>
      </div>
    </section>
  );

  const mattersNote = (
    <section className="pmw-notes">
      <h2 className="pmw-h2">How to use this</h2>
      <div className="pmw-note">
        <p>You decide some of these, and markets or the law decide the rest. Start with the longest bar that is yours to change.</p>
        <Button onClick={() => onGo("what-if")}>Try your own mix</Button>
      </div>
    </section>
  );

  return (
    <Page
      title={title}
      lead={lead}
      tabs={(
        <Tabs<Mode>
          label="Stress test"
          active={mode}
          onSelect={setMode}
          items={[
            { id: "simulated", label: "Simulated markets", short: "Simulated" },
            { id: "history", label: "Real history", short: "History" },
            { id: "matters", label: "What matters most", short: "What matters" },
          ]}
        />
      )}
      aside={mode === "simulated" ? assumed : mode === "history" ? historyNote : mattersNote}
    >
      {problem && <div className="pmw-alert pmw-alert-danger" role="alert">{problem}</div>}

      {mode === "simulated" && !problem && (last
        ? (
          <>
            <div className={isRunning ? "pmw-stale" : undefined} aria-busy={isRunning}>
              <HundredFutures split={hundredOf(simulation, maxAge, settings.currentAge)} maxAge={maxAge} />
            </div>
            <Facts items={[
              { label: `Middle future at ${maxAge}`, value: formatCompactCurrency(last.p50), note: "in savings" },
              { label: "One in ten ends below", value: formatCompactCurrency(last.p10) },
              { label: "One in ten ends above", value: formatCompactCurrency(last.p90) },
              {
                label: "Where it runs out",
                value: failedAges.length > 0 ? `Around ${failedAges[failedAges.length >> 1]}` : "It doesn't",
                note: failedAges.length > 0 ? `earliest at ${failedAges[0]}` : "in any run of this test",
              },
            ]} />
            <Section title="How much is left along the way" meta="Savings in today's dollars">
              <div className={isRunning ? "pmw-stale" : undefined}>
                <FanChart
                  label={`Range of savings by age to ${maxAge}`}
                  data={simulation.years}
                  events={events}
                  selectedYear={selectedYear}
                  onSelectYear={onSelectYear}
                  height={340}
                />
              </div>
            </Section>
          </>
        )
        : <div className="pmw-chart-wait" role="status">Running {DEFAULT_RUNS.toLocaleString("en-US")} futures</div>)}

      {mode === "history" && !problem && starts.length > 0 && (pastRuns.length > 0
        ? (
          <>
            <Section title={`Savings left at ${maxAge}, by the year you began`} meta="Today's dollars">
              <div className={past.isRunning ? "pmw-stale" : undefined} aria-busy={past.isRunning}>
                <StartsChart
                  label={`Savings left at ${maxAge} for every starting year. ${pastRuns.length - lasted} of ${pastRuns.length} starts run out`}
                  starts={pastRuns.map((run) => ({ year: run.startYear ?? 0, value: run.endSavings, failedAge: run.failedAge }))}
                  endAge={maxAge}
                />
              </div>
            </Section>
            <Section title={lasted < pastRuns.length ? "The hardest starts" : "The closest call"}>
              <DataTable
                caption="The hardest starting years"
                columns={START_COLUMNS}
                rows={hardestStarts(pastRuns, (settings.retirementAge ?? 65) - settings.currentAge)}
                rowKey={(row) => row.year}
              />
            </Section>
          </>
        )
        : <div className="pmw-chart-wait" role="status">Replaying history</div>)}
      {mode === "history" && starts.length === 0 && (
        <p>We have market figures from 1928 to 2025, which is {2025 - 1928 + 1} years. A plan that runs longer than that has no start with enough years after it.</p>
      )}

      {mode === "matters" && !problem && (factors.ranked.length > 0 && score !== null
        ? (
          <div className={factors.isRunning ? "pmw-stale" : undefined} aria-busy={factors.isRunning}>
            <WhatMatters ranked={factors.ranked} base={score} />
          </div>
        )
        : <div className="pmw-chart-wait" role="status">Running the test for each change. This takes a few seconds</div>)}

      <Sources>
        {mode === "simulated"
          ? "Success means every bill is paid in every year. Another set of random markets would move the result by up to 3 in 100, so treat small differences as a tie."
          : mode === "history"
            ? "The last column is what stocks returned after inflation in the ten years after retirement, the years that decide most plans."
            : `Futures out of 100 that last to the end. The black line is your plan now, at ${score ?? "–"}. Lower Social Security follows the 2026 report of its trustees.`}
      </Sources>
    </Page>
  );
}
