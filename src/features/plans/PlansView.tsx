import { useState } from "react";
import type { PlanPlace, WaitingPlan } from "../../state/usePlanStore";
import type { AuthUser, StoredPlan } from "../../storage";
import { Button, Field, Icon, Lines, Page, Section } from "../../ui/components";
import { pickTextFile } from "../../ui/files";
import { PLACE_WORDS } from "../placeWords";

type Action = "rename" | "copy" | "delete" | null;

export interface PlansViewProps {
  currentUser: AuthUser | null;
  activePlanName: string;
  activePlanId: string | null;
  savedPlans: StoredPlan[];
  onSelectPlan: (id: string) => void;
  onRenamePlan: (name: string) => void;
  onSaveAsNew: (name: string) => void;
  onStart: () => void;
  /** Opens the welcome page, the start screen outside the app shell. */
  onWelcome?: () => void;
  place: PlanPlace;
  /** Plans on this device that wait for a decision. */
  waiting: WaitingPlan[];
  onDecide: () => void;
  /** Erases the open plan of someone without an account. */
  onErase: () => void;
  /** How many versions the open plan has. */
  versions: number;
  onCompare: () => void;
  onDeletePlan: () => void;
  onExportJson: () => void;
  onImportJson: (raw: string) => void;
  onSignIn: (() => void) | null;
}

const FORM: Record<"rename" | "copy", { label: string; button: string }> = {
  rename: { label: "New name", button: "Rename" },
  copy: { label: "Name of the copy", button: "Make the copy" },
};

export function PlansView({
  currentUser, activePlanName, activePlanId, savedPlans,
  onSelectPlan, onRenamePlan, onSaveAsNew, onStart, onWelcome, place, waiting, onDecide, onErase, versions, onCompare, onDeletePlan, onExportJson, onImportJson, onSignIn,
}: PlansViewProps) {
  const [action, setAction] = useState<Action>(null);
  const [name, setName] = useState("");

  const open = (next: Action, initial = "") => {
    setAction(next);
    setName(initial);
  };

  const confirm = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    if (action === "rename") onRenamePlan(trimmed);
    else if (action === "copy") onSaveAsNew(trimmed);
    setAction(null);
  };

  const day = (value: string) => new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

  return (
    <Page
      narrow
      title="Your plans"
      lead={currentUser
        ? "Each plan is saved on your own server. Open one to work on it."
        : onSignIn ? "You are working without an account, so there is one plan at a time." : "There is one plan at a time. Download it to keep it, and open the file here next time."}
    >
      {currentUser && savedPlans.length > 0 && (
        <div className="pmw-plan-list">
          {savedPlans.map((item) => {
            const active = item.id === activePlanId;
            return (
              <button key={item.id} type="button" className="pmw-plan" aria-current={active ? "true" : undefined} onClick={() => !active && onSelectPlan(item.id)}>
                <span className="pmw-line-text">
                  <span className="pmw-line-title">{active ? activePlanName : item.name}</span>
                  <span className="pmw-line-meta">
                    To age {item.plan.settings.maxAge}, retire at {item.plan.settings.retirementAge ?? 65}. Changed {day(item.updatedAt)}
                  </span>
                </span>
                {active ? <span className="pmw-plan-open"><Icon name="check" size={16} />Open now</span> : <Icon name="right" />}
              </button>
            );
          })}
        </div>
      )}

      {waiting.length > 0 && (
        <div className="pmw-callout">
          <div>
            <h2 className="pmw-h2">"{waiting[0].plan.settings.name}" is only on this device</h2>
            <p className="pmw-small">
              {waiting[0].endsWithVisit ? "It isn't in your account, and it goes when you leave." : "It isn't in an account. It stays here until you choose what to do with it."}
              {waiting.length > 1 ? ` There ${waiting.length === 2 ? "is one more" : `are ${waiting.length - 1} more`}.` : ""}
            </p>
          </div>
          <Button variant="primary" onClick={onDecide}>Choose</Button>
        </div>
      )}

      {!currentUser && (
        <div className="pmw-callout">
          <div>
            <h2 className="pmw-h2">{activePlanName}</h2>
            <p className="pmw-small">{PLACE_WORDS[place].text} {onSignIn ? "Sign in to keep it, have several plans and open them on your phone too." : "The file is only on your device."}</p>
          </div>
          {onSignIn ? <Button variant="primary" onClick={onSignIn}>Sign in</Button> : <Button variant="primary" onClick={onExportJson}>Download it</Button>}
        </div>
      )}

      <Section title={`Change "${activePlanName}"`}>
        {action === "delete" ? (
          <div className="pmw-confirm" role="alertdialog" aria-label="Delete this plan">
            <p>Delete "{activePlanName}" for good? This can't be undone. Download it first if you may want it back.</p>
            <div className="pmw-actions">
              <Button variant="danger" onClick={() => { setAction(null); onDeletePlan(); }}>Delete the plan</Button>
              <Button onClick={() => setAction(null)}>Keep it</Button>
            </div>
          </div>
        ) : action !== null ? (
          <form className="pmw-confirm" onSubmit={confirm}>
            <Field label={FORM[action].label} htmlFor="plan-name">
              <input id="plan-name" className="pmw-input" autoFocus required value={name} onChange={(event) => setName(event.target.value)} />
            </Field>
            <div className="pmw-actions">
              <Button type="submit" variant="primary">{FORM[action].button}</Button>
              <Button onClick={() => setAction(null)}>Cancel</Button>
            </div>
          </form>
        ) : (
          <Lines items={[
            { id: "versions", title: versions === 0 ? "Compare with a version" : `Compare its ${versions === 1 ? "version" : `${versions} versions`}`, meta: "The same plan with a few things changed", onClick: onCompare },
            { id: "rename", title: "Rename", onClick: () => open("rename", activePlanName) },
            { id: "copy", title: "Make a copy", meta: "A separate plan that goes its own way", onClick: () => open("copy", `${activePlanName}, copy`) },
            { id: "export", title: "Download as a file", meta: "A full backup you can open again here", onClick: onExportJson },
            ...(currentUser && activePlanId ? [{ id: "delete", title: "Delete", onClick: () => open("delete") }] : []),
            ...(currentUser ? [] : [{ id: "erase", title: "Erase now", meta: "Removes it from this device", onClick: onErase }]),
          ]} />
        )}
      </Section>

      {action === null && (
        <Section title="Add a plan">
          <Lines items={[
            { id: "new", title: "Start a new plan", meta: currentUser ? "Five short questions" : "Five short questions. It takes the place of the open plan", onClick: onStart },
            { id: "import", title: "Open a plan file", meta: "Replaces the figures of the plan that is open now. Undo takes it back", onClick: () => pickTextFile("application/json,.json", onImportJson) },
            ...(onWelcome ? [{ id: "welcome", title: "Welcome page", meta: "The start page, with the example and five questions", onClick: onWelcome }] : []),
          ]} />
        </Section>
      )}
    </Page>
  );
}
