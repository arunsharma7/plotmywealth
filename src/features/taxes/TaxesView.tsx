import { useMemo, useState } from "react";
import { taxMoves, type TaxMove } from "../../engine";
import type { PlanData, YearlySnapshot } from "../../types";
import { formatCompactCurrency, roundCurrency, TimeChart } from "../../ui/charts";
import { Button, Icon, Lines, Mark, Page, Section, Sources } from "../../ui/components";
import type { PageId } from "../pages";
import { planEvents } from "../planEvents";
import { taxSteps } from "./taxes";
import { TaxTabs } from "./TaxTabs";
import { AfterTaxNote } from "./AfterTaxNote";

const MOVE_PAGE: Record<TaxMove["id"], PageId> = { conversion: "roth", mix: "withdrawals", harvest: "gains" };

export interface TaxesViewProps {
  plan: PlanData;
  /** In today's dollars. */
  snapshots: YearlySnapshot[];
  onGo: (page: PageId) => void;
}

export function TaxesView({ plan, snapshots, onGo }: TaxesViewProps) {
  const { settings } = plan;
  const events = useMemo(() => planEvents(plan), [plan]);
  const moves = useMemo(() => taxMoves(plan), [plan]);
  const [index, setIndex] = useState(0);
  const shown = snapshots.at(Math.min(index, snapshots.length - 1));

  const lifetime = snapshots.reduce((sum, year) => sum + year.taxes, 0);
  const retirementAge = settings.retirementAge ?? 65;
  const working = snapshots.filter((year) => year.age < retirementAge).reduce((sum, year) => sum + year.taxes, 0);
  const share = lifetime > 0 ? Math.round((working / lifetime) * 100) : 0;
  const retired = snapshots.filter((year) => year.age >= retirementAge);
  const lowest = retired.length > 1 ? retired.reduce((least, year) => (year.taxes < least.taxes ? year : least)) : null;

  const series = (pick: (parts: YearlySnapshot["taxParts"]) => number) => snapshots.map((year) => pick(year.taxParts));
  const stack = [
    { id: "income", label: "Federal income tax", color: "var(--series-cobalt)", values: series((parts) => parts.income) },
    { id: "gains", label: "On gains", color: "var(--series-forest)", values: series((parts) => parts.gains) },
    { id: "state", label: "State", color: "var(--money-benefit)", values: series((parts) => parts.state) },
    { id: "payroll", label: "On pay", color: "var(--money-work)", values: series((parts) => parts.payroll) },
    { id: "abroad", label: "Tax abroad", color: "var(--series-amber)", values: series((parts) => parts.abroad) },
    { id: "penalty", label: "Early penalty", color: "var(--danger)", values: series((parts) => parts.penalty) },
  ].filter((item) => item.values.some((value) => value > 0.5));

  return (
    <Page
      advice
      title={lifetime < 500 ? "This plan pays almost no tax" : <>You'll pay about <Mark>{formatCompactCurrency(lifetime)}</Mark> in tax over your life</>}
      lead={(
        <>
          {share > 0 && share < 100 && `${share}% of it falls before you retire. `}
          {lowest && `In retirement it is lowest at ${lowest.age}, and low years are where planning helps. `}
          All in today's dollars.
        </>
      )}
      tabs={<TaxTabs active="taxes" onGo={onGo} />}
      aside={(
        <section className="pmw-notes">
          <h2 className="pmw-h2">What is counted</h2>
          <div className="pmw-note"><p>Federal income tax, tax on gains and on Social Security, tax on pay, and one flat state rate that you set.</p></div>
          <div className="pmw-note">
            <h3>What isn't</h3>
            <p>Itemized deductions, tax credits for children, local tax, and state rules for pensions. If one of these matters to you, the real bill will differ.</p>
          </div>
        </section>
      )}
    >
      {stack.length > 0 && (
        <TimeChart label="Tax paid each year, by kind" points={snapshots} stack={stack} events={events} height={310} selectedIndex={index} onSelect={setIndex} />
      )}

      <Section title="Ways to pay less" meta="After tax at the end of the plan">
        <Lines
          empty="Nothing we tried leaves you clearly better off. We looked at Roth conversions, the order of withdrawals and taking gains early."
          items={moves.map((move) => ({ id: move.id, title: move.title, value: `${formatCompactCurrency(move.gain)} more`, onClick: () => onGo(MOVE_PAGE[move.id]) }))}
        />
        {moves.length > 1 && <p className="pmw-small">Each one is tried alone. Together they gain less than their sum, because they use the same low tax years.</p>}
      </Section>

      {shown && (
        <Section
          title={`How the tax of ${shown.year} adds up`}
          meta={(
            <span className="pmw-step-btns">
              <button type="button" className="pmw-icon-btn" aria-label="Year before" disabled={index <= 0} onClick={() => setIndex(index - 1)}><Icon name="back" /></button>
              <button type="button" className="pmw-icon-btn" aria-label="Year after" disabled={index >= snapshots.length - 1} onClick={() => setIndex(index + 1)}><Icon name="right" /></button>
            </span>
          )}
        >
          <table className="pmw-data pmw-sums">
            <caption className="pmw-small">When you're {shown.age}</caption>
            <tbody>
              {taxSteps(settings, shown).map((step) => (
                <tr key={step.id} className={step.total ? "selected" : undefined}><th scope="row">{step.label}</th><td className="num">{step.value}</td></tr>
              ))}
            </tbody>
          </table>
          {shown.taxes > 0.5 && shown.income + shown.withdrawals > 0 && (
            <p className="pmw-small">That is {roundCurrency(shown.taxes / 12)} a month, or {Math.round((shown.taxes / (shown.income + shown.withdrawals)) * 100)}% of what came in.</p>
          )}
        </Section>
      )}

      <Sources>
        <AfterTaxNote age={settings.maxAge} /> Federal rules for 2027, from the IRS. Later years use the same rules, raised with your inflation figure. <button type="button" className="pmw-link" onClick={() => onGo("assumptions")}>All sources and dates</button>
      </Sources>
      <div className="pmw-actions"><Button onClick={() => onGo("withdrawals")}>Choose which savings pay first</Button></div>
    </Page>
  );
}
