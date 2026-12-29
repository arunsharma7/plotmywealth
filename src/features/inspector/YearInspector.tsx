import { CONVERTED_ACCOUNT_ID, LEFTOVER_ACCOUNT_ID } from "../../engine";
import type { PlanData, YearlySnapshot } from "../../types";
import { formatFullCurrency } from "../../ui/charts";
import { Button, Row, Tag } from "../../ui/components";
import { healthCost } from "../cashflow/money";
import { ACCOUNT_LABELS } from "../plan/labels";

export interface YearInspectorProps {
  year: number;
  plan: PlanData;
  /** In today's dollars. */
  snapshots: YearlySnapshot[];
  onSelectYear: (year: number) => void;
}

export function YearInspector({ year, plan, snapshots, onSelectYear }: YearInspectorProps) {
  const index = snapshots.findIndex((s) => s.year === year);
  const snapshot = index >= 0 ? snapshots[index] : snapshots[0];

  if (!snapshot) {
    return <div className="pmw-small">This year is not in the plan.</div>;
  }

  const prevYear = index > 0 ? snapshots[index - 1].year : null;
  const nextYear = index >= 0 && index < snapshots.length - 1 ? snapshots[index + 1].year : null;
  const isRetired = snapshot.age >= (plan.settings.retirementAge ?? 65);

  return (
    <div className="pmw-year-inspector">
      <div className="pmw-year-nav">
        <Button
          size="sm"
          variant="secondary"
          disabled={prevYear === null}
          onClick={() => prevYear !== null && onSelectYear(prevYear)}
        >
          Year before
        </Button>
        <Tag tone={isRetired ? "cobalt" : "positive"}>
          {isRetired ? "Retired" : "Working"}
        </Tag>
        <Button
          size="sm"
          variant="secondary"
          disabled={nextYear === null}
          onClick={() => nextYear !== null && onSelectYear(nextYear)}
        >
          Year after
        </Button>
      </div>

      <div className="pmw-year-hero">
        <div className="pmw-small">What you own, age {snapshot.age}, in today's dollars</div>
        <div className="pmw-year-hero-value">{formatFullCurrency(snapshot.netWorth)}</div>
      </div>

      <div className="pmw-inspector-section">
        <div className="pmw-section-label">What you own and owe</div>
        <Row title="Everything you own" value={formatFullCurrency(snapshot.totalAssets)} valueTone="positive" />
        <Row
          title="Debt"
          value={formatFullCurrency(snapshot.totalLiabilities)}
          valueTone={snapshot.totalLiabilities > 0 ? "danger" : "muted"}
        />
      </div>

      <div className="pmw-inspector-section">
        <div className="pmw-section-label">Accounts</div>
        {plan.accounts.length === 0 ? (
          <div className="pmw-small">No accounts yet.</div>
        ) : (
          plan.accounts.map((account) => (
            <Row
              key={account.id}
              title={account.accountName}
              meta={ACCOUNT_LABELS[account.accountType]}
              value={formatFullCurrency(snapshot.accounts[account.id] ?? 0)}
            />
          ))
        )}
        {(snapshot.accounts[LEFTOVER_ACCOUNT_ID] ?? 0) > 0.5 && (
          <Row title="Leftover money, invested" meta="In a brokerage account of its own" value={formatFullCurrency(snapshot.accounts[LEFTOVER_ACCOUNT_ID])} />
        )}
        {(snapshot.accounts[CONVERTED_ACCOUNT_ID] ?? 0) > 0.5 && (
          <Row title="Roth from conversions" meta="In an account of its own" value={formatFullCurrency(snapshot.accounts[CONVERTED_ACCOUNT_ID])} />
        )}
        {snapshot.unallocatedCash > 0.5 && (
          <Row
            title="Leftover cash"
            meta="Income no savings rule placed. Earns nothing."
            value={formatFullCurrency(snapshot.unallocatedCash)}
          />
        )}
      </div>

      <div className="pmw-inspector-section">
        <div className="pmw-section-label">Money in and out</div>
        <Row title="Income" value={formatFullCurrency(snapshot.income)} valueTone="positive" />
        {snapshot.socialSecurity > 0 && (
          <Row title="Of which Social Security" value={formatFullCurrency(snapshot.socialSecurity)} valueTone="muted" />
        )}
        {Math.abs(snapshot.saleProceeds) > 0.5 && (
          <Row title="From things you sold" meta="After costs and the loans on them" value={formatFullCurrency(snapshot.saleProceeds)} valueTone="positive" />
        )}
        <Row title="Spending" value={formatFullCurrency(snapshot.expenses)} />
        {healthCost(snapshot) > 0.5 && (
          <Row
            title="Of which health coverage"
            meta={snapshot.health.credit > 0.5 ? `After a credit of ${formatFullCurrency(snapshot.health.credit)}` : undefined}
            value={formatFullCurrency(healthCost(snapshot))}
            valueTone="muted"
          />
        )}
        {snapshot.trimmed > 0.5 && <Row title="Given up this year" meta="Spending that can shrink" value={formatFullCurrency(snapshot.trimmed)} valueTone="muted" />}
        <Row title="Tax" value={formatFullCurrency(snapshot.taxes)} valueTone="danger" />
        {snapshot.loanPayments > 0 && (
          <Row title="Loan payments" value={formatFullCurrency(snapshot.loanPayments)} />
        )}
        <Row title="Saved by your rules" value={formatFullCurrency(snapshot.contributions)} />
        {snapshot.leftover > 0.5 && (
          <Row title="Left over" meta={plan.settings.surplus === "brokerage" ? "Invested" : "Kept in cash"} value={formatFullCurrency(snapshot.leftover)} />
        )}
        {snapshot.employerMatch > 0 && (
          <Row title="Employer match" value={formatFullCurrency(snapshot.employerMatch)} valueTone="positive" />
        )}
        <Row title="Withdrawals" value={formatFullCurrency(snapshot.withdrawals)} />
        {snapshot.rmds > 0 && (
          <Row title="Of which required withdrawals" value={formatFullCurrency(snapshot.rmds)} valueTone="muted" />
        )}
        {snapshot.converted > 0.5 && <Row title="Moved to a Roth" meta="Taxed as income this year" value={formatFullCurrency(snapshot.converted)} valueTone="muted" />}
        {snapshot.harvested > 0.5 && <Row title="Gains taken early" meta="At the 0% rate, and bought back" value={formatFullCurrency(snapshot.harvested)} valueTone="muted" />}
        {snapshot.shortfall > 0 && (
          <Row title="Not covered" meta="Bills no income or account could pay" value={formatFullCurrency(snapshot.shortfall)} valueTone="danger" />
        )}
      </div>
    </div>
  );
}
