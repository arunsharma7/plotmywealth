export interface LifeEvent {
  age: number;
  label: string;
  /** Used where the full label doesn't fit. */
  short?: string;
}

export interface PlacedEvent extends LifeEvent {
  x: number;
  text: string;
  row: 0 | 1;
  anchor: "start" | "end";
}

const CHAR_WIDTH = 6.7;

/** Sets event names on two rows so that they never overlap. One that fits nowhere keeps only its dot. */
export function placeEvents(
  events: readonly LifeEvent[],
  xAt: (age: number) => number,
  left: number,
  right: number,
  compact: boolean,
): PlacedEvent[] {
  const taken: [number, number][][] = [[], []];
  return [...events]
    .sort((a, b) => a.age - b.age)
    .map((event) => {
      const x = xAt(event.age);
      const text = compact ? event.short ?? event.label : event.label;
      const width = text.length * CHAR_WIDTH;
      const anchor = x + width - 4 > right ? "end" as const : "start" as const;
      const from = anchor === "end" ? x + 4 - width : x - 4;
      const span: [number, number] = [from, from + width];
      const row = ([0, 1] as const).find((index) =>
        from >= left - 30 && taken[index].every(([a, b]) => span[0] > b + 8 || span[1] < a - 8));
      if (row === undefined) return { ...event, x, text: "", row: 0 as const, anchor };
      taken[row].push(span);
      return { ...event, x, text, row, anchor };
    });
}

/** Round ages that fit on the axis, always with the first and last one. */
export function ageTicks(first: number, last: number, width: number): number[] {
  const step = [5, 10, 20].find((size) => ((last - first) / size) * 34 <= width) ?? 20;
  // The first and last age are always shown, so a round age too close to them gives way.
  const minGap = Math.max(step * 0.45, (30 * (last - first)) / width);
  const ticks: number[] = [];
  for (let age = Math.ceil(first / step) * step; age <= last; age += step) {
    if (age - first >= minGap && last - age >= minGap) ticks.push(age);
  }
  return first === last ? [first] : [first, ...ticks, last];
}
