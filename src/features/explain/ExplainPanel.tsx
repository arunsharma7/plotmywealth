import type { ReactNode } from "react";
import { REAL_MARKETS } from "../../edition";
import {
  BOND_RETURN, BOND_SWING, EARLY_SOURCE, FIXED_RULES, HISTORY_SOURCES, marketsForPlan, OPENINGS, RULES_2027, STOCK_SWING, STRETCH_YEARS, swingOf,
} from "../../engine";
import type { PlanData, YearlySnapshot } from "../../types";
import { formatPercent, roundCurrency } from "../../ui/charts";
import { Lines } from "../../ui/components";
import { DATA_CREDIT, DATA_NOTE, FIRST_YEAR, FUTURES, OPENING_WORDS } from "../markets";
import { SourceList } from "./SourceList";
import type { ExplainTopic } from "./topics";

/** `snapshots` are in today's dollars. */
export function ExplainPanel({ topic, plan, snapshots }: {
  topic: ExplainTopic;
  plan: PlanData;
  snapshots: readonly YearlySnapshot[];
}): ReactNode {
  const { settings } = plan;
  const expected = settings.expectedReturn ?? 0.07;

  if (topic === "success") {
    const swing = REAL_MARKETS ? swingOf(marketsForPlan(settings)) : { stocks: STOCK_SWING, bonds: BOND_SWING };
    const average = REAL_MARKETS ? "Growth a year, compounded, and the usual swing" : "Average a year, and the usual swing";
    return (
      <div className="pmw-explain">
        <p>
          We play your plan forward {FUTURES} times. {REAL_MARKETS
            ? `Each time it runs through real years since ${FIRST_YEAR}, about ${STRETCH_YEARS} in a row before it jumps to another time. So crashes, inflation and recoveries come the way they really did.`
            : "Each time, every year gets its own random return for stocks and bonds."} A future counts as lasting when every bill is paid in every year to age {settings.maxAge}.
          One short year is a miss, even if later years recover.
        </p>
        <Lines items={[
          { id: "stocks", title: "Stocks", meta: average, value: `${formatPercent(expected)} ± ${formatPercent(swing.stocks, 0)}` },
          { id: "bonds", title: "Bonds", meta: average, value: `${formatPercent(BOND_RETURN)} ± ${formatPercent(swing.bonds, 0)}` },
          { id: "mix", title: "Your mix", meta: "Stocks and bonds", value: `${formatPercent(settings.stockAllocation, 0)} / ${formatPercent(settings.bondAllocation, 0)}` },
          { id: "inflation", title: "Inflation", value: formatPercent(settings.inflationRate) },
        ]} />
        <p>
          The same {FUTURES} markets are used each time, so a change in the answer comes from your
          change and not from luck. Another set of {REAL_MARKETS ? "futures" : "random markets"} would move it by a few futures in 100, so treat small
          differences as a tie.{REAL_MARKETS && " Other versions of your plan meet the first 1,000 of them, which is enough to compare."}
        </p>
        {settings.badStart && <p>Your plan is also set to retire into a bad start: its first ten years without work repeat 1965 to 1974 in every future.</p>}
        <p>
          {REAL_MARKETS
            ? "The ups and downs are history's, and the averages are your plan's own. The test knows nothing about today's market, and it can only reshuffle what has happened before, in the US."
            : "The test knows nothing about today's market. Real years are not random either: bad years can come in a row."}
        </p>
      </div>
    );
  }

  if (topic === "savings") {
    return (
      <div className="pmw-explain">
        <p>Savings are all your accounts plus any cash left over. A house, a car and other things you own are left out, because they only pay bills once you sell them.</p>
        <Lines items={plan.accounts.map((account) => ({
          id: account.id, title: account.accountName, value: roundCurrency(account.startingBalance),
        }))} />
      </div>
    );
  }

  if (topic === "retirement-spending") {
    const year = snapshots.find((item) => item.age >= (settings.retirementAge ?? 65));
    return (
      <div className="pmw-explain">
        <p>Everything you plan to spend in your first year of retirement, in today's dollars. Tax comes on top.</p>
        {year && (
          <Lines items={[
            { id: "living", title: "Spending", value: roundCurrency(year.expenses) },
            { id: "loans", title: "Loan payments", value: roundCurrency(year.loanPayments) },
            { id: "tax", title: "Tax", value: roundCurrency(year.taxes) },
          ]} />
        )}
      </div>
    );
  }

  if (topic === "lifetime-tax") {
    const total = (key: keyof YearlySnapshot["taxParts"]) => snapshots.reduce((sum, year) => sum + year.taxParts[key], 0);
    return (
      <div className="pmw-explain">
        <p>The sum of each year's tax from now to age {settings.maxAge}, in today's dollars, with your average return in every year.</p>
        <Lines items={[
          { id: "income", title: "Federal income tax", value: roundCurrency(total("income")) },
          { id: "payroll", title: "Payroll tax", meta: "Social Security and Medicare, taken from pay", value: roundCurrency(total("payroll")) },
          { id: "gains", title: "Tax on gains and dividends", value: roundCurrency(total("gains")) },
          { id: "state", title: "State tax", meta: settings.stateTaxRate ? `${formatPercent(settings.stateTaxRate)} flat` : "Not set. Add your rate under Assumptions", value: roundCurrency(total("state")) },
          ...(settings.abroad ? [{ id: "abroad", title: "Tax abroad", meta: "Your own rate", value: roundCurrency(total("abroad")) }] : []),
          { id: "penalty", title: "Early withdrawal penalty", value: roundCurrency(total("penalty")) },
        ]} />
        <p>
          We use the {RULES_2027.year} rules, the newest that are out. Later years use the same brackets, raised with your
          inflation figure. Laws will change, so this is a guide and not a forecast.
        </p>
        <SourceList sources={[...RULES_2027.sources, ...FIXED_RULES.sources]} />
      </div>
    );
  }

  if (topic === "market-history") {
    return (
      <div className="pmw-explain">
        <p>
          Stocks are the S&amp;P 500 with dividends. Bonds are the yearly return of a 10-year US Treasury bond, price change
          and interest together. We take real inflation out of each year and put your own inflation figure back in, so all
          amounts stay in today's dollars.
        </p>
        {REAL_MARKETS && <p>{DATA_NOTE}</p>}
        <SourceList sources={REAL_MARKETS ? [...HISTORY_SOURCES, EARLY_SOURCE] : HISTORY_SOURCES} />
        {REAL_MARKETS && <p>{DATA_CREDIT}</p>}
      </div>
    );
  }

  if (topic === "openings") {
    return (
      <div className="pmw-explain">
        <p>We sort every future by its first ten years of retirement, after inflation. These years decide most plans: money taken out after a fall isn't there for the recovery.</p>
        <Lines items={OPENINGS.map((id) => ({ id, title: OPENING_WORDS[id].name, meta: OPENING_WORDS[id].rule }))} />
        <p>High inflation is checked first, then a crash or slump, then a long bull. The groups come from what markets really did, so they are the same size whatever you own. Together they make up your answer.</p>
      </div>
    );
  }

  return (
    <div className="pmw-explain">
      <p>
        $100 will buy less later. We take {formatPercent(settings.inflationRate)} inflation a year out of every amount, so
        what you see for any year is what it would feel like to spend today.
      </p>
    </div>
  );
}
