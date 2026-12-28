import { describe, expect, it } from "vitest";
import { calcRMD, getRmdFactor, rmdStartAge } from "../rmd";

describe("required minimum distributions", () => {
  it("matches the IRS Uniform Lifetime Table", () => {
    expect(getRmdFactor(71)).toBeUndefined();
    expect(getRmdFactor(72)).toBe(27.4);
    expect(getRmdFactor(73)).toBe(26.5);
    expect(getRmdFactor(75)).toBe(24.6);
    expect(getRmdFactor(90)).toBe(12.2);
    expect(getRmdFactor(100)).toBe(6.4);
    expect(getRmdFactor(120)).toBe(2.0);
    expect(getRmdFactor(125)).toBe(2.0);
  });

  it("starts at 73, or 75 for people born in 1960 or later", () => {
    expect(rmdStartAge(1953)).toBe(73);
    expect(rmdStartAge(1959)).toBe(73);
    expect(rmdStartAge(1960)).toBe(75);
    expect(calcRMD(265000, 72, 1953)).toBe(0);
    expect(calcRMD(265000, 73, 1953)).toBeCloseTo(10000, 6); // 265,000 / 26.5
    expect(calcRMD(246000, 74, 1960)).toBe(0);
    expect(calcRMD(246000, 75, 1960)).toBeCloseTo(10000, 6); // 246,000 / 24.6
  });
});
