import { useMemo } from "react";
import { BOND_RETURN } from "../../engine";
import type { PlanData, YearlySnapshot } from "../../types";
import { LifeTimeline, TimeChart, formatCompactCurrency, type TimelineTarget } from "../../ui/charts";
import { Lines, Mark, Page, Section } from "../../ui/components";
import { PAGES, PLAN_PAGES, type PageId } from "../pages";
import type { EditableItemType } from "../types";
import { planEvents } from "../planEvents";
import { owedNow, ownedValue, partValue, savedNow } from "./labels";

export interface PlanViewProps {
  plan: PlanData;
  /** In today's dollars. */
  snapshots: YearlySnapshot[];
  selectedYear: number | null;
  onSelectYear: (year: number) => void;
  onGo: (page: PageId) => void;
  /** Opens the item behind a timeline pin. Without it, the pin goes to its page. */
  onEditItem?: (type: EditableItemType, id: string) => void;
}

export function PlanView({ plan, snapshots, selectedYear, onSelectYear, onGo, onEditItem }: PlanViewProps) {
  const events = useMemo(() => planEvents(plan), [plan]);
  const owed = owedNow(plan);
  const owned = savedNow(plan) + ownedValue(plan);
  const selected = snapshots.findIndex((item) => item.year === selectedYear);
  const hasThings = snapshots.some((item) => item.totalAssets - item.savings > 0.5);
  const hasDebt = snapshots.some((item) => item.totalLiabilities > 0.5);
  const selectMoment = (target: TimelineTarget) => {
    if (target.itemType && target.itemId && onEditItem) onEditItem(target.itemType, target.itemId);
    else onGo(target.page);
  };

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
      <Section title="Turning points" meta="Select any moment to change it">
        <LifeTimeline plan={plan} onSelect={selectMoment} />
      </Section>
      <Lines items={PLAN_PAGES.filter((id) => id !== "plan").map((id) => ({
        id, title: PAGES[id].title, value: partValue(id, plan, BOND_RETURN), onClick: () => onGo(id),
      }))} />
    </Page>
  );
}
