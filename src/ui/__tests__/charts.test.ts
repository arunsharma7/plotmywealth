import { describe, expect, it } from "vitest";
import { ageTicks, formatCompactCurrency, placeEvents, roundCurrency } from "../charts";
import { pathFromHash } from "../router";

describe("ageTicks", () => {
  it("always shows the first and last age and leaves room between labels", () => {
    expect(ageTicks(46, 95, 700)).toEqual([46, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95]);
    const narrow = ageTicks(35, 95, 300);
    expect(narrow[0]).toBe(35);
    expect(narrow.at(-1)).toBe(95);
    narrow.slice(1).forEach((age, i) => expect(((age - narrow[i]) / 60) * 300).toBeGreaterThanOrEqual(30));
    expect(ageTicks(40, 40, 300)).toEqual([40]);
  });
});

describe("placeEvents", () => {
  const events = [{ age: 60, label: "Retire" }, { age: 65, label: "Medicare" }, { age: 67, label: "Social Security", short: "Soc. Sec." }, { age: 94, label: "Required withdrawals" }];

  it.each([300, 700])("never lets two names overlap at %d wide", (width) => {
    const placed = placeEvents(events, (age) => 50 + ((age - 35) / 60) * width, 50, 50 + width, width < 560);
    for (const row of [0, 1]) {
      const spans = placed.filter((item) => item.text && item.row === row).map((item) => {
        const size = item.text.length * 6.7;
        return item.anchor === "end" ? [item.x - size, item.x] : [item.x, item.x + size];
      });
      spans.slice(1).forEach((span, i) => expect(span[0]).toBeGreaterThan(spans[i][1]));
    }
    expect(placed.at(-1)?.anchor).toBe("end");
    expect(placed).toHaveLength(4);
  });
});

describe("money", () => {
  it.each([[0, "$0"], [950, "$950"], [1500, "$1.5k"], [98412, "$98k"], [118000, "$118k"], [999700, "$1M"], [1240000, "$1.2M"], [10400000, "$10M"], [-2500, "-$2.5k"]])(
    "%d is written as %s", (value, text) => expect(formatCompactCurrency(value)).toBe(text));

  it("rounds estimates to what a plan can know", () => {
    expect(roundCurrency(98412)).toBe("$98,000");
    expect(roundCurrency(8412)).toBe("$8,400");
  });
});

describe("pathFromHash", () => {
  it.each([["", ""], ["#/", ""], ["#/cash-flow", "cash-flow"], ["#cash-flow/", "cash-flow"], ["#/plan?x=1", "plan"]])(
    "%s leads to %s", (hash, path) => expect(pathFromHash(hash)).toBe(path));
});
