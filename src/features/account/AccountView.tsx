import type { PlanPlace } from "../../state/usePlanStore";
import type { AuthUser } from "../../storage";
import { Button, Page, Section, Segmented, Switch } from "../../ui/components";
import { useTheme } from "../../ui/theme";
import { PAGES } from "../pages";
import { PLACE_WORDS } from "../placeWords";

export interface AccountViewProps {
  currentUser: AuthUser | null;
  autoSave: boolean;
  onAutoSaveChange: (enabled: boolean) => void;
  /** Null in a build without accounts. */
  onSignIn: (() => void) | null;
  onSignOut: () => void;
  onOpenPlans: () => void;
  place: PlanPlace;
  /** Null when there is no plan to erase, or it is in an account. */
  onErase: (() => void) | null;
}

export function AccountView({ currentUser, autoSave, onAutoSaveChange, onSignIn, onSignOut, onOpenPlans, place, onErase }: AccountViewProps) {
  const { theme, appearance, setTheme, setAppearance } = useTheme();
  return (
    <Page narrow title={PAGES.account.title}>
      <Section title={onSignIn ? "You" : "Your plan"}>
        <div className="pmw-setting-row">
          <div>
            <div className="pmw-switch-label">{currentUser ? currentUser.email : onSignIn ? "Not signed in" : "No accounts here"}</div>
            <div className="pmw-switch-desc">
              {currentUser
                ? PLACE_WORDS.account.text
                : !onSignIn ? `${onErase ? `${PLACE_WORDS[place].text} ` : ""}What you enter is never sent to us.`
                : `${onErase ? `Your plan isn't in an account. ${PLACE_WORDS[place].text} ` : ""}Sign in to keep plans on your server and open them on other devices.`}
            </div>
          </div>
          {currentUser
            ? <Button onClick={onSignOut}>Sign out</Button>
            : onSignIn && <Button variant="primary" onClick={onSignIn}>Sign in</Button>}
        </div>
        {onErase && (
          <div className="pmw-setting-row">
            <div>
              <div className="pmw-switch-label">Erase now</div>
              <div className="pmw-switch-desc">Removes your plan from this device. Use it on a computer you share.</div>
            </div>
            <Button onClick={onErase}>Erase now</Button>
          </div>
        )}
        {currentUser && (
          <Switch
            label="Save as I work"
            description="Saves each change about a second after you make it. Turn it off to save with the button at the top."
            checked={autoSave}
            onChange={onAutoSaveChange}
          />
        )}
        <div className="pmw-setting-row">
          <div>
            <div className="pmw-switch-label">Plans and backups</div>
            <div className="pmw-switch-desc">Rename, copy or delete plans, and download them as files.</div>
          </div>
          <Button onClick={onOpenPlans}>Your plans</Button>
        </div>
      </Section>

      <Section title="Look">
        <div className="pmw-setting-row">
          <div>
            <div className="pmw-switch-label">Theme</div>
            <div className="pmw-switch-desc">Warm paper, or plain white</div>
          </div>
          <Segmented ariaLabel="Theme" value={theme} onChange={setTheme} options={[
            { value: "notebook", label: "Notebook" },
            { value: "chalk", label: "Chalk" },
          ]} />
        </div>
        <div className="pmw-setting-row">
          <div>
            <div className="pmw-switch-label">Light or dark</div>
            <div className="pmw-switch-desc">Same as device follows your phone or computer</div>
          </div>
          <Segmented ariaLabel="Light or dark" value={appearance} onChange={setAppearance} options={[
            { value: "system", label: "Same as device" },
            { value: "light", label: "Light" },
            { value: "dark", label: "Dark" },
          ]} />
        </div>
      </Section>
    </Page>
  );
}
