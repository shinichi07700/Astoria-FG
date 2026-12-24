import { describe, expect, it } from "vitest";
import {
  effectiveStab, emptyFormula, normalizeStabStatus, stabLamps, stabRollup, sumPct,
} from "../../src/features/formulas/helpers";

describe("formula helpers", () => {
  it("sums composition percentages to four decimals", () => {
    expect(sumPct([{ pct: 60 }, { pct: 40 }])).toBe(100);
    expect(sumPct([{ pct: 10 }, { pct: 20.00005 }])).toBe(30.0001);
  });
  it("exposes the four stability lamps", () => {
    expect(stabLamps({ stabTk: "OK", stabTkul: "-", stabT50: "Obs", stabTm: "FAIL" }))
      .toEqual([["TK", "OK"], ["TKUL", "-"], ["T50", "Obs"], ["TM", "FAIL"]]);
  });

  it("normalizes OCR, editor, and legacy stability statuses to canonical lamp values", () => {
    expect(normalizeStabStatus("OK")).toBe("Pass");
    expect(normalizeStabStatus("Pass")).toBe("Pass");
    expect(normalizeStabStatus("Obs")).toBe("Running");
    expect(normalizeStabStatus("Observed")).toBe("Running");
    expect(normalizeStabStatus("Running")).toBe("Running");
    expect(normalizeStabStatus("FAIL")).toBe("Fail");
    expect(normalizeStabStatus("Fail")).toBe("Fail");
    expect(normalizeStabStatus("-")).toBe("-");
    expect(normalizeStabStatus("")).toBe("-");
  });

  it("rolls up the latest observation per stability condition", () => {
    expect(stabRollup({
      obs: [
        { cond: "TK", week: 4, status: "Obs", note: "" },
        { cond: "TK", week: 12, status: "OK", note: "Pengamatan 12 minggu OK" },
        { cond: "TKUL", week: 12, status: "OK", note: "" },
        { cond: "T50", week: 6, status: "Obs", note: "" },
        { cond: "TM", week: 6, status: "Obs", note: "" },
        { cond: "TM", week: 6, status: "FAIL", note: "separated" },
      ],
    })).toEqual({ stabTk: "Pass", stabTkul: "Pass", stabT50: "Running", stabTm: "Fail" });

    expect(stabRollup({ obs: [{ cond: "TK", week: 2, status: "OK", note: "" }] }))
      .toEqual({ stabTk: "Pass", stabTkul: "-", stabT50: "-", stabTm: "-" });
  });

  it("prefers formulaStab observations over stale dash defaults on the formula row", () => {
    const stale = emptyFormula();
    expect(effectiveStab(stale, {
      obs: [
        { cond: "TK", week: 12, status: "OK", note: "" },
        { cond: "TKUL", week: 12, status: "OK", note: "" },
        { cond: "T50", week: 6, status: "Obs", note: "" },
        { cond: "TM", week: 5, status: "Obs", note: "" },
      ],
    })).toEqual({ stabTk: "Pass", stabTkul: "Pass", stabT50: "Running", stabTm: "Running" });

    expect(effectiveStab({ stabTk: "OK", stabTkul: "Obs", stabT50: "FAIL", stabTm: "-" }, undefined))
      .toEqual({ stabTk: "Pass", stabTkul: "Running", stabT50: "Fail", stabTm: "-" });
  });
});
