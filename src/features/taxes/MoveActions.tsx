import type { MoneyMoves } from "../../types";
import { Button } from "../../ui/components";

export interface MoveHandlers {
  onUse: (moves: MoneyMoves) => void;
  onVersion: (moves: MoneyMoves) => void;
}

/** What to do with a tax move that was tried out. */
export function MoveActions({ moves, active, remove, onUse, onVersion }: MoveHandlers & {
  moves: MoneyMoves;
  /** The plan makes this very move already. */
  active: boolean;
  /** Takes the move out of the plan. Null while there is none. */
  remove: MoneyMoves | null;
}) {
  return (
    <div className="pmw-actions">
      <Button variant="primary" disabled={active} onClick={() => onUse(moves)}>{active ? "In your plan" : "Put it in my plan"}</Button>
      <Button disabled={active} onClick={() => onVersion(moves)}>Save as a version</Button>
      {remove && <Button onClick={() => onUse(remove)}>Take it out of my plan</Button>}
    </div>
  );
}
