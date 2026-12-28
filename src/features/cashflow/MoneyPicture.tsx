import type { YearlySnapshot } from "../../types";
import { formatFullCurrency, roundCurrency } from "../../ui/charts";
import { moneyOf, type MoneyPart } from "./money";

const HEIGHT = 300;
const GAP = 8;
const BAR = 14;

interface Slice extends MoneyPart { y: number; tall: number; mid: number }

/** Places parts from the top. `mid` is where each one meets the bar in the middle, which has no gaps. */
function place(parts: readonly MoneyPart[], perDollar: number): Slice[] {
  let y = 0;
  let mid = 0;
  return parts.map((part) => {
    const tall = part.value * perDollar;
    const slice = { ...part, y, tall, mid };
    y += Math.max(tall, 18) + GAP;
    mid += tall;
    return slice;
  });
}

function ribbon(x1: number, y1: number, x2: number, y2: number, tall: number): string {
  const bend = (x1 + x2) / 2;
  return `M${x1} ${y1}C${bend} ${y1} ${bend} ${y2} ${x2} ${y2}V${y2 + tall}C${bend} ${y2 + tall} ${bend} ${y1 + tall} ${x1} ${y1 + tall}Z`;
}

function List({ title, parts, total }: { title: string; parts: readonly MoneyPart[]; total: number }) {
  return (
    <div className="pmw-money-list">
      <h3 className="pmw-small">{title}</h3>
      {parts.map((part) => (
        <div key={part.id} className="pmw-money-row">
          <span><i style={{ background: part.color }} />{part.label}</span>
          <b>{roundCurrency(part.value)}</b>
          <span className="pmw-money-bar" aria-hidden="true"><i style={{ background: part.color, width: `${(part.value / total) * 100}%` }} /></span>
        </div>
      ))}
    </div>
  );
}

/** Where one year's money comes from and where it goes. A picture on a computer, two lists on a phone. */
export function MoneyPicture({ year }: { year: YearlySnapshot }) {
  const { from, to } = moneyOf(year);
  const total = from.reduce((sum, part) => sum + part.value, 0);
  if (total < 1) return <p className="pmw-small">No money moves in this year.</p>;

  const room = HEIGHT - Math.max(from.length, to.length) * (GAP + 6);
  const left = place(from, room / total);
  const right = place(to, room / total);
  const tall = (side: Slice[]) => (side.at(-1)?.y ?? 0) + Math.max(side.at(-1)?.tall ?? 0, 18);
  const height = Math.max(tall(left), tall(right), room) + 4;
  const top = (height - room) / 2;
  const width = 980;
  const edge = 250;
  const middle = width / 2 - BAR / 2;
  const text = (slice: Slice, x: number, anchor: "start" | "end") => (
    <text key={slice.id} x={x} y={slice.y + Math.max(slice.tall, 18) / 2 + 5} textAnchor={anchor} className="pmw-money-text">
      {slice.label} <tspan className="pmw-money-value">{roundCurrency(slice.value)}</tspan>
    </text>
  );

  return (
    <div className="pmw-money">
      <svg viewBox={`0 0 ${width} ${height}`} className="pmw-money-svg" role="img" aria-label={`${year.year}: ${formatFullCurrency(total)} in all. From ${from.map((part) => `${part.label} ${roundCurrency(part.value)}`).join(", ")}. To ${to.map((part) => `${part.label} ${roundCurrency(part.value)}`).join(", ")}.`}>
        {left.map((slice) => <path key={slice.id} d={ribbon(edge + BAR, slice.y, middle, top + slice.mid, slice.tall)} fill={slice.color} opacity={0.26} />)}
        {right.map((slice) => <path key={slice.id} d={ribbon(middle + BAR, top + slice.mid, width - edge - BAR, slice.y, slice.tall)} fill={slice.color} opacity={0.26} />)}
        {left.map((slice) => <rect key={slice.id} x={edge} y={slice.y} width={BAR} height={Math.max(1.5, slice.tall)} fill={slice.color} rx={2} />)}
        {right.map((slice) => <rect key={slice.id} x={width - edge - BAR} y={slice.y} width={BAR} height={Math.max(1.5, slice.tall)} fill={slice.color} rx={2} />)}
        <rect x={middle} y={top} width={BAR} height={room} fill="var(--ink)" rx={2} />
        {left.map((slice) => text(slice, edge - 12, "end"))}
        {right.map((slice) => text(slice, width - edge + 12, "start"))}
      </svg>
      <div className="pmw-money-lists">
        <List title="Comes from" parts={from} total={total} />
        <List title="Goes to" parts={to} total={total} />
      </div>
    </div>
  );
}
