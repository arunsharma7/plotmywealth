import { Icon, Page } from "../../ui/components";
import { NAV_GROUPS, PAGES, PHONE_NAV, type PageId } from "../pages";

/** The rest of the menu on a phone. */
export function MoreView({ onGo, onWelcome, signedIn, onSignIn, onSignOut }: {
  onGo: (page: PageId) => void;
  /** Opens the welcome page, the start screen outside the app shell. */
  onWelcome?: () => void;
  signedIn: boolean;
  onSignIn: (() => void) | null;
  onSignOut: () => void;
}) {
  const groups = NAV_GROUPS
    .map((group) => ({ ...group, pages: group.pages.filter((id) => !PHONE_NAV.includes(id)) }))
    .filter((group) => group.pages.length > 0);
  return (
    <Page narrow title="More">
      {[...groups, { label: "You", pages: ["plans", "account", "help"] as PageId[] }].map((group) => (
        <nav key={group.label} className="pmw-more-group" aria-label={group.label}>
          <h2 className="pmw-small">{group.label}</h2>
          {group.pages.map((id) => (
            <button key={id} type="button" onClick={() => onGo(id)}>
              <Icon name={PAGES[id].icon ?? "plan"} size={20} /><span>{PAGES[id].title}</span><Icon name="right" />
            </button>
          ))}
          {group.label === "You" && onWelcome && (
            <button type="button" onClick={onWelcome}>
              <Icon name="home" size={20} /><span>Welcome page</span><Icon name="right" />
            </button>
          )}
        </nav>
      ))}
      <div className="pmw-more-group">
        {signedIn
          ? <button type="button" onClick={onSignOut}><Icon name="signOut" size={20} /><span>Sign out</span></button>
          : onSignIn && <button type="button" onClick={onSignIn}><Icon name="person" size={20} /><span>Sign in</span><Icon name="right" /></button>}
      </div>
    </Page>
  );
}
