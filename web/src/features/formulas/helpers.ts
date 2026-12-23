import { Engine } from "../../lib/engine";
import type { Formula, FormulaLab, FormulaMachine, FormulaStab } from "../../lib/store/types";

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
