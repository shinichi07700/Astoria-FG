import type { Fg } from "./store/types";

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

function wibParts(d?: Date) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  });
  const out: Record<string, string> = {};
  fmt.formatToParts(d ?? new Date()).forEach((p) => { out[p.type] = p.value; });
  return out;
}

function nowWIB(): string {
  const p = wibParts();
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}
function todayISO(): string {
  const p = wibParts();
  return `${p.year}-${p.month}-${p.day}`;
}
function parseDate(v: unknown): Date | null {
  if (!v && v !== 0) return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  const s = String(v).trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1]);
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : new Date(t);
}
function toISO(v: unknown): string {
  const d = parseDate(v);
  if (!d) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function romanMonth(dateStr?: string): string {
  const d = parseDate(dateStr || todayISO()) ?? new Date();
  return ROMAN[d.getMonth()];
}
function yearOf(dateStr?: string): number {
  return (parseDate(dateStr || todayISO()) ?? new Date()).getFullYear();
}

function kodeFG(ffs?: string, fps?: string): string {
  const a = String(ffs ?? "").trim();
  const b = String(fps ?? "").trim();
  if (a && b) return `${a}-${b}`;
  return a || b || "";
}

const APP_MAP: Record<string, string> = {
  "Eye Makeup": "EY", "Face Makeup": "FC", "Lip Makeup": "LP", "Skincare": "SK",
  "Cleansers & Makeup Removers": "CL", "Sun Care": "SN", "Body Care": "BD", "Hair Care": "HC",
};
const DOSAGE_FORMS: [string, string][] = [
  ["LQ", "Liquid"], ["CR", "Cream"], ["SS", "Semi-Solid"], ["LP", "Loose Powder"],
  ["CP", "Compact Powder"], ["LS", "Lipstick"], ["ST", "Stick"],
];
const SKU_RE = /^[A-Z]{3}(EY|FC|LP|SK|CL|SN|BD|HC)(LQ|CR|SS|LP|CP|LS|ST)(?!000)\d{3}[A-Z]\d{2}$/;

function appOf(kategori: string | undefined): string { return APP_MAP[kategori ?? ""] ?? ""; }
function pad(n: number | string, w: number): string { return String(n).padStart(w, "0"); }
function skuCode(s: { brand?: string; app?: string; form?: string; seq?: number; size?: string; rev?: number }): string {
  return `${s.brand ?? ""}${s.app ?? ""}${s.form ?? ""}${pad(s.seq ?? 0, 3)}${s.size ?? ""}${pad(s.rev ?? 0, 2)}`;
}
function validSkuCode(code: string): boolean { return SKU_RE.test(String(code ?? "")); }
function seqFor(rows: Fg[], brand: string, app: string, form: string, formulaId: string): number {
  const group = rows.filter((f) => f.brandId === brand && f.app === app && f.form === form && f.formulaId === formulaId && f.seq);
  if (group.length) return group[0].seq;
  let max = 0;
  rows.forEach((f) => {
    if (f.brandId === brand && f.app === app && f.form === form && f.seq > max) max = f.seq;
  });
  return max >= 999 ? 0 : max + 1;
}
function sizeFor(rows: Fg[], brand: string, app: string, form: string, seq: number, netto: number): string {
  let own = "";
  let max = 0;
  rows.forEach((f) => {
    if (f.brandId === brand && f.app === app && f.form === form && f.seq === seq && f.sizeLetter) {
      const c = f.sizeLetter.charCodeAt(0) - 64;
      if (c > max) max = c;
      if (Number(f.nettoMl) === Number(netto)) own = f.sizeLetter;
    }
  });
  if (own) return own;
  return max >= 26 ? "" : String.fromCharCode(65 + max);
}

function evaluateStatus(ffs?: string, fps?: string, kodeNA?: string, expireVal?: unknown, isDiscontinued?: boolean): string {
  const f = String(ffs ?? "").trim();
  const p = String(fps ?? "").trim();
  const na = String(kodeNA ?? "").trim();
  if (isDiscontinued === true) return "Non Aktif";
  if (!f && !p && !na && !expireVal) return "";
  if (!f || !p) return "Non Aktif";
  if (!na) return "Pending BPOM";
  const d = parseDate(expireVal);
  const today = parseDate(todayISO());
  return d && today && d < today ? "Non Aktif" : "Aktif";
}
function statusClass(status: string): string {
  if (status === "Aktif") return "aktif";
  if (status === "Non Aktif") return "nonaktif";
  if (status === "Pending BPOM") return "pending";
  return "none";
}

function fmtNum(n: number | null | undefined, dec = 4): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "";
  const r = Math.round(n * 10 ** dec) / 10 ** dec;
  return String(r);
}
function noBom(seq: number, noCustomer?: string, dateStr?: string): string {
  return `${pad(seq, 2)}/${noCustomer || "000"}/BoM/${romanMonth(dateStr)}/${yearOf(dateStr)}`;
}
function noRequest(type: string, seq: number, dateStr?: string): string {
  return `${type}/${romanMonth(dateStr)}/${yearOf(dateStr)}/${pad(seq, 3)}`;
}

export interface ExplodedLine {
  section: string; materialCode: string; name: string; unit: string; supportedBy: string;
  lossPct: number; perUnit: number; gross: number; onHand: number; stocked: boolean;
  mrQty: number; prQty: number;
}
function round4(n: number): number { return Math.round(n * 10000) / 10000; }
function explode(
  bom: { items?: { section: string; materialCode: string; qtyPerUnit: number; lossPct?: number; supportedBy?: string; unit?: string }[] },
  orderQty: number,
  matMap: Record<string, { code?: string; name?: string; unit?: string; stockQty?: number; stocked?: boolean }>,
): { lines: ExplodedLine[]; mrLines: ExplodedLine[]; prLines: ExplodedLine[] } {
  const lines: ExplodedLine[] = (bom.items ?? []).map((it) => {
    const m = matMap[it.materialCode] ?? { code: it.materialCode, name: `(unknown material ${it.materialCode})`, unit: it.unit, stockQty: 0, stocked: true };
    const loss = 1 + (Number(it.lossPct) || 0) / 100;
    const perUnit = Number(it.qtyPerUnit) || 0;
    const gross = perUnit * orderQty * loss;
    const onHand = Number(m.stockQty) || 0;
    const stocked = m.stocked !== false;
    const mrQty = stocked ? Math.min(gross, onHand) : 0;
    const prQty = stocked ? Math.max(0, gross - onHand) : gross;
    return {
      section: it.section, materialCode: it.materialCode, name: m.name ?? "", unit: it.unit || m.unit || "",
      supportedBy: it.supportedBy ?? "", lossPct: Number(it.lossPct) || 0, perUnit, gross, onHand, stocked,
      mrQty: round4(mrQty), prQty: round4(prQty),
    };
  });
  return { lines, mrLines: lines.filter((l) => l.mrQty > 0), prLines: lines.filter((l) => l.prQty > 0) };
}

function parseCSV(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let inQ = false;
  const s = String(text).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inQ) {
      if (c === "\"") {
        if (s[i + 1] === "\"") { cur += "\""; i++; } else inQ = false;
      } else cur += c;
    } else if (c === "\"") inQ = true;
    else if (c === ",") { row.push(cur); cur = ""; }
    else if (c === "\n") { row.push(cur); rows.push(row); row = []; cur = ""; }
    else cur += c;
  }
  if (cur !== "" || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((c) => String(c).trim() !== ""));
}
function toCSV(rows: (string | number)[][]): string {
  return rows.map((r) => r.map((c) => {
    const s = c === null || c === undefined ? "" : String(c);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, "\"\"")}"` : s;
  }).join(",")).join("\r\n");
}
function download(filename: string, text: string, mime = "text/plain;charset=utf-8"): void {
  const blob = new Blob([text], { type: mime });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 400);
}
function esc(s: unknown): string {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export const Engine = {
  nowWIB, todayISO, parseDate, toISO, romanMonth, yearOf,
  kodeFG, evaluateStatus, statusClass, APP_MAP, DOSAGE_FORMS, appOf, skuCode,
  validSkuCode, seqFor, sizeFor, fmtNum, pad, noBom, noRequest, explode, round4,
  parseCSV, toCSV, download, esc,
};
