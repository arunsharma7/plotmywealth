import { useMemo } from "react";
import { BOND_RETURN } from "../../engine";
import type { PlanData, YearlySnapshot } from "../../types";
import { TimeChart, formatCompactCurrency } from "../../ui/charts";
import { Lines, Mark, Page } from "../../ui/components";
import { PAGES, PLAN_PAGES, type PageId } from "../pages";
import { planEvents } from "../planEvents";
import { owedNow, ownedValue, partValue, savedNow } from "./labels";

export interface PlanViewProps {
  plan: PlanData;
  /** In today's dollars. */
  snapshots: YearlySnapshot[];
  selectedYear: number | null;
  onSelectYear: (year: number) => void;
  onGo: (page: PageId) => void;
}

export function PlanView({ plan, snapshots, selectedYear, onSelectYear, onGo }: PlanViewProps) {
  const events = useMemo(() => planEvents(plan), [plan]);
  const owed = owedNow(plan);
  const owned = savedNow(plan) + ownedValue(plan);
  const selected = snapshots.findIndex((item) => item.year === selectedYear);
  const hasThings = snapshots.some((item) => item.totalAssets - item.savings > 0.5);
  const hasDebt = snapshots.some((item) => item.totalLiabilities > 0.5);

  return (
    <Page
      title={<>You own <Mark>{formatCompactCurrency(owned - owed)}</Mark> today</>}
      lead={owed > 0
        ? `That is ${formatCompactCurrency(owned)} in accounts and things, less ${formatCompactCurrency(owed)} of debt. Below is where it goes with average returns.`
        : "Below is where it goes with average returns every year. Real markets move around, and the stress test shows how much."}
    >
      <TimeChart
        label="What you own at each age with average returns, in today's dollars"
        points={snapshots}
        events={events}
        height={320}
        areas={[
          { id: "savings", label: "Savings", color: "var(--money-taxable)", values: snapshots.map((item) => item.savings) },
          ...(hasThings ? [{ id: "things", label: "House and other things", color: "var(--money-benefit)", values: snapshots.map((item) => item.totalAssets - item.savings) }] : []),
        ]}
        lines={hasDebt ? [{ id: "net", label: "After debt", color: "var(--ink)", values: snapshots.map((item) => item.netWorth) }] : []}
        selectedIndex={selected >= 0 ? selected : null}
        onSelect={(index) => onSelectYear(snapshots[index].year)}
      />
      <Lines items={PLAN_PAGES.filter((id) => id !== "plan").map((id) => ({
        id, title: PAGES[id].title, value: partValue(id, plan, BOND_RETURN), onClick: () => onGo(id),
      }))} />
    </Page>
  );
}
