import { useEffect, useRef, useState, type ReactNode } from "react";
import type { SyncStatus } from "../../state/planHistory";
import type { PlanPlace } from "../../state/usePlanStore";
import type { AuthUser } from "../../storage";
import { BrandMark, Button, Icon, InspectorDrawer, type IconName } from "../../ui/components";
import { PLACE_WORDS } from "../placeWords";
import { crumbsOf, NAV_GROUPS, PAGES, PHONE_NAV, phoneSectionOf, sectionOf, type PageId } from "../pages";

const SAVED: Record<SyncStatus, { label: string; icon: IconName }> = {
  saved: { label: "Saved", icon: "check" },
  unsaved: { label: "Not saved yet", icon: "warn" },
  syncing: { label: "Saving", icon: "sync" },
  offline: { label: "On this device only", icon: "check" },
};

const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

export interface WorkbenchShellProps {
  page: PageId;
  onGo: (page: PageId) => void;
  /** Opens the welcome page, the start screen outside the app shell. */
  onWelcome?: () => void;
  planName: string;
  syncStatus: SyncStatus;
  place: PlanPlace;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onSave: () => void;
  onOpenSearch: () => void;
  currentUser: AuthUser | null;
  /** Null in a build without accounts. */
  onSignIn: (() => void) | null;
  onSignOut: () => void;
  inspectorOpen: boolean;
  inspectorTitle: string;
  inspectorSubtitle?: string;
  onCloseInspector: () => void;
  inspectorContent: ReactNode;
  inspectorFooter?: ReactNode;
  children: ReactNode;
}

function AccountMenu({ user, onGo, onSignOut }: { user: AuthUser; onGo: (page: PageId) => void; onSignOut: () => void }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const choose = (run: () => void) => () => {
    setOpen(false);
    run();
  };

  return (
    <div className="pmw-menu-root" ref={rootRef}>
      <button
        type="button"
        className="pmw-avatar"
        aria-label={`Account: ${user.email}`}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((value) => !value)}
      >
        {(user.email[0] ?? "?").toUpperCase()}
      </button>
      {open && (
        <div className="pmw-menu" role="menu">
          <div className="pmw-menu-head">
            <span className="pmw-small">Signed in as</span>
            <strong>{user.email}</strong>
          </div>
          <button type="button" role="menuitem" onClick={choose(() => onGo("account"))}><Icon name="person" />Account and settings</button>
          <button type="button" role="menuitem" onClick={choose(() => onGo("plans"))}><Icon name="plan" />Your plans</button>
          <button type="button" role="menuitem" onClick={choose(onSignOut)}><Icon name="signOut" />Sign out</button>
        </div>
      )}
    </div>
  );
}

/** A plain tap goes through the app, which also closes the panel. Anything else is left to the browser. */
function followLink(event: React.MouseEvent, go: () => void): void {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  go();
}

export function WorkbenchShell({
  page, onGo, onWelcome, planName, syncStatus, place, canUndo, canRedo, onUndo, onRedo, onSave, onOpenSearch,
  currentUser, onSignIn, onSignOut,
  inspectorOpen, inspectorTitle, inspectorSubtitle, onCloseInspector, inspectorContent, inspectorFooter, children,
}: WorkbenchShellProps) {
  const mainRef = useRef<HTMLElement>(null);
  const saved = currentUser ? SAVED[syncStatus] : { label: PLACE_WORDS[place].label, icon: "warn" as const };
  const crumbs = crumbsOf(page);
  const parent = PAGES[page].parent ?? (page !== "more" && phoneSectionOf(page) === "more" ? "more" : null);

  useEffect(() => {
    mainRef.current?.scrollTo?.({ top: 0 });
    document.title = page === "home" ? "Plot My Wealth" : `${PAGES[page].title} · Plot My Wealth`;
  }, [page]);

  const identity = currentUser
    ? <AccountMenu user={currentUser} onGo={onGo} onSignOut={onSignOut} />
    : onSignIn && <Button size="sm" variant="secondary" onClick={onSignIn}>Sign in</Button>;

  const toWelcome = page === "home" && onWelcome;
  const brand = {
    title: toWelcome ? "Open the welcome page" : "Go to Home",
    "aria-label": `Plot My Wealth. ${toWelcome ? "Open the welcome page" : "Go to Home"}`,
    onClick: () => (toWelcome ? toWelcome() : onGo("home")),
  };

  return (
    <div className="pmw-shell">
      <a className="pmw-skip" href="#main" onClick={(event) => { event.preventDefault(); mainRef.current?.focus(); }}>Skip to the page</a>

      <aside className="pmw-side" aria-label="Menu">
        <button
          type="button"
          className="pmw-side-brand"
          {...brand}
        >
          <BrandMark size={27} />Plot My Wealth
        </button>
        <button type="button" className="pmw-side-plan" onClick={() => onGo("plans")}>
          <span><small>Plan</small><strong>{planName}</strong></span>
          <Icon name="down" />
        </button>
        {NAV_GROUPS.map((group) => (
          <nav key={group.label} aria-label={group.label || "Main"} className="pmw-side-group">
            {group.label && <span className="pmw-side-label">{group.label}</span>}
            {group.pages.map((id) => (
              <button
                key={id}
                type="button"
                className="pmw-side-item"
                aria-current={sectionOf(page) === id ? "page" : undefined}
                onClick={() => onGo(id)}
              >
                <Icon name={PAGES[id].icon ?? "plan"} />{PAGES[id].title}
              </button>
            ))}
          </nav>
        ))}
        <div className="pmw-side-gap" />
        {onWelcome && (
          <button type="button" className="pmw-side-item" onClick={onWelcome}>
            <Icon name="home" />Welcome page
          </button>
        )}
        <button type="button" className="pmw-side-item" aria-current={page === "help" ? "page" : undefined} onClick={() => onGo("help")}>
          <Icon name="help" />Help and guides
        </button>
        <button type="button" className="pmw-side-item" aria-current={page === "account" ? "page" : undefined} onClick={() => onGo("account")}>
          <Icon name="person" />{PAGES.account.title}
        </button>
      </aside>

      <div className="pmw-column">
        <header className="pmw-top">
          <nav className="pmw-crumbs" aria-label="Breadcrumb">
            <button type="button" onClick={() => onGo("plans")}>{planName}</button>
            {crumbs.map((item, index) => (
              <span key={item.id} className="pmw-crumb">
                <Icon name="right" size={14} />
                {index === crumbs.length - 1
                  ? <span aria-current="page">{item.title}</span>
                  : <button type="button" onClick={() => onGo(item.id)}>{item.title}</button>}
              </span>
            ))}
          </nav>

          <div className="pmw-top-tools">
            <button
              type="button"
              className="pmw-saved"
              data-state={syncStatus}
              onClick={currentUser ? onSave : onSignIn ?? (() => onGo("plans"))}
              title={currentUser ? "Save now" : `${PLACE_WORDS[place].text} ${onSignIn ? "Sign in" : "Download it"} to keep it`}
            >
              <Icon name={saved.icon} size={15} /><span role="status">{saved.label}</span>
            </button>
            <button type="button" className="pmw-icon-btn" onClick={onUndo} disabled={!canUndo} aria-label="Undo last change" title="Undo">
              <Icon name="undo" />
            </button>
            <button type="button" className="pmw-icon-btn" onClick={onRedo} disabled={!canRedo} aria-label="Redo" title="Redo">
              <Icon name="redo" />
            </button>
            <button type="button" className="pmw-search-btn" onClick={onOpenSearch}>
              <Icon name="search" size={16} />Search<kbd>{IS_MAC ? "⌘K" : "Ctrl K"}</kbd>
            </button>
            {identity}
          </div>
        </header>

        <header className="pmw-phone-top">
          {parent
            ? <button type="button" className="pmw-phone-back" onClick={() => onGo(parent)}><Icon name="back" size={22} />{PAGES[parent].title}</button>
            : (
              <span className="pmw-phone-name">
                <button type="button" className="pmw-phone-brand" {...brand}><BrandMark size={26} /></button>
                <button type="button" className="pmw-phone-plan" onClick={() => onGo("plans")} aria-label={`Plan: ${planName}. Change plan`}>
                  <span>{planName}</span><Icon name="down" />
                </button>
              </span>
            )}
          <span className="pmw-phone-tools">
            {(syncStatus === "unsaved" || syncStatus === "syncing") && (
              <button type="button" className="pmw-icon-btn" onClick={onSave} aria-label={`${saved.label}. Save now`}><Icon name={saved.icon} /></button>
            )}
            {canUndo && <button type="button" className="pmw-icon-btn" onClick={onUndo} aria-label="Undo last change"><Icon name="undo" /></button>}
            {identity}
          </span>
        </header>

        <main ref={mainRef} id="main" className="pmw-main" tabIndex={-1}>{children}</main>

        <nav className="pmw-phone-nav" aria-label="Main" style={{ "--at": PHONE_NAV.indexOf(phoneSectionOf(page)) } as React.CSSProperties}>
          <span className="pmw-phone-glide" aria-hidden="true" />
          {PHONE_NAV.map((id) => {
            const icon = PAGES[id].icon ?? "plan";
            return (
              <a key={id} href={`#/${id}`} aria-current={phoneSectionOf(page) === id ? "page" : undefined} onClick={(event) => followLink(event, () => onGo(id))}>
                <span className="pmw-phone-icon"><Icon name={icon} size={24} /><Icon name={icon} size={24} filled /></span>
                {PAGES[id].title}
              </a>
            );
          })}
        </nav>
      </div>

      <InspectorDrawer open={inspectorOpen} title={inspectorTitle} subtitle={inspectorSubtitle} footer={inspectorFooter} onClose={onCloseInspector}>
        {inspectorContent}
      </InspectorDrawer>
    </div>
  );
}
