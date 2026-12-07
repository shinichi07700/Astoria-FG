import { describe, expect, it } from "vitest";
import { stabLamps, sumPct } from "../../src/features/formulas/helpers";

describe("formula helpers", () => {
  it("sums composition percentages to four decimals", () => {
    expect(sumPct([{ pct: 60 }, { pct: 40 }])).toBe(100);
    expect(sumPct([{ pct: 10 }, { pct: 20.00005 }])).toBe(30.0001);
  });
  it("exposes the four stability lamps", () => {
    expect(stabLamps({ stabTk: "OK", stabTkul: "-", stabT50: "Obs", stabTm: "FAIL" }))
      .toEqual([["TK", "OK"], ["TKUL", "-"], ["T50", "Obs"], ["TM", "FAIL"]]);
  });
});
