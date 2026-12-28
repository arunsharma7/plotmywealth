function trimDecimals(value: number, maxDecimals: number): string {
  const text = value.toFixed(maxDecimals);
  return text.includes(".") ? text.replace(/\.?0+$/, "") : text;
}

export function formatCompactCurrency(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1_000_000_000) return `${sign}$${trimDecimals(abs / 1_000_000_000, 2)}B`;
  if (abs >= 999_500) return `${sign}$${trimDecimals(abs / 1_000_000, abs >= 10_000_000 ? 0 : 1)}M`;
  if (abs >= 100_000) return `${sign}$${Math.round(abs / 1_000)}k`;
  if (abs >= 1_000) return `${sign}$${trimDecimals(abs / 1_000, abs >= 10_000 ? 0 : 1)}k`;
  return `${sign}$${Math.round(abs)}`;
}

export function formatFullCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

/** For estimates, where the last digits would claim more than the plan can know: $98,412 becomes $98,000. */
export function roundCurrency(value: number): string {
  const step = Math.abs(value) >= 20_000 ? 1_000 : 100;
  return formatFullCurrency(Math.round(value / step) * step);
}

export function formatPercent(value: number, decimals = 1): string {
  return `${(value * 100).toFixed(decimals)}%`;
}

export function computeNiceTicks(minValue: number, maxValue: number, targetCount = 4): number[] {
  const safeMin = Number.isFinite(minValue) ? minValue : 0;
  const safeMax = Number.isFinite(maxValue) ? maxValue : 100;
  if (safeMin === safeMax) {
    const pad = safeMax === 0 ? 100 : Math.abs(safeMax) * 0.2;
    return [safeMin - pad, safeMin, safeMax + pad];
  }

  const range = safeMax - safeMin;
  const rawStep = range / Math.max(1, targetCount);
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const normalized = rawStep / magnitude;

  let stepFactor = 10;
  if (normalized <= 1) stepFactor = 1;
  else if (normalized <= 2) stepFactor = 2;
  else if (normalized <= 2.5) stepFactor = 2.5;
  else if (normalized <= 5) stepFactor = 5;

  const step = stepFactor * magnitude;
  const niceMin = Math.floor(safeMin / step) * step;
  const niceMax = Math.ceil(safeMax / step) * step;

  const ticks: number[] = [];
  for (let v = niceMin; v <= niceMax + step * 0.001; v += step) {
    ticks.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  }
  return ticks;
}
