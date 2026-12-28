import { Button, Page } from "../../ui/components";
import { EntryFrame } from "./EntryFrame";

/** Shown instead of a plan that came back with a closed tab. It says nothing about the plan itself. */
export function AwayView({ since, onCarryOn, onErase }: { since: number; onCarryOn: () => void; onErase: () => void }) {
  const when = new Date(since).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  return (
    <EntryFrame>
      <div className="pmw-entry-form">
        <Page title="Carry on, or erase it?" lead={`Your browser brought back a plan that was last open here on ${when}. If it isn't yours, please erase it.`}>
          <div className="pmw-form-stack">
            <Button block variant="primary" onClick={onCarryOn}>Carry on</Button>
            <Button block variant="danger" onClick={onErase}>Erase it for good</Button>
          </div>
        </Page>
      </div>
    </EntryFrame>
  );
}
