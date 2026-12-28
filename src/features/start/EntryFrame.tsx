import { useEffect, useRef, type ReactNode } from "react";
import { START_TITLE } from "../../edition";
import { BrandMark } from "../../ui/components";

/** The pages before the app itself: no menu, only the name and one way out. */
export function EntryFrame({ action, children }: { action?: { label: string; run: () => void }; children: ReactNode }) {
  const mainRef = useRef<HTMLElement>(null);
  useEffect(() => { document.title = START_TITLE; }, []);
  return (
    <main ref={mainRef} className="pmw-entry" id="main" tabIndex={-1}>
      <header className="pmw-entry-top">
        <span className="pmw-entry-brand"><BrandMark size={30} />Plot My Wealth</span>
        {action && <button type="button" className="pmw-link" onClick={action.run}>{action.label}</button>}
      </header>
      {children}
    </main>
  );
}
