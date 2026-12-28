import { useMemo, useState } from "react";
import type { PlanData, YearlySnapshot } from "../../types";
import { formatCompactCurrency, formatFullCurrency, roundCurrency, TimeChart } from "../../ui/charts";
import { Button, type Column, DataTable, Icon, Mark, Page, Section } from "../../ui/components";
import { planEvents } from "../planEvents";
import { downloadText, sanitizeFileName } from "../../storage";
import { paidFrom, spentIn, yearsAsCsv } from "./money";
import { MoneyPicture } from "./MoneyPicture";

export interface CashFlowViewProps {
  plan: PlanData;
  /** In today's dollars. */
  snapshots: YearlySnapshot[];
  selectedYear: number | null;
  onSelectYear: (year: number) => void;
}

export function CashFlowView({ plan, snapshots, selectedYear, onSelectYear }: CashFlowViewProps) {
  const events = useMemo(() => planEvents(plan), [plan]);
  const retirementAge = plan.settings.retirementAge ?? 65;
  const retired = snapshots.filter((year) => year.age >= retirementAge);
  const gap = retired.filter((year) => year.socialSecurity < 1);
  const drawn = gap.length > 0 ? gap.reduce((sum, year) => sum + year.withdrawals, 0) / gap.length : 0;
  const selected = snapshots.findIndex((year) => year.year === selectedYear);
  const [picked, setPicked] = useState<number | null>(null);
  // Until a year is picked, the picture shows the first one without pay, or the first of the plan.
  const start = gap[0] ?? retired[0] ?? snapshots[0];
  const shownIndex = Math.max(0, snapshots.findIndex((year) => year.year === (selectedYear ?? picked ?? start?.year)));
  const shown = snapshots.at(shownIndex);
  const step = (by: number) => {
    const next = snapshots[shownIndex + by];
    if (!next) return;
    setPicked(next.year);
    if (selectedYear !== null) onSelectYear(next.year);
  };
  const hasShortfall = snapshots.some((year) => year.shortfall > 0);

  const series = (pick: (year: YearlySnapshot) => number) => snapshots.map(pick);
  const stack = [
    { id: "wages", label: "Pay and other income", color: "var(--money-work)", values: series((year) => paidFrom(year).wages) },
    { id: "benefits", label: "Social Security", color: "var(--money-benefit)", values: series((year) => year.socialSecurity) },
    { id: "sale", label: "Things you sold", color: "var(--series-amber)", values: series((year) => year.saleProceeds) },
    { id: "brokerage", label: "Cash and brokerage", color: "var(--money-taxable)", values: series((year) => paidFrom(year).brokerage) },
    { id: "deferred", label: "401(k) and IRA", color: "var(--money-deferred)", values: series((year) => paidFrom(year).deferred) },
    { id: "free", label: "Roth", color: "var(--money-free)", values: series((year) => paidFrom(year).taxFree) },
  ].filter((item) => item.values.some((value) => value > 0.5));

  const columns: Column<YearlySnapshot>[] = [
    { id: "year", label: "Year", value: (year) => year.year },
    { id: "age", label: "Age", number: true, value: (year) => year.age },
    { id: "income", label: "Income", number: true, wide: true, value: (year) => formatFullCurrency(year.income) },
    { id: "savings", label: "From savings", number: true, wide: true, value: (year) => formatFullCurrency(year.withdrawals) },
    { id: "spending", label: "Spending", number: true, value: (year) => formatCompactCurrency(year.expenses + year.loanPayments) },
    { id: "tax", label: "Tax", number: true, value: (year) => formatCompactCurrency(year.taxes) },
    { id: "saved", label: "Saved", number: true, wide: true, value: (year) => formatFullCurrency(year.contributions) },
    ...(hasShortfall ? [{ id: "short", label: "Not covered", number: true, value: (year: YearlySnapshot) => (year.shortfall > 0 ? formatCompactCurrency(year.shortfall) : "–") }] : []),
    { id: "left", label: "Savings left", number: true, value: (year) => formatCompactCurrency(year.savings) },
  ];

  const lastGap = gap.at(-1);
  return (
    <Page
      title={gap.length > 1 && lastGap
        ? <>From {gap[0].age} to {lastGap.age} you live on savings, about <Mark>{roundCurrency(drawn)} a year</Mark></>
        : <>You spend about <Mark>{roundCurrency(retired.length > 0 ? spentIn(retired[0]) : spentIn(snapshots[0]))} a year</Mark>{retired.length > 0 ? " in retirement" : ""}</>}
      lead="Each bar shows where a year's money comes from. The line is what you spend, tax included. While you work, the part of the bar above the line is saved."
    >
      <TimeChart
        label="Where each year's money comes from, and what is spent, in today's dollars"
        points={snapshots}
        events={events}
        height={360}
        stack={stack}
        lines={[{ id: "spent", label: "Spending and tax", color: "var(--ink)", values: series(spentIn) }]}
        selectedIndex={selected >= 0 ? selected : null}
        onSelect={(index) => onSelectYear(snapshots[index].year)}
      />
      {shown && (
        <Section
          title={`${shown.year}, when you're ${shown.age}`}
          meta={(
            <span className="pmw-step-btns">
              <button type="button" className="pmw-icon-btn" onClick={() => step(-1)} disabled={shownIndex === 0} aria-label="Year before"><Icon name="back" /></button>
              <button type="button" className="pmw-icon-btn" onClick={() => step(1)} disabled={shownIndex >= snapshots.length - 1} aria-label="Year after"><Icon name="right" /></button>
            </span>
          )}
        >
          <MoneyPicture year={shown} />
        </Section>
      )}
      <Section title="Year by year" meta="Today's dollars. Open a year for the details">
        <DataTable
          caption="Money in and out for each year of the plan"
          columns={columns}
          rows={snapshots}
          rowKey={(year) => year.year}
          selected={selectedYear}
          onSelect={(year) => onSelectYear(year.year)}
        />
        <div className="pmw-actions">
          <Button onClick={() => downloadText(yearsAsCsv(snapshots), `${sanitizeFileName(plan.settings.name)}-years.csv`, "text/csv")}>Download for a spreadsheet</Button>
        </div>
      </Section>
    </Page>
  );
}
