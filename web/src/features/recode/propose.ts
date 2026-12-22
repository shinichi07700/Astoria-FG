import { Engine } from "../../lib/engine";
import { sortFgRecentCompare } from "../../lib/store/createStore";
import type { Db, Fg } from "../../lib/store/types";

export interface RecodeState {
  brand: string;
  formulaId: string;
  packagingId: string;
  seq: number;
  size: string;
  app?: string;
  form?: string;
  netto?: number;
  rev?: number;
}

export function waktuVal(s: string): number {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?/.exec(String(s ?? "").trim());
  if (!m) return 0;
  return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0)).getTime();
}

/* Legacy rows still carry the old formula|packaging id and have no 13-char segments. */
export function legacyRows(db: Db): Fg[] {
  return db.fgs
    .filter((f) => f.id.includes("|") && !(f.brandId && f.seq))
    .sort((a, b) => sortFgRecentCompare(b, a)); /* oldest first */
}

export function proposeRecode(db: Db, state: RecodeState): RecodeState {
  const fo = db.formulas.find((x) => x.id === state.formulaId);
  const pa = db.packagings.find((x) => x.id === state.packagingId);
  const app = fo ? Engine.appOf(fo.kategori) : "";
  const form = fo ? (fo.dosageForm || "") : "";
  const netto = pa ? Number(pa.volumeMl) || 0 : 0;
  const rev = pa ? Number(pa.revisi) || 1 : 0;
  const seq = state.brand && app && form
    ? Engine.seqFor(db.fgs, state.brand, app, form, state.formulaId)
    : 0;
  const size = seq ? Engine.sizeFor(db.fgs, state.brand, app, form, seq, netto) : "";
  return { ...state, app, form, netto, rev, seq, size };
}

export function recodeError(db: Db, state: RecodeState): string | null {
  const fo = db.formulas.find((x) => x.id === state.formulaId);
  const pa = db.packagings.find((x) => x.id === state.packagingId);
  if (!state.brand || !db.brands.some((b) => b.id === state.brand)) return "Pick a brand";
  if (!fo) return "Pick the formula master";
  if (!Engine.appOf(fo.kategori) || !fo.dosageForm) return "Formula needs category + dosage form first";
  if (!pa) return "Pick the Packaging Code master";
  if (!state.seq || state.seq > 999 || !/^[A-Z]$/.test(state.size)) return "Seq/size invalid";
  const rev = Number(pa.revisi) || 1;
  const code = Engine.skuCode({
    brand: state.brand, app: Engine.appOf(fo.kategori), form: fo.dosageForm,
    seq: state.seq, size: state.size, rev,
  });
  if (!Engine.validSkuCode(code)) return "Invalid code " + code;
  if (db.fgs.some((f) => f.id === code)) return "Code already issued: " + code;
  return null;
}
