import { describe, expect, it } from "vitest";
import { seed } from "../../src/lib/store/seed";
import { buildPlanInput } from "../../src/features/ppic/buildPlanInput";
import { nettingCalloffHTML, nettingCampaignHTML, nettingPrHTML, type NettingRun } from "../../src/features/ppic/print";
import { Netting } from "../../src/lib/netting";

describe("buildPlanInput", () => {
  const db = seed();
  const inp = buildPlanInput({
    bom: db.boms[0], orderQty: 1000, nettoPerUnit: 0.1, bj: 1, lossFactor: 0.03,
    deliveryDate: "2026-10-01", materials: db.materials, mixers: db.mixers,
  });

  it("falls back to batch-weight ratios when pct is absent", () => {
    const water = inp.formulaLines!.find((l) => l.materialCode === "RM-1001")!;
    expect(water.pct).toBeCloseTo(90 / 101.37 * 100, 4);
    expect(water.soh).toBe(850);
    expect(water.allocated).toBe(0);
  });

  it("applies reserved staging allocations when the hook is provided", () => {
    const withAlloc = buildPlanInput({
      bom: db.boms[0], orderQty: 1000, nettoPerUnit: 0.1, bj: 1, lossFactor: 0,
      deliveryDate: "2026-10-01", materials: db.materials, mixers: db.mixers,
      allocated: (code) => (code === "RM-1001" ? 100 : 0),
    });
    const water = withAlloc.formulaLines!.find((l) => l.materialCode === "RM-1001")!;
    expect(water.allocated).toBe(100);
    const plan = Netting.plan(withAlloc);
    const line = plan.formula.find((l) => l.materialCode === "RM-1001")!;
    expect(line.available).toBe(750);
  });

  it("maps customer packaging and produces a plan", () => {
    const bottle = inp.packagingLines!.find((l) => l.materialCode === "30200001")!;
    expect(bottle.supportedBy).toBe("Customer");
    expect(bottle.qtyPerUnit).toBe(1);
    expect(bottle.scrapPct).toBe(0);
    const plan = Netting.plan(inp);
    expect(plan.grossBulkKg).toBe(103);
    expect(plan.campaign.batchCount).toBe(1);
    expect(plan.campaign.batches[0].mixerId).toBe("MX-DJK200");
    expect(plan.calloffLines.some((l) => l.materialCode === "30200001")).toBe(true);
  });

  it("renders PR, call-off and lot-plan documents", () => {
    const bom = db.boms[0];
    const plan = Netting.plan(inp);
    const run: NettingRun = {
      mode: "manual", soId: "", noSo: "", soStatus: "", customerId: bom.customerId,
      fgId: bom.fgId, fgCode: "MSLSKLQ001A01", bomNo: bom.noBom, bomRevision: bom.revision,
      bulkCode: bom.bulkCode, deliveryDate: "2026-10-01", orderQty: 1000, bj: 1, lossFactor: 0.03, plan,
    };
    const pr = nettingPrHTML(run, db);
    expect(pr).toContain("PURCHASE REQUEST (FR-PP-11)");
    expect(pr).toContain("MSLSKLQ001A01");
    expect(pr).toContain("FR-PD-");
    const co = nettingCalloffHTML(run, db);
    expect(co).toContain("CUSTOMER CALL-OFF INSTRUCTION");
    expect(co).toContain("Marieskinlian");
    const lp = nettingCampaignHTML(run, db);
    expect(lp).toContain("BULK CAMPAIGN WORK ORDER (lot plan)");
    expect(lp).toContain("Double jacket kettle 200 kg");
  });
});
