import { Engine } from "../../lib/engine";
import { emptyLab, emptyMachine, emptyStab } from "./helpers";
import { FORMULA_CATEGORIES } from "../../lib/categories";
import type {
  Db, Formula, FormulaLab, FormulaMachine, FormulaStab, Mixer,
  MachinePhase, MachineStep, MixerParam, SpecRow, ObsRow,
} from "../../lib/store/types";

export interface DraftResult<T> {
  draft: T;
  warnings: string[];
  existing: T | null;
}

export type OcrDb = Partial<Pick<
  Db, "customers" | "materials" | "formulas" | "formulaLab" | "formulaStab" | "formulaMachine" | "mixers" | "formulators"
>>;

const STAB_CONDS = ["TK", "TKUL", "T50", "TM"];

type Loose = Record<string, unknown>;

function rec(v: unknown): Loose {
  if (Array.isArray(v)) return rec(v[0]);
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Loose) : {};
}
function arr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}
function str(v: unknown): string {
  return String(v ?? "").trim();
}

export function norm(s: unknown): string {
  return String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function num(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = Number(String(v).replace(",", "."));
  return Number.isNaN(n) ? null : n;
}

const OBS_STATUS: Record<string, string> = {
  ok: "OK", okay: "OK", pass: "OK", passed: "OK", lulus: "OK",
  obs: "Obs", observed: "Obs", running: "Obs", pararel: "Obs", parallel: "Obs",
  fail: "FAIL", failed: "FAIL", gagal: "FAIL",
};

export function stab(v: unknown): string {
  const s = String(v ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  if (!s) return "-";
  return OBS_STATUS[s] ?? "-";
}

export function matchCustomer(raw: unknown, db: OcrDb): { id: string; how: string } {
  const s = str(raw);
  if (!s || !db.customers) return { id: "", how: "none" };
  const byId = db.customers.find((c) => c.id === s);
  if (byId) return { id: byId.id, how: "id" };
  const lower = s.toLowerCase();
  const byName = db.customers.find((c) => String(c.name || "").trim().toLowerCase() === lower);
  if (byName) return { id: byName.id, how: "name" };
  const n = norm(s);
  const byNorm = db.customers.find((c) => norm(c.name) === n);
  if (byNorm) return { id: byNorm.id, how: "norm" };
  return { id: "", how: "none" };
}

/* The editor's material dropdown only offers FORMULA_CATEGORIES, so a code
   outside that pool would render blank - reject it here too. */
export function matchMaterial(raw: unknown, db: OcrDb): { code: string; how: string } {
  const s = str(raw);
  if (!s || !db.materials) return { code: "", how: "none" };
  const pool = db.materials.filter((m) => FORMULA_CATEGORIES.has(m.category));
  const byCode = pool.find((m) => m.code === s);
  if (byCode) return { code: byCode.code, how: "code" };
  const lower = s.toLowerCase();
  const byName = pool.find((m) => String(m.name || "").trim().toLowerCase() === lower);
  if (byName) return { code: byName.code, how: "name" };
  const n = norm(s);
  const byNorm = pool.find((m) => norm(m.name) === n);
  if (byNorm) return { code: byNorm.code, how: "norm" };
  return { code: "", how: "none" };
}

function matchFormula(raw: unknown, db: OcrDb): Formula | null {
  const s = str(raw);
  return (s && db.formulas ? db.formulas.find((f) => f.id === s) ?? null : null);
}

/* The FFS prints the formulator as "Issued by (Dibuat oleh) : Name, S.Farm".
   The degree suffix after the comma is not part of the master name, so drop it
   before matching; an unmatched name becomes a warning + manual pick. */
export function matchFormulator(raw: unknown, db: OcrDb): { id: string; how: string } {
  const s = str(raw);
  if (!s || !db.formulators) return { id: "", how: "none" };
  const byId = db.formulators.find((f) => f.id === s);
  if (byId) return { id: byId.id, how: "id" };
  const name = s.split(",")[0].trim();
  const lower = name.toLowerCase();
  const byName = db.formulators.find((f) => String(f.name || "").trim().toLowerCase() === lower);
  if (byName) return { id: byName.id, how: "name" };
  const n = norm(name);
  const byNorm = db.formulators.find((f) => norm(f.name) === n);
  if (byNorm) return { id: byNorm.id, how: "norm" };
  return { id: "", how: "none" };
}

/* The doc "Kode" is the Formula Code. Prompts may emit it as formulaCode,
   kodeFormula, ffs or code - accept any so the user's n8n naming never breaks import. */
function codeOf(f: Loose): string {
  return str(f.formulaCode || f.kodeFormula || f.ffs || f.code);
}

function parseDosageForm(raw: unknown, warnings: string[]): string {
  const s = str(raw);
  if (!s) return "";
  const byCode = Engine.DOSAGE_FORMS.find(([c]) => c.toLowerCase() === s.toLowerCase());
  if (byCode) return byCode[0];
  const n = norm(s);
  const byLabel = Engine.DOSAGE_FORMS.find(([, l]) => l.toLowerCase() === s.toLowerCase() || norm(l) === n);
  if (byLabel) return byLabel[0];
  warnings.push("Dosage form '" + s + "' not recognized - pick it manually");
  return "";
}

function warningsOf(p: Loose): string[] {
  return arr(p.warnings).map((w) => String(w));
}

function ffsWarning(raw: unknown, hit: Formula | null, warnings: string[]) {
  if (!hit) {
    warnings.push(str(raw)
      ? "Formula '" + str(raw) + "' not found in Master Formula - pick it manually"
      : "Formula Code not found in the document - pick it manually");
  }
}

/* Field-missing warnings are owned by the n8n Normalize node;
   this function only adds master-match warnings, so the two
   sides never duplicate a message. */
export function mapToFormulaDraft(payload: unknown, db: OcrDb): DraftResult<Formula> {
  const p = rec(payload);
  const f = rec(p.formula);
  const warnings = warningsOf(p);
  const rawDosage = f.dosageForm ?? f.dosage_form ?? f.form ?? f.sediaan;
  const draft: Formula = {
    id: codeOf(f),
    kategori: str(f.kategori),
    dosageForm: parseDosageForm(rawDosage, warnings),
    customerId: "", urutan: 0,
    formulatorId: "",
    bj: 1, phMin: "", phMax: "",
    viscosity: "", stabTk: "-", stabTkul: "-", stabT50: "-", stabTm: "-",
    productName: str(f.productName),
    variant: str(f.variant),
    pdrNo: str(f.pdrNo || f.pdr),
    specialHandling: arr(f.specialHandling).map((raw) => {
      const s = rec(raw);
      return { material: str(s.material), handling: str(s.handling || s.note) };
    }).filter((s) => s.material || s.handling),
    note: str(f.note),
    lines: [],
  };
  const rawCust = str(f.customer);
  const mc = matchCustomer(rawCust, db);
  draft.customerId = mc.id;
  if (!mc.id) {
    warnings.push(rawCust
      ? "Customer '" + rawCust + "' not found in master - pick it manually"
      : "Customer not found in the document - pick it manually");
  }
  const rawFormulator = str(f.formulator ?? f.dibuatOleh ?? f.formulatorName);
  const mf = matchFormulator(rawFormulator, db);
  draft.formulatorId = mf.id;
  if (rawFormulator && !mf.id) {
    warnings.push("Formulator '" + rawFormulator + "' not found in master - pick it manually");
  }
  arr(f.lines).forEach((raw, i) => {
    const ln = rec(raw);
    const name = str(ln.materialName);
    const code = str(ln.materialCode);
    if (!name && !code) return;
    let mm = matchMaterial(code, db);
    if (!mm.code && name) mm = matchMaterial(name, db);
    let note = str(ln.note);
    const pct = num(ln.pct);
    if (!mm.code) {
      warnings.push("Material '" + (name || code) + "' (line " + (i + 1) + ") not found in master - pick it manually");
      note = (note ? note + " " : "") + "[unmatched: " + (name || code) + "]";
    }
    draft.lines.push({ materialCode: mm.code, pct: pct == null ? 0 : pct, note });
  });
  const sum = draft.lines.reduce((s, l) => s + (Number(l.pct) || 0), 0);
  if (draft.lines.length && Math.abs(sum - 100) >= 0.01) {
    warnings.push("Composition ratios sum to " + sum.toFixed(3) + "% - should be 100%");
  }
  const existing = draft.id && db.formulas ? db.formulas.find((x) => x.id === draft.id) ?? null : null;
  return { draft, warnings, existing };
}

function parseSpecs(raw: unknown): SpecRow[] {
  const out: SpecRow[] = [];
  arr(raw).forEach((rawRow) => {
    const s = rec(rawRow);
    const parameter = str(s.parameter || s.param || s.name);
    const std = str(s.std || s.standard || s.spec || s.value);
    const method = str(s.method || s.instrument);
    if (parameter || std || method) out.push({ parameter, std, method });
  });
  return out;
}

export function mapToLabDraft(payload: unknown, db: OcrDb): DraftResult<FormulaLab> {
  const p = rec(payload);
  const f = rec(p.lab ?? p.specification);
  const warnings = warningsOf(p);
  const code = codeOf(f);
  const hit = matchFormula(code, db);
  ffsWarning(code, hit, warnings);
  const draft = emptyLab(hit ? hit.id : code);
  draft.specs = parseSpecs(f.specs || f.specifications);
  draft.expiry = str(f.expiry || f.shelfLife);
  draft.sprRef = str(f.sprRef || f.spr);
  draft.storageTemp = str(f.storageTemp || f.storage);
  draft.note = str(f.note);
  draft.status = "Draft";
  const existing = draft.id && db.formulaLab ? db.formulaLab.find((x) => x.id === draft.id) ?? null : null;
  return { draft, warnings, existing };
}

export function mapToStabDraft(payload: unknown, db: OcrDb): DraftResult<FormulaStab> {
  const p = rec(payload);
  const f = rec(p.stability ?? p.testResult);
  const warnings = warningsOf(p);
  const code = codeOf(f);
  const hit = matchFormula(code, db);
  ffsWarning(code, hit, warnings);
  const obs: ObsRow[] = [];
  arr(f.obs).forEach((raw) => {
    const o = rec(raw);
    const cond = str(o.cond).toUpperCase();
    if (!STAB_CONDS.includes(cond)) {
      if (str(o.cond)) warnings.push("Unknown stability condition '" + str(o.cond) + "' - ignored");
      return;
    }
    obs.push({ cond, status: stab(o.status), note: str(o.note), week: num(o.week) || 0 });
  });
  const draft = emptyStab(hit ? hit.id : code);
  draft.startDate = str(f.startDate);
  draft.protocol = str(f.protocol);
  draft.weeksTotal = num(f.weeksTotal) || 0;
  draft.weeksObserved = num(f.weeksObserved) || 0;
  draft.obs = obs;
  draft.panelRef = str(f.panelRef || f.panel);
  draft.microRef = str(f.microRef || f.micro);
  draft.compatRef = str(f.compatRef || f.compat);
  draft.stabRef = str(f.stabRef || f.stabilityRef);
  draft.note = str(f.note);
  draft.status = "Draft";
  const existing = draft.id && db.formulaStab ? db.formulaStab.find((x) => x.id === draft.id) ?? null : null;
  return { draft, warnings, existing };
}

function matchMixer(raw: unknown, db: OcrDb): Mixer | null {
  const s = str(raw);
  if (!s || !db.mixers) return null;
  return db.mixers.find((m) => m.id === s)
    ?? db.mixers.find((m) => String(m.name || "").trim().toLowerCase() === s.toLowerCase())
    ?? null;
}

function parseEquipment(raw: unknown): string[] {
  return arr(raw)
    .map((e) => (typeof e === "string" ? str(e) : str(rec(e).name || rec(e).equipment)))
    .filter(Boolean);
}

/* One machine / batch-size param-set. Expected prompt keys: machine (name or
   id), batchLabel, suhu, homogenizer, disperser, mixer (Hz), scraper, time,
   timeType. The machine is matched to the mixer catalogue; an unmatched name
   becomes blank + a warning, never an invented id. */
function parseParamSet(raw: unknown, db: OcrDb, warnings: string[]): MixerParam {
  const ps = rec(raw);
  const rawMachine = str(ps.machine || ps.mixerId || ps.mixerName);
  const m = matchMixer(rawMachine, db);
  if (rawMachine && !m) warnings.push("Machine '" + rawMachine + "' not found in catalogue - pick it manually");
  const tt = str(ps.timeType);
  return {
    mixerId: m ? m.id : "", batchLabel: str(ps.batchLabel || ps.batch || ps.batchSize),
    suhu: str(ps.suhu || ps.temp), homogenizer: str(ps.homogenizer), disperser: str(ps.disperser),
    mixer: str(ps.mixerSpeed || ps.mixerHz || ps.mixer), scraper: str(ps.scraper),
    time: str(ps.time || ps.minutes),
    timeType: ["Pengadukan", "Mixing", "Pendinginan"].includes(tt) ? tt : "Pengadukan",
  };
}

function parsePhases(raw: unknown, db: OcrDb, warnings: string[]): MachinePhase[] {
  const phases: MachinePhase[] = [];
  arr(raw).forEach((rawPhase) => {
    const p = rec(rawPhase);
    const name = str(p.name);
    const steps: MachineStep[] = [];
    const rawSteps = arr(p.steps);
    if (rawSteps.length) {
      rawSteps.forEach((rawStep) => {
        const st = rec(rawStep);
        const mats = Array.isArray(st.materials)
          ? st.materials.map((x) => str(x)).filter(Boolean)
          : str(st.materials).split(",").map((x) => x.trim()).filter(Boolean);
        let params: MixerParam[] = arr(st.params).map((ps) => parseParamSet(ps, db, warnings));
        if (!params.length) params = [parseParamSet(st, db, warnings)];
        steps.push({
          materials: mats, instruction: str(st.instruction || st.note), vessel: str(st.vessel),
          ccp: !!st.ccp, ccpNote: str(st.ccpNote), outputLabel: str(st.outputLabel || st.output), params,
        });
      });
    } else if (name || str(p.temp) || str(p.rpm) || p.minutes != null || str(p.note)) {
      /* Legacy flat phase -> one step. The ambiguous rpm is kept in the
         instruction text so no extracted value is silently lost. */
      let instr = str(p.note);
      if (str(p.rpm)) instr = (instr ? instr + " " : "") + "[speed: " + str(p.rpm) + " rpm]";
      steps.push({
        materials: [], instruction: instr, vessel: str(p.vessel), ccp: false, ccpNote: "", outputLabel: "",
        params: [parseParamSet({ suhu: str(p.temp), time: str(p.minutes), machine: str(p.mixer) }, db, warnings)],
      });
    }
    if (name || steps.length) phases.push({ name, steps });
  });
  return phases;
}

export function mapToMachineDraft(payload: unknown, db: OcrDb): DraftResult<FormulaMachine> {
  const p = rec(payload);
  const f = rec(p.machine);
  const warnings = warningsOf(p);
  const code = codeOf(f);
  const hit = matchFormula(code, db);
  ffsWarning(code, hit, warnings);
  const rawMixer = str(f.mixer);
  const mixer = matchMixer(rawMixer, db);
  if (rawMixer && !mixer) warnings.push("Mixer '" + rawMixer + "' not found in catalogue - pick it manually");
  const draft = emptyMachine(hit ? hit.id : code);
  draft.mixerId = mixer ? mixer.id : "";
  draft.mixerName = mixer ? mixer.name : rawMixer;
  draft.vessel = str(f.vessel);
  draft.equipment = parseEquipment(f.equipment);
  draft.phases = parsePhases(f.phases, db, warnings);
  draft.vacuum = str(f.vacuum);
  draft.note = str(f.note);
  draft.status = "Draft";
  const existing = draft.id && db.formulaMachine ? db.formulaMachine.find((x) => x.id === draft.id) ?? null : null;
  return { draft, warnings, existing };
}
