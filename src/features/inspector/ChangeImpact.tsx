import { useState } from "react";
import { outOf100 } from "../home/phrases";

/** What the open edit does to the answer, against where it stood when the panel opened. */
export function ChangeImpact({ success, isRunning }: { success: number | null; isRunning: boolean }) {
  const [before] = useState(success);
  if (success === null) return null;
  const now = outOf100(success);
  const then = before === null ? now : outOf100(before);
  return (
    <div className="pmw-impact" role="status" aria-busy={isRunning}>
      <span className="pmw-small">Scenarios that last to the end</span>
      <strong className={isRunning ? "pmw-stale" : undefined}>{then === now ? `${now} of 100` : `${then} to ${now} of 100`}</strong>
    </div>
  );
}
