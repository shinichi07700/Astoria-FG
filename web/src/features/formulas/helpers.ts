import { Engine } from "../../lib/engine";
import type { Formula, FormulaLab, FormulaMachine, FormulaStab, ObsRow } from "../../lib/store/types";

export type StabLamp = "Pass" | "Running" | "Fail" | "-";
export type StabSummary = { stabTk: StabLamp; stabTkul: StabLamp; stabT50: StabLamp; stabTm: StabLamp };

const STAB_NORM: Record<string, StabLamp> = {
  ok: "Pass", okay: "Pass", pass: "Pass", passed: "Pass", lulus: "Pass",
  obs: "Running", observed: "Running", running: "Running", pararel: "Running", parallel: "Running",
  fail: "Fail", failed: "Fail", gagal: "Fail",
};

export function normalizeStabStatus(raw: string | null | undefined): StabLamp {
  const key = String(raw ?? "").trim().toLowerCase();
  return STAB_NORM[key] ?? "-";
}

export function stabRollup(rec: Pick<FormulaStab, "obs"> | undefined): StabSummary {
  const best: Partial<Record<"TK" | "TKUL" | "T50" | "TM", ObsRow>> = {};
  for (const o of rec?.obs ?? []) {
    const cond = String(o.cond ?? "").trim().toUpperCase();
    if (cond !== "TK" && cond !== "TKUL" && cond !== "T50" && cond !== "TM") continue;
    const prev = best[cond];
    if (!prev || (Number(o.week) || 0) >= (Number(prev.week) || 0)) best[cond] = o;
  }
  return {
    stabTk: normalizeStabStatus(best.TK?.status),
    stabTkul: normalizeStabStatus(best.TKUL?.status),
    stabT50: normalizeStabStatus(best.T50?.status),
    stabTm: normalizeStabStatus(best.TM?.status),
  };
}

export function effectiveStab(
  f: Pick<Formula, "stabTk" | "stabTkul" | "stabT50" | "stabTm">,
  stabRec?: Pick<FormulaStab, "obs">,
): StabSummary {
  if (stabRec?.obs?.length) return stabRollup(stabRec);
  return {
    stabTk: normalizeStabStatus(f.stabTk),
    stabTkul: normalizeStabStatus(f.stabTkul),
    stabT50: normalizeStabStatus(f.stabT50),
    stabTm: normalizeStabStatus(f.stabTm),
  };
}

export function sumPct(lines: { pct: number }[]): number {
  return Engine.round4(lines.reduce((s, l) => s + (Number(l.pct) || 0), 0));
}
export function stabLamps(f: Pick<Formula, "stabTk" | "stabTkul" | "stabT50" | "stabTm">): [string, string][] {
  return [["TK", f.stabTk || "-"], ["TKUL", f.stabTkul || "-"], ["T50", f.stabT50 || "-"], ["TM", f.stabTm || "-"]];
}
export function emptyFormula(): Formula {
  return {
    id: "", kategori: "Skincare", customerId: "", urutan: 0, formulatorId: "", bj: 1, phMin: "", phMax: "",
    viscosity: "", stabTk: "-", stabTkul: "-", stabT50: "-", stabTm: "-",
    productName: "", variant: "", pdrNo: "", specialHandling: [], dosageForm: "", note: "", lines: [],
  };
}
export function emptyLab(id: string): FormulaLab {
  return {
    id, specs: [], expiry: "", sprRef: "", storageTemp: "", note: "", status: "Draft",
    updated: "", by: "", phResult: null, viscosity: "", bj: null, appearance: "", odor: "",
    tpc: "", ym: "", testDate: "", labRef: "", analyst: "",
  };
}
export function emptyStab(id: string): FormulaStab {
  return {
    id, startDate: "", protocol: "", weeksTotal: 0, weeksObserved: 0, obs: [],
    panelRef: "", microRef: "", compatRef: "", stabRef: "", note: "", status: "Draft", updated: "", by: "",
  };
}
export function emptyMachine(id: string): FormulaMachine {
  return {
    id, mixerId: "", mixerName: "", vessel: "", equipment: [], phases: [],
    vacuum: "", note: "", status: "Draft", updated: "", by: "",
  };
}
