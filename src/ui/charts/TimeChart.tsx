import { useState } from "react";
import { ageTicks, placeEvents, type LifeEvent } from "./axis";
import { computeNiceTicks, formatCompactCurrency } from "./format";
import { useWidth } from "./useWidth";

export interface ChartSeries {
  id: string;
  label: string;
  color: string;
  values: readonly number[];
  /** Stroke pattern, so that lines differ by more than colour. */
  dash?: string;
  /** Left out of the legend and the readout, for a line that a band already names. */
  quiet?: boolean;
}

export interface ChartBand {
  id: string;
  label: string;
  color: string;
  upper: readonly number[];
  lower: readonly number[];
}

export interface TimeChartProps {
  /** What the chart shows, for people who can't see it. */
  label: string;
  points: readonly { age: number; year: number }[];
  /** Drawn on top of each other as bars. */
  stack?: readonly ChartSeries[];
  /** Drawn on top of each other as filled areas. */
  areas?: readonly ChartSeries[];
  bands?: readonly ChartBand[];
  lines?: readonly ChartSeries[];
  events?: readonly LifeEvent[];
  selectedIndex?: number | null;
  onSelect?: (index: number) => void;
  height?: number;
  /** Never taller than this, also in a wide window. */
  maxHeight?: number;
  /** Values above this run off the top. Say so in a note next to the chart. */
  maxValue?: number;
  format?: (value: number) => string;
}

const PAD = { left: 52, right: 10, top: 14 };

function linePath(points: readonly (readonly [number, number])[]): string {
  return points.map(([x, y], index) => `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");
}

/** Every chart over a lifetime: one age axis, one line of life events under it, one way to read a year. */
export function TimeChart({
  label, points, stack = [], areas = [], bands = [], lines = [], events = [],
  selectedIndex = null, onSelect, height: minHeight = 340, maxHeight = 620, maxValue, format = formatCompactCurrency,
}: TimeChartProps) {
  const [stageRef, width] = useWidth();
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const count = points.length;
  if (count === 0) return <p className="pmw-small">There are no years to show. Check that the plan ends after your age today.</p>;

  const compact = width < 560;
  // A wide window gets a taller chart, so that the lines keep their shape.
  const height = Math.min(maxHeight, Math.max(minHeight, Math.min(620, Math.round(width * 0.33))));
  const firstAge = points[0].age;
  const lastAge = points[count - 1].age;
  const innerWidth = Math.max(40, width - PAD.left - PAD.right);
  const slot = innerWidth / count;
  const hasBars = stack.length > 0;
  const xAt = (index: number): number =>
    hasBars || count === 1 ? PAD.left + (index + 0.5) * slot : PAD.left + (index / (count - 1)) * innerWidth;
  const xAtAge = (age: number): number => xAt(age - firstAge);

  const shownEvents = placeEvents(
    events.filter((event) => event.age >= firstAge && event.age <= lastAge),
    xAtAge, PAD.left, width - PAD.right, compact,
  );
  const eventRows = shownEvents.length === 0 ? 0 : shownEvents.some((event) => event.row === 1) ? 2 : 1;
  const bottom = 26 + (eventRows > 0 ? 14 + eventRows * 17 : 0);
  const base = height - bottom;

  const top = (group: readonly ChartSeries[], index: number) => group.reduce((sum, item) => sum + Math.max(0, item.values[index]), 0);
  let high = 0;
  let low = 0;
  for (let i = 0; i < count; i++) {
    high = Math.max(high, top(stack, i), top(areas, i), ...lines.map((item) => item.values[i]), ...bands.map((band) => band.upper[i]));
    low = Math.min(low, ...lines.map((item) => item.values[i]), ...bands.map((band) => band.lower[i]));
  }
  const ticks = computeNiceTicks(low, Math.max(1, Math.min(high, maxValue ?? Infinity)), 4);
  const yMin = ticks[0];
  const yMax = ticks[ticks.length - 1];
  const yAt = (value: number): number =>
    PAD.top + (1 - (Math.min(yMax, value) - yMin) / (yMax - yMin)) * (base - PAD.top);

  const barWidth = Math.max(1, slot - (slot > 8 ? 3 : slot > 4 ? 1.5 : 0.6));
  const activeIndex = hoverIndex ?? selectedIndex;
  // Until someone picks a year, the readout shows the first event, which is mostly retirement.
  const startIndex = Math.max(0, (shownEvents[0]?.age ?? firstAge) - firstAge);
  const readIndex = Math.min(count - 1, activeIndex ?? startIndex);
  const named = [...lines, ...stack, ...areas].filter((item) => !item.quiet);

  const readRows = [
    ...named.map((item) => ({ id: item.id, label: item.label, color: item.color, text: format(item.values[readIndex]) })),
    ...bands.map((band) => ({
      id: band.id, label: band.label, color: band.color,
      text: `${format(band.lower[readIndex])} to ${format(band.upper[readIndex])}`,
    })),
  ];
  const visibleRows = readRows.filter((row) => row.text !== "$0" || readRows.length <= 3);

  const indexAt = (event: React.PointerEvent<SVGRectElement> | React.MouseEvent<SVGRectElement>): number => {
    const box = event.currentTarget.getBoundingClientRect();
    const share = box.width > 0 ? (event.clientX - box.left) / box.width : 0;
    const raw = hasBars ? Math.floor(share * count) : Math.round(share * (count - 1));
    return Math.max(0, Math.min(count - 1, raw));
  };

  const moveBy = (event: React.KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10 }[event.key];
    if (event.key === "Enter" && onSelect) onSelect(readIndex);
    else if (event.key === "Home") setHoverIndex(0);
    else if (event.key === "End") setHoverIndex(count - 1);
    else if (step !== undefined) setHoverIndex(Math.max(0, Math.min(count - 1, readIndex + step)));
    else return;
    event.preventDefault();
  };

  let layer = points.map(() => 0);
  const areaShapes = areas.map((item) => {
    const lower = layer;
    const upper = lower.map((value, index) => value + Math.max(0, item.values[index]));
    layer = upper;
    const up = upper.map((value, index) => [xAt(index), yAt(value)] as const);
    const down = lower.map((value, index) => [xAt(index), yAt(value)] as const).reverse();
    return <path key={item.id} d={`${linePath(up)}${linePath(down).replace("M", "L")}Z`} fill={item.color} opacity={0.32} />;
  });

  const tipLeft = xAt(readIndex) > width * 0.6;
  const reading = `Age ${points[readIndex].age}, ${points[readIndex].year}`;

  return (
    <figure className="pmw-chart">
      <div className="pmw-readout">
        <span className="pmw-readout-head">
          <strong aria-hidden="true">{reading}</strong>
          {onSelect && <button type="button" className="pmw-link" onClick={() => onSelect(readIndex)}>Open this year</button>}
        </span>
        <span className="pmw-readout-rows" aria-hidden="true">
          {visibleRows.map((row) => (
            <span key={row.id}><i style={{ background: row.color }} />{row.label} <b>{row.text}</b></span>
          ))}
        </span>
      </div>

      <div
        ref={stageRef}
        className="pmw-chart-stage"
        style={{ height }}
        role="slider"
        tabIndex={0}
        aria-label={`${label}. Use the arrow keys to read each year.`}
        aria-valuemin={firstAge}
        aria-valuemax={lastAge}
        aria-valuenow={points[readIndex].age}
        aria-valuetext={`${reading}. ${readRows.map((row) => `${row.label} ${row.text}`).join(", ")}`}
        onKeyDown={moveBy}
        onBlur={() => setHoverIndex(null)}
      >
        <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} className="pmw-chart-svg" aria-hidden="true">
          {ticks.map((tick) => (
            <g key={tick}>
              <line x1={PAD.left} x2={width - PAD.right} y1={yAt(tick)} y2={yAt(tick)} className="pmw-chart-grid" />
              <text x={PAD.left - 8} y={yAt(tick) + 4} textAnchor="end" className="pmw-chart-tick">{format(tick)}</text>
            </g>
          ))}
          {ageTicks(firstAge, lastAge, innerWidth).map((age) => (
            <text
              key={age}
              x={xAtAge(age)}
              y={base + 18}
              textAnchor={age === lastAge ? "end" : age === firstAge && !hasBars ? "start" : "middle"}
              className="pmw-chart-tick"
            >
              {age}
            </text>
          ))}

          {activeIndex !== null && hasBars && (
            <rect x={xAt(readIndex) - slot / 2} y={PAD.top - 6} width={slot} height={base - PAD.top + 6} className="pmw-chart-pick" />
          )}

          {bands.map((band) => {
            const up = band.upper.map((value, index) => [xAt(index), yAt(value)] as const);
            const down = band.lower.map((value, index) => [xAt(index), yAt(value)] as const).reverse();
            return <path key={band.id} d={`${linePath(up)}${linePath(down).replace("M", "L")}Z`} fill={band.color} />;
          })}
          {areaShapes}
          {stack.length > 0 && points.map((point, index) => {
            let from = 0;
            return (
              <g key={point.age}>
                {stack.map((item) => {
                  const value = Math.max(0, item.values[index]);
                  const y0 = yAt(from);
                  from += value;
                  const y1 = yAt(from);
                  const tall = y0 - y1;
                  if (tall < 0.4) return null;
                  return (
                    <rect
                      key={item.id}
                      x={xAt(index) - barWidth / 2}
                      y={y1}
                      width={barWidth}
                      height={Math.max(0.5, tall - (tall > 4 ? 1.2 : 0))}
                      fill={item.color}
                    />
                  );
                })}
              </g>
            );
          })}
          {lines.map((item) => (
            <path
              key={item.id}
              d={linePath(item.values.map((value, index) => [xAt(index), yAt(value)] as const))}
              fill="none"
              stroke={item.color}
              strokeWidth={2.5}
              strokeLinejoin="round"
              strokeDasharray={item.dash}
            />
          ))}

          {activeIndex !== null && !hasBars && (
            <line x1={xAt(readIndex)} x2={xAt(readIndex)} y1={PAD.top} y2={base} className="pmw-chart-cross" />
          )}
          {activeIndex !== null && lines.filter((item) => !item.quiet).map((item) => (
            <circle key={item.id} cx={xAt(readIndex)} cy={yAt(item.values[readIndex])} r={4.5} fill={item.color} className="pmw-chart-dot" />
          ))}

          {shownEvents.length > 0 && (
            <g>
              <line x1={PAD.left} x2={width - PAD.right} y1={base + 32} y2={base + 32} className="pmw-life-line" />
              {shownEvents.map((event) => (
                <g key={event.label}>
                  <circle cx={event.x} cy={base + 32} r={4} className="pmw-life-dot" />
                  {event.text && (
                    <text
                      x={event.anchor === "end" ? event.x + 4 : event.x - 4}
                      y={base + 49 + event.row * 16}
                      textAnchor={event.anchor}
                      className="pmw-life-text"
                    >
                      {event.text}
                    </text>
                  )}
                </g>
              ))}
            </g>
          )}

          <rect
            x={hasBars ? PAD.left : PAD.left - 1}
            y={0}
            width={innerWidth}
            height={height}
            fill="transparent"
            className="pmw-chart-hit"
            onPointerDown={(event) => setHoverIndex(indexAt(event))}
            onPointerMove={(event) => setHoverIndex(indexAt(event))}
            onPointerLeave={(event) => { if (event.pointerType === "mouse") setHoverIndex(null); }}
            onClick={(event) => {
              // On a touch screen a tap moves the readout, which has its own button to open the year.
              const touch = (event.nativeEvent as PointerEvent).pointerType === "touch";
              if (onSelect && !touch) onSelect(indexAt(event));
            }}
          />
        </svg>

        {hoverIndex !== null && (
          <div
            className="pmw-chart-tip"
            aria-hidden="true"
            style={tipLeft ? { right: width - xAt(readIndex) + 14 } : { left: xAt(readIndex) + 14 }}
          >
            <strong>{reading}</strong>
            {visibleRows.map((row) => (
              <span key={row.id}><i style={{ background: row.color }} />{row.label}<b>{row.text}</b></span>
            ))}
          </div>
        )}
      </div>

      {named.length + bands.length > 1 && (
        <figcaption className="pmw-legend">
          {[...lines, ...stack, ...areas].filter((item) => !item.quiet).map((item) => (
            <span key={item.id}><i data-kind={lines.includes(item) ? "line" : "box"} style={{ background: item.color }} />{item.label}</span>
          ))}
          {bands.map((band) => <span key={band.id}><i data-kind="box" style={{ background: band.color }} />{band.label}</span>)}
        </figcaption>
      )}
    </figure>
  );
}
