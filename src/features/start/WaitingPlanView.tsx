import { useState } from "react";
import type { WaitingPlan } from "../../state/usePlanStore";
import { downloadPlanJson } from "../../storage";
import { Button, Page } from "../../ui/components";
import { EntryFrame } from "./EntryFrame";

export interface WaitingPlanViewProps {
  item: WaitingPlan;
  signedIn: boolean;
  /** Null in a build without accounts. */
  onAdd: (() => void) | null;
  /** Null while another plan is open, which it would take the place of. */
  onOpen: (() => void) | null;
  onErase: () => void;
  onLater: () => void;
  /** Keeps the plan waiting, like "Not now". */
  onHome: () => void;
}

/** A plan on this device that isn't in an account. Nothing happens to it until the person says what. */
export function WaitingPlanView({ item, signedIn, onAdd, onOpen, onErase, onLater, onHome }: WaitingPlanViewProps) {
  const [erasing, setErasing] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const { name } = item.plan.settings;
  const download = () => {
    downloadPlanJson(item.plan);
    setDownloaded(true);
  };

  if (erasing) {
    return (
      <EntryFrame onHome={onHome}>
        <div className="pmw-entry-form">
          <Page title={`Erase "${name}"?`} lead="It isn't in an account, so this can't be undone. A downloaded file can be opened again later.">
            <div className="pmw-form-stack">
              <Button block variant="primary" onClick={() => setErasing(false)}>Keep it</Button>
              <Button block onClick={download}>Download it first</Button>
              <Button block variant="danger" onClick={onErase}>Erase it for good</Button>
              {downloaded && <p className="pmw-small" role="status">Check that the file is there before you erase the plan.</p>}
            </div>
          </Page>
        </div>
      </EntryFrame>
    );
  }

  return (
    <EntryFrame onHome={onHome}>
      <div className="pmw-entry-form">
        <Page
          title={signedIn ? `Add "${name}" to your account?` : `"${name}" is saved on this device`}
          lead={signedIn
            ? `It's only on this device${item.endsWithVisit ? ", and it goes away when you close the app or this tab" : ""}. Your other plans stay as they are.`
            : "Plans without an account now go away when you close the app. This one is from before, so it stays until you choose what to do with it."}
        >
          <div className="pmw-form-stack">
            {onAdd && <Button block variant="primary" onClick={onAdd}>{signedIn ? "Add it to my account" : "Sign in and save it"}</Button>}
            <Button block onClick={download}>Download it</Button>
            {onOpen && <Button block onClick={onOpen}>Open it for now</Button>}
            <Button block onClick={() => setErasing(true)}>Erase it</Button>
            {downloaded && <p className="pmw-small" role="status">Check that the file is there. The plan is still here too.</p>}
          </div>
          <div className="pmw-entry-links">
            <button type="button" className="pmw-link" onClick={onLater}>Not now</button>
          </div>
        </Page>
      </div>
    </EntryFrame>
  );
}
