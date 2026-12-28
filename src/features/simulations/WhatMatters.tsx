import type { RankedFactor } from "./stress";

export function WhatMatters({ ranked, base }: { ranked: readonly RankedFactor[]; base: number }) {
  const low = Math.max(0, Math.min(...ranked.map((item) => item.low)) - 4);
  const high = Math.min(100, Math.max(...ranked.map((item) => item.high)) + 4);
  const at = (value: number): number => ((value - low) / Math.max(1, high - low)) * 100;
  return (
    <div className="pmw-factors">
      {ranked.map((item) => (
        <div key={item.id} className="pmw-factor">
          <h2 className="pmw-factor-name">{item.title}</h2>
          <div className="pmw-factor-bar" aria-hidden="true">
            <span className="drop" style={{ left: `${at(item.low)}%`, width: `${at(base) - at(item.low)}%` }} />
            <span className="gain" style={{ left: `${at(base)}%`, width: `${at(item.high) - at(base)}%` }} />
            <i style={{ left: `${at(base)}%` }} />
          </div>
          <p className="pmw-factor-ends">
            <span>{item.worse.label}: <b>{item.worseScore}</b></span>
            {item.better && <span>{item.better.label}: <b>{item.betterScore}</b></span>}
          </p>
        </div>
      ))}
    </div>
  );
}
