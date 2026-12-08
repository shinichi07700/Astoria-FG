import { describe, expect, it } from "vitest";
import { normalizePrint } from "../e2e/printNormalize";

describe("normalizePrint", () => {
  it("collapses whitespace and strips timestamps and the generated foot", () => {
    const a = "No BOM\t01/020/BoM/VII/2026\n\nMulai 2026-12-08\nPT ASTORIA PRIMA - generated 2026-12-08 09:00 WIB by PPIC Demo";
    const b = "No BOM 01/020/BoM/VII/2026 Mulai 2026-12-08 PT ASTORIA PRIMA - generated 2026-12-08 09:15 WIB by test.admin@astoriaprima.com";
    expect(normalizePrint(a)).toBe(normalizePrint(b));
  });

  it("keeps meaningful numbers apart", () => {
    expect(normalizePrint("Qty 103 kg")).not.toBe(normalizePrint("Qty 130 kg"));
  });

  it("strips timestamps that appear inside the body", () => {
    const out = normalizePrint("Dicetak 2026-12-08 10:37:12 WIB\nQty 10");
    expect(out).not.toContain("10:37");
    expect(out).toContain("Qty 10");
  });

  it("strips seconds when the next cell starts immediately", () => {
    const a = "Weighed at: 2026-12-08 09:18:27Staging No: STG/1";
    const b = "Weighed at: 2026-12-08 09:18:28Staging No: STG/1";
    expect(normalizePrint(a)).toBe(normalizePrint(b));
  });
});
