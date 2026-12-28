import { BOND_RETURN } from "../../engine";
import { realReturn } from "../plan/labels";
import type { PlanSettings, YearlySnapshot } from "../../types";
import { formatFullCurrency } from "../../ui/charts";
import { Facts, Lines, Mark, Page, Section } from "../../ui/components";

export interface MilestonesViewProps {
  /** In today's dollars. */
  snapshots: YearlySnapshot[];
  settings: PlanSettings;
  onSelectYear: (year: number) => void;
}

const THRESHOLDS = [25_000, 50_000, 100_000, 250_000, 500_000, 1_000_000, 2_000_000, 5_000_000];

export function MilestonesView({ snapshots, settings, onSelectYear }: MilestonesViewProps) {
  const spending = settings.retirementSpending ?? 60_000;
  const retirementAge = settings.retirementAge ?? 65;
  // Growth after inflation, because the amounts are in today's dollars.
  const realGrowth = realReturn(settings, BOND_RETURN);

  const fiSnap = snapshots.find((s) => s.savings * 0.03 >= spending);
  const coastSnap = snapshots.find((s) => {
    const yearsToGo = Math.max(0, retirementAge - s.age);
    return s.savings * Math.pow(1 + realGrowth, yearsToGo) >= spending * 25;
  });

  return (
    <Page
      title={fiSnap
        ? <>Work becomes a choice at <Mark>{fiSnap.age}</Mark></>
        : <>Savings don't replace <Mark>all your spending</Mark> yet</>}
      lead={`That is when 3% of your savings covers ${formatFullCurrency(spending)} a year. Set that amount under Assumptions.`}
    >
      <Facts items={[
        {
          label: "Savings carry themselves",
          value: coastSnap ? `Age ${coastSnap.age}` : "Not reached",
          note: `they would grow to 25 years of spending by ${retirementAge} with no more saving`,
        },
        { label: "Retirement", value: `Age ${retirementAge}`, note: `in ${settings.currentYear + (retirementAge - settings.currentAge)}` },
        { label: "Plan runs until", value: `Age ${settings.maxAge}`, note: `${snapshots.length} years` },
      ]} />

      <Section title="What you own passes" meta="Today's dollars, after debt">
        <Lines items={THRESHOLDS.flatMap((threshold) => {
          const hit = snapshots.find((year) => year.netWorth >= threshold);
          return hit ? [{ id: String(threshold), title: formatFullCurrency(threshold), meta: `In ${hit.year}`, value: `Age ${hit.age}`, onClick: () => onSelectYear(hit.year) }] : [];
        })} empty="Nothing yet. The first mark is $25,000." />
      </Section>
    </Page>
  );
}
