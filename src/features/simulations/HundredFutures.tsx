import { useRef, type KeyboardEvent } from "react";
import type { Hundred } from "./stress";

export interface HundredFuturesProps {
  split: Hundred;
  maxAge: number;
  /** The square that is open, from 0. */
  picked?: number | null;
  /** Makes every square a button. */
  onPick?: (square: number) => void;
}

/** One square for each scenario out of 100, the best first. */
export function HundredFutures({ split, maxAge, picked = null, onPick }: HundredFuturesProps) {
  const { lasting, late, early, splitAge } = split;
  const grid = useRef<HTMLDivElement>(null);
  const kinds = [
    { id: "lasting", count: lasting, label: `Lasts to ${maxAge}`, many: `last to ${maxAge}` },
    { id: "late", count: late, label: `Runs out at ${splitAge} or later`, many: `run out at ${splitAge} or later` },
    { id: "early", count: early, label: `Runs out before ${splitAge}`, many: `run out before ${splitAge}` },
  ];
  const squares = kinds.flatMap((kind) => Array.from({ length: kind.count }, () => kind));
  const summary = `Of 100 scenarios, ${kinds.map((kind) => `${kind.count} ${kind.many}`).join(", ")}`;

  // One stop for the Tab key, and arrows from square to square.
  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    const buttons = [...(grid.current?.querySelectorAll("button") ?? [])];
    const at = buttons.indexOf(event.target as HTMLButtonElement);
    if (!step || at < 0) return;
    event.preventDefault();
    buttons[Math.min(buttons.length - 1, Math.max(0, at + step))].focus();
  };

  return (
    <figure className="pmw-hundred">
      {onPick
        ? (
          <div ref={grid} className="pmw-hundred-grid" role="group" aria-label={`${summary}. Press one to look inside`} onKeyDown={move}>
            {squares.map((kind, index) => (
              <button
                key={index} type="button" data-kind={kind.id} tabIndex={index === (picked ?? 0) ? 0 : -1}
                aria-label={`Scenario ${index + 1} of 100: ${kind.label.toLowerCase()}`} aria-pressed={index === picked}
                onClick={() => onPick(index)}
              />
            ))}
          </div>
        )
        : (
          <div className="pmw-hundred-grid" role="img" aria-label={summary}>
            {squares.map((kind, index) => <i key={index} data-kind={kind.id} />)}
          </div>
        )}
      <figcaption className="pmw-legend">
        {kinds.filter((kind) => kind.count > 0).map((kind) => <span key={kind.id}><i data-kind={kind.id} />{kind.label} ({kind.count})</span>)}
      </figcaption>
    </figure>
  );
}
