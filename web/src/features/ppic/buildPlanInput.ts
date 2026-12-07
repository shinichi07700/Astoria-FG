import type { NetInput, NetPackagingLineIn, NetFormulaLineIn } from "../../lib/netting";
import type { Bom, Material, Mixer } from "../../lib/store/types";

export interface PlanInputArgs {
  bom: Bom;
  orderQty: number;
  nettoPerUnit: number;
  bj: number;
  lossFactor: number;
  deliveryDate: string;
  materials: Material[];
  mixers: Mixer[];
  allocated?: (code: string) => number;
}

export function buildPlanInput(inp: PlanInputArgs): NetInput {
  const matMap: Record<string, Material> = {};
  inp.materials.forEach((m) => { matMap[m.code] = m; });
  const info = (code: string, unit?: string) => {
    const m = matMap[code];
    return {
      name: m?.name ?? `(unknown ${code})`,
      unit: unit || m?.unit || "",
      soh: m?.stockQty ?? 0,
      moq: m?.moq ?? 0,
      leadDays: m?.leadDays ?? 0,
    };
  };
  const fItems = inp.bom.items.filter((it) => it.section === "FORMULA");
  const kItems = inp.bom.items.filter((it) => it.section === "KEMAS");
  const pctSum = fItems.reduce((a, it) => a + (Number(it.pct) || 0), 0);
  const batchSum = fItems.reduce((a, it) => a + (Number(it.qtyPerBatch) || 0), 0);
  const useStored = Math.abs(pctSum - 100) < 0.5;
  const allocatedOf = inp.allocated ?? (() => 0);
  const formulaLines: NetFormulaLineIn[] = fItems.map((it) => {
    const m = info(it.materialCode, it.unit);
    return {
      materialCode: it.materialCode, ...m,
      unit: m.unit || "kg",
      pct: useStored ? Number(it.pct) || 0 : (batchSum > 0 ? (Number(it.qtyPerBatch) || 0) / batchSum * 100 : 0),
      lossPct: Number(it.lossPct) || 0, supportedBy: it.supportedBy || "Astoria",
      allocated: allocatedOf(it.materialCode),
    };
  });
  const packagingLines: NetPackagingLineIn[] = kItems.map((it) => {
    const m = info(it.materialCode, it.unit);
    return {
      materialCode: it.materialCode, ...m,
      unit: m.unit || "pcs",
      qtyPerUnit: Number(it.qtyPerUnit) || 0,
      scrapPct: Number(it.lossPct) || 0, supportedBy: it.supportedBy || "Astoria",
      allocated: allocatedOf(it.materialCode),
    };
  });
  return {
    orderQty: inp.orderQty, nettoPerUnit: inp.nettoPerUnit, bj: inp.bj, lossFactor: inp.lossFactor,
    deliveryDate: inp.deliveryDate, mixers: inp.mixers,
    formulaLines, packagingLines,
  };
}
