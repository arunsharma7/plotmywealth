import type { ReactNode } from "react";
import { BOND_RETURN } from "../../engine";
import type { PlanData } from "../../types";
import { PAGES, PLAN_PAGES, type PageId } from "../pages";
import { partValue } from "./labels";

const titleOf = (id: PageId): string => (id === "plan" ? "Overview" : PAGES[id].title);

/** Every page of the plan: its parts on the left, or in one field where there is less room. */
export function PlanLayout({ page, plan, onGo, children }: { page: PageId; plan: PlanData; onGo: (page: PageId) => void; children: ReactNode }) {
  return (
    <div className="pmw-plan-layout">
      <nav className="pmw-plan-nav" aria-label="Parts of the plan">
        {PLAN_PAGES.map((id) => (
          <button key={id} type="button" aria-current={id === page ? "page" : undefined} onClick={() => onGo(id)}>
            <span>{titleOf(id)}</span>
            <small>{partValue(id, plan, BOND_RETURN)}</small>
          </button>
        ))}
      </nav>
      <div className="pmw-plan-content">
        {page !== "plan" && (
          <label className="pmw-field pmw-plan-pick">
            <span className="pmw-field-label">Part of the plan</span>
            <select className="pmw-input" value={page} onChange={(event) => onGo(event.target.value as PageId)}>
              {PLAN_PAGES.map((id) => <option key={id} value={id}>{titleOf(id)}, {partValue(id, plan, BOND_RETURN)}</option>)}
            </select>
          </label>
        )}
        {children}
      </div>
    </div>
  );
}
