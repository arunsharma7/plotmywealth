import { useState } from "react";
import type { PlanData } from "../../types";
import { Button } from "../../ui/components";
import type { EditableItemType, ItemPreset } from "../types";
import { AccountEditor, AssetEditor, DebtEditor, IncomeEditor, RuleEditor, SpendingEditor } from "./editors";
import { LIST, newItem, withNewItem, type ItemOf } from "./newItems";

export interface ItemInspectorProps {
  itemType: EditableItemType;
  /** Null to add a new one. */
  itemId: string | null;
  preset?: ItemPreset;
  plan: PlanData;
  onUpdatePlan: (updater: (current: PlanData) => PlanData) => void;
  onClose: () => void;
}

type AnyItem = ItemOf[EditableItemType];

/** An existing thing changes the plan as you type. A new one waits for the button. */
export function ItemInspector({ itemType, itemId, preset, plan, onUpdatePlan, onClose }: ItemInspectorProps) {
  const [draft, setDraft] = useState<AnyItem>(() => newItem(itemType, plan, preset));
  const [asking, setAsking] = useState(false);
  const list = LIST[itemType];
  const item = itemId === null ? draft : (plan[list] as AnyItem[]).find((entry) => entry.id === itemId);

  if (!item) return <p className="pmw-small">This isn't in the plan any more.</p>;

  const change = (edit: (items: AnyItem[]) => AnyItem[]) =>
    onUpdatePlan((current) => ({ ...current, [list]: edit(current[list] as AnyItem[]) }));
  const patch = (changes: Partial<AnyItem>) => {
    if (itemId === null) setDraft((current) => ({ ...current, ...changes }) as AnyItem);
    else change((items) => items.map((entry) => (entry.id === itemId ? { ...entry, ...changes } as AnyItem : entry)));
  };
  const props = { plan, patch };
  const editor = {
    account: () => <AccountEditor {...props} item={item as ItemOf["account"]} />,
    income: () => <IncomeEditor {...props} item={item as ItemOf["income"]} />,
    expense: () => <SpendingEditor {...props} item={item as ItemOf["expense"]} />,
    asset: () => <AssetEditor {...props} item={item as ItemOf["asset"]} />,
    liability: () => <DebtEditor {...props} item={item as ItemOf["liability"]} />,
    flow: () => <RuleEditor {...props} item={item as ItemOf["flow"]} />,
  }[itemType];

  return (
    <form
      className="pmw-form-stack"
      onSubmit={(event) => {
        event.preventDefault();
        if (itemId === null) onUpdatePlan((current) => withNewItem(current, itemType, item));
        onClose();
      }}
    >
      {editor()}
      {asking ? (
        <div className="pmw-confirm" role="alertdialog" aria-label="Remove this">
          <p>Remove this from the plan? Undo brings it back.</p>
          <div className="pmw-actions">
            <Button variant="danger" onClick={() => { change((items) => items.filter((entry) => entry.id !== itemId)); onClose(); }}>Remove it</Button>
            <Button onClick={() => setAsking(false)}>Keep it</Button>
          </div>
        </div>
      ) : (
        <div className="pmw-actions">
          <Button type="submit" variant="primary">{itemId === null ? "Add it to the plan" : "Done"}</Button>
          {itemId !== null && <Button variant="danger" onClick={() => setAsking(true)}>Remove</Button>}
        </div>
      )}
    </form>
  );
}
