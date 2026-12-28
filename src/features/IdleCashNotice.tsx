import { useMemo } from "react";
import { applyChanges, leavesCashIdle } from "../engine";
import type { PlanChanges, PlanData } from "../types";
import { Button } from "../ui/components";

/**
 * Leftover money that stays in cash earns nothing. That hardly moves how often a plan lasts, but it can
 * turn around which of two plans ends with more savings, so pages that compare plans say so.
 */
export function IdleCashNotice({ plan, mix, advice, onInvest }: {
  plan: PlanData;
  mix: PlanChanges;
  /** On pages that suggest moves. Their gains already count leftover money as invested. */
  advice: boolean;
  onInvest: () => void;
}) {
  const shows = useMemo(
    () => [plan, applyChanges(plan, mix), ...(plan.versions ?? []).map((item) => applyChanges(plan, item.changes))].some(leavesCashIdle),
    [plan, mix],
  );
  if (!shows) return null;
  return (
    <div className="pmw-callout pmw-idle-cash">
      {advice
        ? <p><strong>Invest leftover money first.</strong> Your plan leaves money it doesn't need in cash, where it earns nothing. The gains on this page count it as invested, so that they come from the move itself. Until you invest it, a move may change little in your plan.</p>
        : <p><strong>Savings at the end can mislead here.</strong> Your plan leaves money it doesn't need in cash, where it earns nothing. How often the plan lasts hardly changes with that, but what is left at the end does.</p>}
      <Button onClick={onInvest}>Invest it instead</Button>
    </div>
  );
}
