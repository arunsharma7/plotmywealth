import type { SimulationYear } from "../../engine/percentiles";
import type { LifeEvent } from "./axis";
import { TimeChart } from "./TimeChart";

export interface FanChartProps {
  label: string;
  data: readonly SimulationYear[];
  events?: readonly LifeEvent[];
  selectedYear?: number | null;
  onSelectYear?: (year: number) => void;
  height?: number;
  maxHeight?: number;
  /** The middle scenario of another version, for the same years. */
  other?: { label: string; data: readonly SimulationYear[] };
}

/** The range of scenarios. The luckiest tenth is left out, because it would flatten everything else. */
export function FanChart({ label, data, events, selectedYear = null, onSelectYear, height, maxHeight, other }: FanChartProps) {
  const values = (key: "p10" | "p25" | "p50" | "p75" | "p90") => data.map((year) => year[key]);
  const selected = data.findIndex((year) => year.year === selectedYear);
  return (
    <TimeChart
      label={label}
      points={data}
      events={events}
      height={height}
      maxHeight={maxHeight}
      bands={[
        { id: "outer", label: "8 in 10 scenarios", color: "var(--band-outer)", upper: values("p90"), lower: values("p10") },
        { id: "inner", label: "Half of all scenarios", color: "var(--band-inner)", upper: values("p75"), lower: values("p25") },
      ]}
      lines={[{ id: "middle", label: "Middle scenario", color: "var(--series-forest)", values: values("p50") }, ...(other && other.data.length === data.length
        ? [{ id: "other", label: other.label, color: "var(--ink)", values: other.data.map((year) => year.p50), dash: "5 5" }]
        : [])]}
      selectedIndex={selected >= 0 ? selected : null}
      onSelect={onSelectYear ? (index) => onSelectYear(data[index].year) : undefined}
    />
  );
}
