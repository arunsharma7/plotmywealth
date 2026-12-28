import type { Hundred } from "./stress";

/** One square for each future out of 100. */
export function HundredFutures({ split, maxAge }: { split: Hundred; maxAge: number }) {
  const { lasting, late, early, splitAge } = split;
  const kinds = [
    { id: "lasting", count: lasting, label: `Lasts to ${maxAge}` },
    { id: "late", count: late, label: `Runs out from ${splitAge}` },
    { id: "early", count: early, label: `Runs out before ${splitAge}` },
  ];
  return (
    <figure className="pmw-hundred">
      <div className="pmw-hundred-grid" role="img" aria-label={`Of 100 futures, ${kinds.map((kind) => `${kind.count} ${kind.label.toLowerCase()}`).join(", ")}`}>
        {kinds.flatMap((kind) => Array.from({ length: kind.count }, (_, index) => <i key={`${kind.id}-${index}`} data-kind={kind.id} />))}
      </div>
      <figcaption className="pmw-legend">
        {kinds.filter((kind) => kind.count > 0).map((kind) => <span key={kind.id}><i data-kind={kind.id} />{kind.label} ({kind.count})</span>)}
      </figcaption>
    </figure>
  );
}
