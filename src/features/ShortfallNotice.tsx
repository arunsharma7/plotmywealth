import type { YearlySnapshot } from "../types";
import { formatCompactCurrency } from "../ui/charts";

export interface ShortfallNoticeProps {
  /** In today's dollars. */
  snapshots: YearlySnapshot[];
}

/** Says when the plan runs out of money, so a flat $0 line is never the only sign. */
export function ShortfallNotice({ snapshots }: ShortfallNoticeProps) {
  const shortYears = snapshots.filter((s) => s.shortfall > 0);
  const first = shortYears[0];
  if (!first) return null;

  const missing = shortYears.reduce((sum, item) => sum + item.shortfall, 0) / shortYears.length;

  return (
    <div className="pmw-alert pmw-alert-danger pmw-shortfall" role="status">
      <strong>This plan runs short of money, even with average returns, at age {first.age} ({first.year}).</strong>{" "}
      From then on, {shortYears.length === 1 ? "1 year has" : `${shortYears.length} years have`} bills that
      no income or account can cover, about {formatCompactCurrency(missing)} a year in
      today's dollars. Spending less, saving more or retiring later closes the gap.
    </div>
  );
}
