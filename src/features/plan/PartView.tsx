import type { ReactNode } from "react";
import type { Expense, PlanData } from "../../types";
import { formatCompactCurrency, formatFullCurrency, formatPercent, roundCurrency } from "../../ui/charts";
import { Button, Icon, Lines, Mark, Page, Section, type LineItem } from "../../ui/components";
import { pickTextFile } from "../../ui/files";
import type { PageId } from "../pages";
import type { EditableItemType, ItemPreset } from "../types";
import { ACCOUNT_LABELS, amountNow, INCOME_LABELS, loanPaymentsNow, ownedValue, owedNow, savedNow, whenLabel } from "./labels";
import { readSpending } from "./spendingFile";
import { loanPayoffSummary } from "../../engine";

export interface PartViewProps {
  part: "income" | "spending" | "accounts" | "property" | "saving";
  plan: PlanData;
  onAdd: (type: EditableItemType, preset?: ItemPreset) => void;
  onEdit: (type: EditableItemType, id: string) => void;
  onAddSpending: (items: Expense[]) => void;
  onProblem: (message: string) => void;
  onGo: (page: PageId) => void;
}

function AddButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return <Button onClick={onClick}><Icon name="plus" size={16} />{children}</Button>;
}

const who = (owner: string): string => (owner === "partner" ? "Partner" : owner === "joint" ? "Both" : "You");

export function PartView({ part, plan, onAdd, onEdit, onAddSpending, onProblem, onGo }: PartViewProps) {
  const { settings } = plan;
  const couple = settings.partnerAge !== undefined || settings.filingStatus === "marriedFilingJointly";

  if (part === "income") {
    const lines: LineItem[] = plan.income.map((item) => ({
      id: item.id, title: item.name,
      meta: [INCOME_LABELS[item.incomeType], couple && who(item.owner), whenLabel(item, settings)].filter(Boolean).join(" · "),
      value: formatFullCurrency(item.amount), onClick: () => onEdit("income", item.id),
    }));
    if (settings.socialSecurityAmount && !plan.income.some((item) => item.incomeType === "socialSecurity")) {
      lines.push({
        id: "benefit", title: "Social Security", meta: `From ${settings.socialSecurityStartAge ?? 67}. Kept under Assumptions`,
        value: formatFullCurrency(settings.socialSecurityAmount), onClick: () => onGo("assumptions"),
      });
    }
    return (
      <Page
        title={<>You bring in <Mark>{roundCurrency(amountNow(plan.income, settings))}</Mark> this year</>}
        lead="Before tax, in today's dollars. Pay can end when you retire, so the two always move together."
      >
        <Lines items={lines} empty="No income yet." />
        <div className="pmw-actions">
          <AddButton onClick={() => onAdd("income")}>Add income</AddButton>
          <Button size="sm" onClick={() => onAdd("income", "partTime")}>Part-time work</Button>
          <Button size="sm" onClick={() => onAdd("income", "windfall")}><Icon name="windfall" size={15} />One-time windfall</Button>
          <Button size="sm" onClick={() => onAdd("income", "socialSecurity")}>Social Security</Button>
        </div>
      </Page>
    );
  }

  if (part === "spending") {
    const loans = plan.liabilities.filter((loan) => !loan.isPaidOff && loan.currentBalance > 0);
    const health = settings.health;
    const hasMarketplace = Boolean(health?.premium);
    const hasMedicare = Boolean(health?.medicare);
    const healthMeta = hasMarketplace && hasMedicare
      ? "Marketplace before 65 and Medicare from 65"
      : hasMedicare ? "Medicare from 65"
        : hasMarketplace ? "Marketplace before 65"
          : "Not set up yet · Add Marketplace cover before 65 and Medicare from 65";
    const healthValue = hasMarketplace && health?.premium
      ? `${formatFullCurrency(health.premium)}/yr`
      : hasMedicare ? "On" : "None yet";
    return (
      <Page
        title={<>You spend <Mark>{roundCurrency(amountNow(plan.expenses, settings) + loanPaymentsNow(plan))}</Mark> this year</>}
        lead="Everything else in the plan rests on this page. Dates can follow an event, such as retirement, so they move when it does."
      >
        <Lines empty="No spending yet." items={[
          ...plan.expenses.map((item) => ({
            id: item.id, title: item.name,
            meta: `${whenLabel(item, settings)} · ${item.isEssential ? "Must have" : "Nice to have"}${item.canShrink ? " · Can shrink" : ""}`,
            value: formatFullCurrency(item.amount), onClick: () => onEdit("expense", item.id),
          })),
          ...loans.map((loan) => {
            const payoff = loanPayoffSummary(loan, settings, plan);
            return {
              id: loan.id, title: loan.name,
              meta: payoff ? `Loan payment · ${payoff}` : "Loan payment, from Home and debts",
              value: formatFullCurrency(loan.monthlyPayment * 12), onClick: () => onEdit("liability", loan.id),
            };
          }),
        ]} />
        <div className="pmw-actions">
          <AddButton onClick={() => onAdd("expense")}>Add spending</AddButton>
          <Button size="sm" onClick={() => onAdd("expense", "medicalPhase")}><Icon name="medical" size={15} />Medical / care phase</Button>
          <Button size="sm" onClick={() => onAdd("expense", "oneTimeCost")}><Icon name="once" size={15} />One-time cost</Button>
          <Button onClick={() => pickTextFile("text/csv,.csv", (text) => {
            const { items, problem } = readSpending(text, settings.currentYear);
            if (problem) onProblem(problem);
            else onAddSpending(items);
          })}>Bring in a spreadsheet</Button>
        </div>
        <p className="pmw-small">A spreadsheet needs the columns name and amount a year. First year, last year and nice to have (yes) are optional. Save it as CSV first.</p>
        <Section title="Health cover">
          <Lines items={[{
            id: "health", title: "Health cover in retirement", meta: healthMeta,
            value: healthValue, onClick: () => onGo("health"),
          }]} />
        </Section>
      </Page>
    );
  }

  if (part === "accounts") {
    return (
      <Page
        title={<>You've saved <Mark>{formatCompactCurrency(savedNow(plan))}</Mark></>}
        lead="The kind of account decides when it is taxed. A house and loans have their own page."
      >
        <Lines empty="No accounts yet." items={plan.accounts.map((item) => ({
          id: item.id, title: item.accountName,
          meta: [ACCOUNT_LABELS[item.accountType], couple && who(item.owner)].filter(Boolean).join(" · "),
          value: formatFullCurrency(item.startingBalance), onClick: () => onEdit("account", item.id),
        }))} />
        <div className="pmw-actions"><AddButton onClick={() => onAdd("account")}>Add an account</AddButton></div>
      </Page>
    );
  }

  if (part === "property") {
    const owed = owedNow(plan);
    return (
      <Page
        title={ownedValue(plan) > 0 || owed > 0
          ? <>Your home and things are worth <Mark>{formatCompactCurrency(ownedValue(plan) - owed)}</Mark> after debt</>
          : "No home or debts yet"}
        lead="These don't pay bills unless you sell them. Give a house a year to sell and the money joins your savings, after costs, the loan and any tax."
      >
        <Section title="What you own">
          <Lines empty="Nothing yet." items={plan.realAssets.map((item) => {
            const isFuture = item.purchaseYear > settings.currentYear;
            const buyAge = settings.currentAge + item.purchaseYear - settings.currentYear;
            const sellAge = item.sellYear === undefined ? undefined : settings.currentAge + item.sellYear - settings.currentYear;
            const meta = [
              item.assetType === "overseas"
                ? (item.sourceCurrency && item.sourceAmount
                  ? `Overseas · ${item.sourceCurrency} ${Math.round(item.sourceAmount).toLocaleString("en-US")} → USD`
                  : "Overseas")
                : "",
              isFuture ? `Planned purchase at age ${buyAge} (${item.purchaseYear})` : "",
              `Grows ${formatPercent(item.growthRate)} a year`,
              item.sellYear !== undefined ? `Sold at age ${sellAge} (${item.sellYear})` : "You keep it",
            ].filter(Boolean).join(" · ");
            return {
              id: item.id, title: item.name, meta,
              value: formatFullCurrency(isFuture ? (item.purchasePrice || item.currentValue) : item.currentValue),
              onClick: () => onEdit("asset", item.id),
            };
          })} />
        </Section>
        <Section title="What you owe">
          <Lines empty="No debts." items={plan.liabilities.map((item) => {
            const payoff = item.isPaidOff ? null : loanPayoffSummary(item, settings, plan);
            return {
              id: item.id, title: item.name,
              meta: `${formatPercent(item.interestRate, 2)} interest · ${formatFullCurrency(item.monthlyPayment)} a month${payoff ? ` · ${payoff}` : ""}`,
              value: item.isPaidOff ? "Paid off" : formatFullCurrency(item.currentBalance), onClick: () => onEdit("liability", item.id),
            };
          })} />
        </Section>
        <div className="pmw-actions">
          <AddButton onClick={() => onAdd("asset")}>Add something you own</AddButton>
          <AddButton onClick={() => onAdd("liability")}>Add a debt</AddButton>
          <Button size="sm" onClick={() => onAdd("asset", "overseasAsset")}><Icon name="globe" size={15} />Overseas asset</Button>
          <Button size="sm" onClick={() => onAdd("asset", "futurePurchase")}><Icon name="flag" size={15} />Future purchase</Button>
        </div>
      </Page>
    );
  }

  const saves = plan.cashFlowPriorities.filter((rule) => rule.action !== "withdraw").sort((a, b) => a.priority - b.priority);
  const draws = plan.cashFlowPriorities.filter((rule) => rule.action === "withdraw").sort((a, b) => (a.drawdownPriority ?? 99) - (b.drawdownPriority ?? 99));
  const nameOf = (id: string | undefined) => plan.accounts.find((item) => item.id === id)?.accountName ?? "No account picked";
  return (
    <Page
      title={saves.length > 0 ? "Where your savings go while you work" : "Nothing is set aside on purpose yet"}
      lead="Rules are filled from the top until the year's money is used up. An employer's match comes on top, from the pay it belongs to."
    >
      <Section title="While you work">
        <Lines empty="No saving rules. All that is left each year goes where you say below." items={saves.map((rule, index) => ({
          id: rule.id, title: `${index + 1}. ${rule.name}`, meta: `To ${nameOf(rule.targetAccountId)}`,
          value: rule.contributionType.startsWith("percent") ? `${rule.contributionAmount}% of pay` : `${formatFullCurrency(rule.contributionAmount)} a year`,
          onClick: () => onEdit("flow", rule.id),
        }))} />
      </Section>
      <Section title="In every year">
        <Lines items={[
          {
            id: "surplus", title: "Money left over", meta: "After tax, spending and the rules above",
            value: settings.surplus === "brokerage" ? "Invested" : "Kept in cash", onClick: () => onGo("assumptions"),
          },
          {
            id: "order", title: "When you need savings", meta: draws.length > 0 ? `First ${draws.map((rule) => nameOf(rule.drawdownAccountId)).join(", then ")}` : "Cash first, then brokerage, 401(k) and IRA, then Roth",
            value: settings.withdrawalStrategy === "proportional" ? "From all, in proportion" : "One after another", onClick: () => onGo("assumptions"),
          },
          ...draws.map((rule) => ({ id: rule.id, title: rule.name, meta: "Your own place in the order", value: `Number ${rule.drawdownPriority ?? 1}`, onClick: () => onEdit("flow", rule.id) })),
        ]} />
      </Section>
      <div className="pmw-actions"><AddButton onClick={() => onAdd("flow")}>Add a rule</AddButton></div>
    </Page>
  );
}
