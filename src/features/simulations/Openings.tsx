import type { OpeningId } from "../../engine";
import { OPENING_WORDS } from "../markets";
import type { OpeningRow } from "./stress";

/** How the plan does for each way retirement can begin. Pressing one shows only its scenarios, and again shows all. */
export function Openings({ rows, selected, onSelect }: {
  rows: readonly OpeningRow[];
  selected: OpeningId | null;
  onSelect: (id: OpeningId | null) => void;
}) {
  return (
    <div className="pmw-levers">
      {rows.map(({ id, share, lasts }) => (
        <button
          key={id} type="button" className="pmw-lever pmw-opening" aria-pressed={selected === id}
          onClick={() => onSelect(selected === id ? null : id)}
        >
          <span className="pmw-lever-name">{OPENING_WORDS[id].name}<small>{share}% of scenarios</small></span>
          <span className="pmw-lever-bar" aria-hidden="true"><span className="gain" style={{ width: `${lasts}%` }} /></span>
          <span className="pmw-lever-value">{lasts} of 100</span>
        </button>
      ))}
    </div>
  );
}
