import { HAS_ACCOUNTS } from "../../edition";
import { isHomeScreenApp } from "../../storage";
import { AdviceNote, AdviceStar, Button, Mark, SourceLink } from "../../ui/components";
import type { EntryId } from "../pages";
import { EntryFrame } from "./EntryFrame";
import { ExampleChart } from "./ExampleChart";

export function WelcomeView({ hasPlan, signedIn = false, onOpen, onHome, onLeave }: {
  /** This browser holds a plan of the person's own, so there is no example to show. */
  hasPlan: boolean;
  /** Already signed in, so there is no Sign in to offer at the top right. */
  signedIn?: boolean;
  onOpen: (entry: EntryId) => void;
  /** Missing when this page is the home page, because no plan is open yet. */
  onHome?: () => void;
  /** To Home, with the example or with their plan. */
  onLeave: () => void;
}) {
  return (
    <EntryFrame action={HAS_ACCOUNTS && !signedIn ? { label: "Sign in", run: () => onOpen("sign-in") } : undefined} onHome={onHome}>
      <div className="pmw-welcome">
        <div className="pmw-welcome-words">
          <h1>Will your money last as long as <Mark>you{"\u00a0"}do?</Mark></h1>
          <p>Answer five short questions and see. Then change anything, and watch the answer move.<AdviceStar /></p>
          <div className="pmw-actions">
            <Button variant="primary" onClick={() => onOpen("start")}>Test my plan</Button>
            <Button onClick={onLeave}>{hasPlan ? "Open my plan" : "Explore with example data"}</Button>
          </div>
          <span className="pmw-small">
            {HAS_ACCOUNTS
              ? `You don't need an account to try it. Without one, your numbers ${isHomeScreenApp() ? "are erased 30 minutes after you leave" : "go away when you close this tab"}.`
              : `No account. Your numbers stay on your device, are never sent to us, and ${isHomeScreenApp() ? "are erased 30 minutes after you leave" : "go away when you close this tab"}.`}
          </span>
        </div>
        <ExampleChart />
      </div>
      <AdviceNote>{" "}<SourceLink /></AdviceNote>
    </EntryFrame>
  );
}
