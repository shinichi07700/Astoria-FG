export interface NetFormulaLineIn {
  materialCode: string;
  name?: string;
  unit?: string;
  pct: number;
  lossPct?: number;
  supportedBy?: string;
  soh?: number;
  allocated?: number;
  moq?: number;
  leadDays?: number;
}
export interface NetPackagingLineIn {
  materialCode: string;
  name?: string;
  unit?: string;
  qtyPerUnit: number;
  scrapPct?: number;
  lossPct?: number;
  supportedBy?: string;
  soh?: number;
  allocated?: number;
  moq?: number;
  leadDays?: number;
}
export interface NetLineOut {
  section: "FORMULA" | "KEMAS";
  materialCode: string;
  name: string;
  unit: string;
  pct?: number;
  qtyPerUnit?: number;
  scrapPct?: number;
  gross: number;
  soh: number;
  allocated: number;
  available: number;
  net: number;
  supportedBy: string;
  customer: boolean;
  moq: number;
  leadDays: number;
}
export interface NetPrLine {
  materialCode: string;
  name: string;
  unit: string;
  net: number;
  moq: number;
  orderQty: number;
  requiredBy: string;
}
export interface NetCalloffLine {
  materialCode: string;
  name: string;
  unit: string;
  qty: number;
  requiredBy: string;
}
export interface NetBatch {
  mixerId: string;
  mixerName: string;
  vessel: string;
  capacityKg: number;
  plannedKg: number;
}
export interface NetPlan {
  grossBulkKg: number;
  formula: NetLineOut[];
  packaging: NetLineOut[];
  prLines: NetPrLine[];
  calloffLines: NetCalloffLine[];
  campaign: { totalKg: number; batches: NetBatch[]; batchCount: number };
}
export interface NetMixer { id: string; name?: string; vessel?: string; capacityKg: number; active?: boolean }
export interface NetInput {
  orderQty: number;
  nettoPerUnit: number;
  bj?: number;
  lossFactor?: number;
  deliveryDate: string;
  formulaLines?: NetFormulaLineIn[];
  packagingLines?: NetPackagingLineIn[];
  mixers?: NetMixer[];
}

function num(n: unknown): number {
  const x = Number(n);
  return Number.isFinite(x) ? x : 0;
}
function round4(n: unknown): number {
  return Math.round(num(n) * 10000) / 10000;
}
function pad2(n: number): string {
  return (n < 10 ? "0" : "") + n;
}

function parseISO(s: unknown): Date | null {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(String(s ?? "").trim());
  if (!m) return null;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12, 0, 0));
}
function fmtISO(d: Date): string {
  return d.getUTCFullYear() + "-" + pad2(d.getUTCMonth() + 1) + "-" + pad2(d.getUTCDate());
}
function addDays(iso: string, n: number): string {
  const d = parseISO(iso);
  if (!d) return "";
  d.setUTCDate(d.getUTCDate() + (num(n) | 0));
  return fmtISO(d);
}

function roundUpToMoq(net: number, moq: number): number {
  const n = num(net);
  const m = num(moq);
  if (n <= 0) return 0;
  if (m <= 0) return round4(n);
  return round4(Math.ceil(n / m - 1e-9) * m);
}

function isCustomer(supportedBy: string | undefined): boolean {
  return String(supportedBy || "").trim().toLowerCase() === "customer";
}

function grossBulkKg(orderQty: number, nettoPerUnit: number, bj: number, lossFactor: number): number {
  let b = num(bj);
  if (b <= 0) b = 1;
  return round4(num(orderQty) * num(nettoPerUnit) * b * (1 + num(lossFactor)));
}

function explodeFormula(grossKg: number, lines: NetFormulaLineIn[] | undefined): NetLineOut[] {
  return (lines || []).map((l) => {
    const pct = num(l.pct);
    const base = num(grossKg) * pct / 100;
    const gross = round4(base * (1 + num(l.lossPct) / 100));
    const customer = isCustomer(l.supportedBy);
    const soh = num(l.soh);
    const allocated = num(l.allocated);
    const available = customer ? 0 : Math.max(0, soh - allocated);
    return {
      section: "FORMULA", materialCode: l.materialCode, name: l.name || "", unit: l.unit || "gr",
      pct, gross, soh, allocated, available: round4(available),
      net: round4(Math.max(0, gross - available)),
      supportedBy: l.supportedBy || "Astoria", customer,
      moq: num(l.moq), leadDays: num(l.leadDays),
    };
  });
}

function explodePackaging(orderQty: number, lines: NetPackagingLineIn[] | undefined): NetLineOut[] {
  return (lines || []).map((l) => {
    const perUnit = num(l.qtyPerUnit);
    const scrap = num(l.scrapPct != null ? l.scrapPct : l.lossPct);
    const gross = round4(perUnit * num(orderQty) * (1 + scrap / 100));
    const customer = isCustomer(l.supportedBy);
    const soh = num(l.soh);
    const allocated = num(l.allocated);
    const available = customer ? 0 : Math.max(0, soh - allocated);
    return {
      section: "KEMAS", materialCode: l.materialCode, name: l.name || "", unit: l.unit || "pcs",
      qtyPerUnit: perUnit, scrapPct: scrap, gross, soh, allocated, available: round4(available),
      net: round4(Math.max(0, gross - available)),
      supportedBy: l.supportedBy || "Astoria", customer,
      moq: num(l.moq), leadDays: num(l.leadDays),
    };
  });
}

function routeShortfall(
  lines: NetLineOut[] | undefined,
  deliveryDate: string,
): { prLines: NetPrLine[]; calloffLines: NetCalloffLine[] } {
  const pr: NetPrLine[] = [];
  const calloff: NetCalloffLine[] = [];
  (lines || []).forEach((l) => {
    if (num(l.net) <= 0) return;
    const requiredBy = addDays(deliveryDate, -num(l.leadDays));
    if (l.customer) {
      calloff.push({
        materialCode: l.materialCode, name: l.name, unit: l.unit,
        qty: round4(l.net), requiredBy,
      });
    } else {
      pr.push({
        materialCode: l.materialCode, name: l.name, unit: l.unit,
        net: round4(l.net), moq: num(l.moq),
        orderQty: roundUpToMoq(l.net, l.moq), requiredBy,
      });
    }
  });
  return { prLines: pr, calloffLines: calloff };
}

function sizeMixers(totalKg: number, mixers: NetMixer[] | undefined): NetPlan["campaign"] {
  const total = round4(totalKg);
  const active = (mixers || []).filter((m) => m && m.active !== false && num(m.capacityKg) > 0);
  if (!active.length || total <= 0) return { totalKg: total, batches: [], batchCount: 0 };
  const byCapDesc = active.slice().sort((a, b) => num(b.capacityKg) - num(a.capacityKg));
  const byCapAsc = active.slice().sort((a, b) => num(a.capacityKg) - num(b.capacityKg));
  const largest = byCapDesc[0];
  const cap = num(largest.capacityKg);
  const full = Math.floor(total / cap + 1e-9);
  const remainder = round4(total - full * cap);
  const batch = (m: NetMixer, kg: number): NetBatch => ({
    mixerId: m.id, mixerName: m.name || m.vessel || m.id, vessel: m.vessel || "",
    capacityKg: num(m.capacityKg), plannedKg: round4(kg),
  });
  const batches: NetBatch[] = [];
  for (let i = 0; i < full; i++) batches.push(batch(largest, cap));
  if (remainder > 0) {
    let fit: NetMixer | null = null;
    for (const m of byCapAsc) {
      if (num(m.capacityKg) >= remainder - 1e-9) { fit = m; break; }
    }
    batches.push(batch(fit || largest, remainder));
  }
  return { totalKg: total, batches, batchCount: batches.length };
}

function plan(inp: NetInput): NetPlan {
  const bulk = grossBulkKg(inp.orderQty, inp.nettoPerUnit, inp.bj ?? 1, inp.lossFactor ?? 0);
  const formula = explodeFormula(bulk, inp.formulaLines);
  const packaging = explodePackaging(inp.orderQty, inp.packagingLines);
  const routed = routeShortfall(formula.concat(packaging), inp.deliveryDate);
  return {
    grossBulkKg: bulk,
    formula,
    packaging,
    prLines: routed.prLines,
    calloffLines: routed.calloffLines,
    campaign: sizeMixers(bulk, inp.mixers),
  };
}

export const Netting = {
  num, round4, parseISO, fmtISO, addDays,
  roundUpToMoq, isCustomer,
  grossBulkKg, explodeFormula, explodePackaging, routeShortfall, sizeMixers, plan,
};
