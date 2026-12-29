import { useMemo } from "react";
import { describeChanges, FIXED_RULES, RULES_2027, successOf, taxOwedAtEnd, type SimulationResult } from "../../engine";
import type { PlanData, YearlySnapshot } from "../../types";
import { FanChart, formatCompactCurrency, formatFullCurrency, roundCurrency, TimeChart } from "../../ui/charts";
import { AdviceNote, BrandMark, type Column, DataTable, Facts } from "../../ui/components";
import { compareRows, type Contender } from "../compare/rows";
import { futuresPhrase } from "../home/phrases";
import { SourceList } from "../explain/SourceList";
import { FIRST_YEAR } from "../markets";
import { ACCOUNT_LABELS } from "../plan/labels";
import { planEvents } from "../planEvents";
import { OwedNote } from "../taxes/AfterTaxNote";
import { assumptionLines } from "./assumptions";

export type ReportPart = "years" | "taxes" | "versions" | "assumptions";

const COLUMNS: Column<YearlySnapshot>[] = [
  { id: "age", label: "Age", value: (year) => year.age },
  { id: "year", label: "Year", number: true, value: (year) => year.year },
  { id: "income", label: "Income", number: true, value: (year) => formatFullCurrency(year.income) },
  { id: "drawn", label: "From savings", number: true, value: (year) => formatFullCurrency(year.withdrawals) },
  { id: "spending", label: "Spending", number: true, value: (year) => formatFullCurrency(year.expenses + year.loanPayments) },
  { id: "tax", label: "Tax", number: true, value: (year) => formatFullCurrency(year.taxes) },
  { id: "left", label: "Savings left", number: true, value: (year) => formatCompactCurrency(year.savings) },
];

/** The plan on paper. The page shows it as a preview, and printing shows nothing else. */
export function PlanReport({ plan, snapshots, simulation, contenders, parts, named, madeOn }: {
  plan: PlanData;
  /** In today's dollars. */
  snapshots: YearlySnapshot[];
  simulation: SimulationResult;
  /** The plan and its versions, when there are any. */
  contenders: readonly Contender[];
  parts: ReadonlySet<ReportPart>;
  /** Shows the names of the plan, accounts, versions, things and countries. */
  named: boolean;
  madeOn: string;
}) {
  const { settings } = plan;
  // Versions and things are often named after people or places, so those names stay out as well.
  const events = useMemo(() => planEvents(named ? plan : withoutNames(plan)), [named, plan]);
  const shown = named ? contenders : contenders.map((item, index) => ({ ...item, name: index === 0 ? item.name : `Version ${index}` }));
  const success = successOf(simulation);
  const phrase = success === null ? null : futuresPhrase(success);
  const retirementAge = Math.max(settings.retirementAge ?? 65, settings.currentAge);
  const atRetirement = simulation.years.find((year) => year.age === retirementAge);
  const retired = snapshots.find((year) => year.age >= retirementAge);
  const lifetimeTax = snapshots.reduce((sum, year) => sum + year.taxes, 0);
  const taxLines = [
    { id: "tax", label: "All tax", color: "var(--loss)", values: snapshots.map((year) => year.taxes) },
  ];
  // History isn't tested here, so its row would be empty.
  const rows = compareRows(shown).filter((row) => row.id !== "history");
  const details = (plan.versions ?? []).filter((item) => contenders.some((other) => other.id === item.id))
    .map((item) => ({ id: item.id, name: shown.find((other) => other.id === item.id)!.name, text: describeChanges(item.changes).join(", ") || "no changes" }))
    .filter((item) => item.text !== item.name);

  return (
    <article className="pmw-paper" data-theme="notebook">
      <header className="pmw-paper-head">
        <span><BrandMark size={20} />{named ? settings.name : "Plan summary"}</span>
        <span>{madeOn}</span>
      </header>
      <h2 className="pmw-paper-title">
        {phrase ? <>The money lasts to {settings.maxAge} {phrase.before}{phrase.share}{phrase.after}</> : `A plan to age ${settings.maxAge}`}
      </h2>
      <p>Work stops at {settings.retirementAge ?? 65}. Tested against {simulation.runs.length.toLocaleString("en-US")} future scenarios built from real markets since {FIRST_YEAR}. All amounts are in the dollars of {settings.currentYear}.</p>
      {simulation.years.length > 0 && <FanChart label={`Range of savings by age, to ${settings.maxAge}`} data={simulation.years} events={events} height={280} />}
      <Facts items={[
        { label: "Savings today", value: formatCompactCurrency(plan.accounts.reduce((sum, account) => sum + account.startingBalance, 0)) },
        { label: "When work stops", value: atRetirement ? formatCompactCurrency(atRetirement.p50) : "–", note: "in the middle scenario" },
        { label: "Retirement spending", value: retired ? roundCurrency(retired.expenses + retired.loanPayments) : "–", note: "a year, plus tax" },
        { label: "Tax over the plan", value: formatCompactCurrency(lifetimeTax) },
      ]} />

      {/* A phone previews the first page only. The printed report has everything. */}
      <div className="pmw-paper-rest">
        {parts.has("years") && (
          <section>
            <h2 className="pmw-h2">Year by year, with average returns</h2>
            <DataTable caption="Every year of the plan" columns={COLUMNS} rows={snapshots} rowKey={(year) => year.year} />
          </section>
        )}
        {parts.has("taxes") && (
          <section>
            <h2 className="pmw-h2">Tax and accounts</h2>
            <TimeChart label="Tax each year" points={snapshots} lines={taxLines} events={events} height={220} />
            <table className="pmw-data">
              <thead><tr><th scope="col">Account</th><th scope="col">Today</th><th scope="col">At {settings.maxAge}</th></tr></thead>
              <tbody>
                {accountRows(plan, snapshots, named).map((row) => <tr key={row.id}><th scope="row">{row.label}</th><td>{row.now}</td><td>{row.then}</td></tr>)}
              </tbody>
            </table>
            <p><OwedNote owed={taxOwedAtEnd(plan)} age={settings.maxAge} /></p>
          </section>
        )}
        {parts.has("versions") && shown.length > 1 && (
          <section>
            <h2 className="pmw-h2">Versions side by side</h2>
            <table className="pmw-data">
              <thead><tr><th scope="col"><span className="pmw-hidden">What</span></th>{shown.map((item) => <th key={item.id} scope="col">{item.name}</th>)}</tr></thead>
              <tbody>{rows.map((row) => <tr key={row.id}><th scope="row">{row.label}</th>{row.values.map((value, index) => <td key={shown[index].id}>{value}</td>)}</tr>)}</tbody>
            </table>
            {details.length > 0 && <ul>{details.map((item) => <li key={item.id}><strong>{item.name}:</strong> {item.text}</li>)}</ul>}
          </section>
        )}
        {parts.has("assumptions") && (
          <section>
            <h2 className="pmw-h2">Assumptions</h2>
            <table className="pmw-data"><tbody>{assumptionLines(named ? plan : withoutNames(plan)).map(([label, value]) => <tr key={label}><th scope="row">{label}</th><td>{value}</td></tr>)}</tbody></table>
            <h2 className="pmw-h2">Where the rules come from</h2>
            <SourceList sources={[...RULES_2027.sources, ...FIXED_RULES.sources]} />
          </section>
        )}
      </div>
      <footer>A projection from the figures and assumptions in the plan. Real years will differ. <AdviceNote /></footer>
    </article>
  );
}

function withoutNames(plan: PlanData): PlanData {
  const { abroad } = plan.settings;
  return {
    ...plan,
    settings: { ...plan.settings, ...(abroad ? { abroad: { ...abroad, country: "" } } : {}) },
    realAssets: plan.realAssets.map((item) => ({ ...item, name: "home" })),
  };
}

function accountRows(plan: PlanData, snapshots: readonly YearlySnapshot[], named: boolean) {
  const last = snapshots[snapshots.length - 1];
  return plan.accounts.map((account, index) => ({
    id: account.id,
    label: named ? account.accountName : `Account ${index + 1}, ${ACCOUNT_LABELS[account.accountType]}`,
    now: formatFullCurrency(account.startingBalance),
    then: formatCompactCurrency(last?.accounts[account.id] ?? 0),
  }));
}
