import { describe, expect, it } from "vitest";
import { Netting } from "../../src/lib/netting";

const mix = [
  { id: "MX-HIMIX1000", name: "Himix 1,000 kg", vessel: "Himix", capacityKg: 1000, active: true },
  { id: "MX-DJK500", name: "DJK 500 kg", vessel: "Double jacket kettle", capacityKg: 500, active: true },
  { id: "MX-DJK200", name: "DJK 200 kg", vessel: "Double jacket kettle", capacityKg: 200, active: true },
];

describe("Netting", () => {
  it("computes bulk kg", () => {
    expect(Netting.grossBulkKg(10000, 0.1, 0.95, 0.03)).toBe(978.5);
    expect(Netting.grossBulkKg(1000, 0.25, 1, 0)).toBe(250);
    expect(Netting.grossBulkKg(1000, 0.25, 0, 0)).toBe(250);
    expect(Netting.grossBulkKg(0, 0.25, 1, 0.5)).toBe(0);
  });

  it("rounds up to MOQ with an epsilon", () => {
    expect(Netting.roundUpToMoq(30, 25)).toBe(50);
    expect(Netting.roundUpToMoq(50, 25)).toBe(50);
    expect(Netting.roundUpToMoq(120, 50)).toBe(150);
    expect(Netting.roundUpToMoq(12.34, 0)).toBe(12.34);
    expect(Netting.roundUpToMoq(0, 25)).toBe(0);
  });

  it("adds days on the UTC-noon anchor", () => {
    expect(Netting.addDays("2026-10-01", -7)).toBe("2026-09-24");
    expect(Netting.addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(Netting.addDays("2026-01-01", -1)).toBe("2025-12-31");
    expect(Netting.addDays("", -5)).toBe("");
    expect(Netting.addDays("2026-09-19", 0)).toBe("2026-09-19");
  });

  it("explodes formula and packaging, zeroing customer stock", () => {
    const f = Netting.explodeFormula(1000, [
      { materialCode: "RM1", pct: 60, lossPct: 0, supportedBy: "Astoria", soh: 250, allocated: 50, moq: 25, leadDays: 7 },
      { materialCode: "RM2", pct: 40, lossPct: 5, supportedBy: "Astoria", soh: 0, allocated: 0, moq: 0, leadDays: 0 },
    ]);
    expect(f[0].gross).toBe(600);
    expect(f[1].gross).toBe(420);
    expect(f[0].available).toBe(200);
    expect(f[0].net).toBe(400);
    const fc = Netting.explodeFormula(500, [
      { materialCode: "CUST1", pct: 100, lossPct: 0, supportedBy: "Customer", soh: 9999, allocated: 0 },
    ]);
    expect(fc[0].available).toBe(0);
    expect(fc[0].net).toBe(500);
    expect(fc[0].customer).toBe(true);
    const p = Netting.explodePackaging(10000, [
      { materialCode: "PM1", qtyPerUnit: 1, scrapPct: 2, supportedBy: "Astoria", soh: 4000, allocated: 0, moq: 500 },
      { materialCode: "PM2", qtyPerUnit: 2, lossPct: 0, supportedBy: "Customer", soh: 0, allocated: 0, leadDays: 10 },
    ]);
    expect(p[0].gross).toBe(10200);
    expect(p[0].net).toBe(6200);
    expect(p[1].gross).toBe(20000);
    expect(p[1].net).toBe(20000);
  });

  it("sizes mixers with the fewest batches and a right-sized remainder", () => {
    const s1 = Netting.sizeMixers(2500, mix);
    expect(s1.batchCount).toBe(3);
    expect(s1.batches[0].mixerId).toBe("MX-HIMIX1000");
    expect(s1.batches[0].plannedKg).toBe(1000);
    expect(s1.batches[2].mixerId).toBe("MX-DJK500");
    expect(s1.batches[2].plannedKg).toBe(500);
    expect(Netting.sizeMixers(150, mix).batches[0].mixerId).toBe("MX-DJK200");
    expect(Netting.sizeMixers(300, mix).batches[0].mixerId).toBe("MX-DJK500");
    expect(Netting.sizeMixers(1000, mix).batchCount).toBe(1);
    const inactive = [
      { id: "MX-HIMIX1000", capacityKg: 1000, active: true },
      { id: "MX-DJK500", capacityKg: 500, active: false },
      { id: "MX-DJK200", capacityKg: 200, active: true },
    ];
    expect(Netting.sizeMixers(2500, inactive).batches[2].mixerId).toBe("MX-HIMIX1000");
    expect(Netting.sizeMixers(0, mix).batchCount).toBe(0);
    expect(Netting.sizeMixers(500, []).batchCount).toBe(0);
  });

  it("plans end to end", () => {
    const plan = Netting.plan({
      orderQty: 10000, nettoPerUnit: 0.1, bj: 0.95, lossFactor: 0.03, deliveryDate: "2026-10-01",
      formulaLines: [
        { materialCode: "RM1", name: "Water", unit: "kg", pct: 60, lossPct: 0, supportedBy: "Astoria", soh: 250, allocated: 50, moq: 25, leadDays: 7 },
        { materialCode: "RM2", name: "Oil", unit: "kg", pct: 40, lossPct: 5, supportedBy: "Astoria", soh: 0, allocated: 0, moq: 50, leadDays: 14 },
      ],
      packagingLines: [
        { materialCode: "PM1", name: "Bottle", unit: "pcs", qtyPerUnit: 1, scrapPct: 2, supportedBy: "Customer", soh: 0, allocated: 0, moq: 0, leadDays: 10 },
      ],
      mixers: mix,
    });
    expect(plan.grossBulkKg).toBe(978.5);
    const pr1 = plan.prLines.find((l) => l.materialCode === "RM1")!;
    expect(pr1.net).toBe(387.1);
    expect(pr1.orderQty).toBe(400);
    expect(pr1.requiredBy).toBe("2026-09-24");
    expect(plan.calloffLines).toHaveLength(1);
    expect(plan.calloffLines[0].requiredBy).toBe("2026-09-21");
    expect(plan.calloffLines[0].qty).toBe(10200);
    expect(plan.prLines.some((l) => l.materialCode === "PM1")).toBe(false);
    expect(plan.prLines.find((l) => l.materialCode === "RM2")!.orderQty).toBe(450);
    expect(plan.campaign.batchCount).toBe(1);
    expect(plan.campaign.batches[0].mixerId).toBe("MX-HIMIX1000");
    expect(plan.campaign.batches[0].plannedKg).toBe(978.5);
  });
});
