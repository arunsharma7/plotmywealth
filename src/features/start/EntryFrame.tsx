import { useEffect, useRef, type ReactNode } from "react";
import { START_TITLE } from "../../edition";
import { BrandMark } from "../../ui/components";

/** The pages before the app itself: no menu, only the name and one way out. */
export function EntryFrame({ action, onHome, children }: {
  action?: { label: string; run: () => void };
  /** Where the name goes. Without it, the name goes back to the top of this page. */
  onHome?: () => void;
  children: ReactNode;
}) {
  const mainRef = useRef<HTMLElement>(null);
  useEffect(() => { document.title = START_TITLE; }, []);
  const goHome = () => {
    mainRef.current?.scrollTo({ top: 0 });
    onHome?.();
  };
  return (
    <main ref={mainRef} className="pmw-entry" id="main" tabIndex={-1}>
      <header className="pmw-entry-top">
        <button type="button" className="pmw-entry-brand" aria-label={`Plot My Wealth. ${onHome ? "Go to the home page" : "Back to the top"}`} onClick={goHome}>
          <BrandMark size={30} />Plot My Wealth
        </button>
        {action && <button type="button" className="pmw-link" onClick={action.run}>{action.label}</button>}
      </header>
      {children}
    </main>
  );
}
