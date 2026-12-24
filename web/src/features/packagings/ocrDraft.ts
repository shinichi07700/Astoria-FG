import { PACKAGING_CATEGORIES } from "../../lib/categories";
import type {
  Customer, Db, Material, Packaging, PackagingLine, PackagingVariant, PackStep,
} from "../../lib/store/types";
import { parseRevisi } from "./normalize";

export interface PackagingOcrDraftResult {
  draft: Partial<Packaging>;
  warnings: string[];
  fileName: string;
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const numOrNull = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

function normName(s: string): string {
  return s
    .toLowerCase()
    .replace(/^(pt|cv|ud|tbk)\.?\s+/i, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function matchCustomer(raw: string, customers: Customer[]): string {
  const q = raw.trim();
  if (!q) return "";
  const lower = q.toLowerCase();
  const exact = customers.find((c) => c.name.trim().toLowerCase() === lower || c.id.toLowerCase() === lower);
  if (exact) return exact.id;
  const nq = normName(q);
  if (!nq) return "";
  const stripped = customers.find((c) => normName(c.name) === nq);
  return stripped ? stripped.id : "";
}

function matchPackagingMaterial(
  rawCode: string,
  rawName: string,
  materials: Material[],
): string {
  const pkgMats = materials.filter((m) => PACKAGING_CATEGORIES.has(m.category));
  const code = rawCode.trim().toLowerCase();
  if (code) {
    const byCode = pkgMats.find((m) => m.code.trim().toLowerCase() === code);
    if (byCode) return byCode.code;
  }
  const name = rawName.trim().toLowerCase();
  if (name) {
    const byName = pkgMats.find((m) => m.name.trim().toLowerCase() === name);
    if (byName) return byName.code;
  }
  return "";
}

function parseSupportedBy(raw: string): "Astoria" | "Customer" {
  const s = raw.toLowerCase();
  return s.includes("astoria") || s.includes("internal") ? "Astoria" : "Customer";
}

function parseBulkStatus(raw: string): string {
  const s = raw.trim();
  if (!s) return "";
  const low = s.toLowerCase();
  if (low.includes("astoria")) return "Bulk dari Astoria";
  if (low.includes("customer") || low.includes("klien")) return "Bulk dari Customer";
  return s;
}

export function mapToPackagingDraft(
  payload: unknown,
  db: Pick<Db, "customers" | "materials">,
): PackagingOcrDraftResult {
  const first = Array.isArray(payload) ? payload[0] : payload;
  if (!isObj(first) || first.ok !== true || !isObj(first.packaging)) {
    throw new Error("OCR did not return a valid FPS packaging payload");
  }
  const p = first.packaging;
  const doc = isObj(first.document) ? first.document : {};
  const fileName = str(doc.fileName);
  const warnings: string[] = Array.isArray(first.warnings)
    ? first.warnings.filter((w): w is string => typeof w === "string" && w.trim().length > 0)
    : [];

  const code = str(p.code);
  if (!code) {
    warnings.push("8-digit Packaging Code (NO FG) was not printed on this FPS - enter it before saving");
  } else if (!/^\d{8}$/.test(code)) {
    warnings.push(`Imported Packaging Code "${code}" is not 8 digits - verify before saving`);
  }

  const rawCustomer = str(p.customer);
  const customerId = matchCustomer(rawCustomer, db.customers);
  if (rawCustomer && !customerId) {
    warnings.push(`Customer "${rawCustomer}" did not match Customer Master - select it manually`);
  }

  const revisiRaw = numOrNull(p.revisi);
  const revisi = revisiRaw !== null && revisiRaw >= 0 && revisiRaw <= 99 ? parseRevisi(revisiRaw, 0) : 0;
  if (revisiRaw === null) {
    warnings.push("Revision number was not found - defaulted to 0, verify before saving");
  }

  const volumeMl = numOrNull(p.volumeMl) ?? 0;
  if (!(volumeMl > 0)) {
    warnings.push("Netto volume (mL) was not found or is 0 - verify before saving");
  }

  const fillTolPct = numOrNull(p.fillTolPct) ?? 0;
  const fillMinMl = numOrNull(p.fillMinMl);
  const fillMaxMl = numOrNull(p.fillMaxMl);
  const mboxQty = Math.max(0, Math.round(numOrNull(p.mboxQty) ?? 0));

  const variants: PackagingVariant[] = [];
  if (Array.isArray(p.variants)) {
    for (const item of p.variants) {
      if (typeof item === "string") {
        const name = item.trim();
        if (name) variants.push({ name, na: "" });
      } else if (isObj(item)) {
        const name = str(item.name);
        const rawNa = str(item.na);
        const isPendingNa = /na\s*baru|pending|tba|^-+$|^n\/a$/i.test(rawNa);
        const na = isPendingNa ? "" : rawNa;
        if (name || na) {
          variants.push({ name, na });
          if (isPendingNa) warnings.push(`Variant "${name || "(unnamed)"}": BPOM NA marked "${rawNa}" - leave blank until issued`);
        }
      }
    }
  }

  const containerSet = new Set<string>();
  if (Array.isArray(p.container)) {
    for (const c of p.container) {
      const s = str(c);
      if (s) containerSet.add(s);
    }
  }

  const lines: PackagingLine[] = [];
  if (Array.isArray(p.lines)) {
    for (const [idx, item] of p.lines.entries()) {
      if (!isObj(item)) continue;
      const rawCode = str(item.materialCode);
      const rawName = str(item.name);
      const qty = numOrNull(item.qty) ?? 1;
      const supportedBy = parseSupportedBy(str(item.supportedBy));
      const specNote = str(item.note);
      if (item.isContainer === true && rawName) containerSet.add(rawName);
      const matched = matchPackagingMaterial(rawCode, rawName, db.materials);
      if (!matched) {
        const label = [rawCode, rawName].filter(Boolean).join(" — ") || `Row ${idx + 1}`;
        warnings.push(`Component "${label}" did not match Master Material - pick the material in Packaging composition`);
      }
      const noteParts = matched
        ? [specNote]
        : [[rawCode, rawName].filter(Boolean).join(" — "), specNote];
      const note = noteParts.filter(Boolean).join(" · ");
      lines.push({ materialCode: matched, qty, supportedBy, note });
    }
  }

  const machines: string[] = Array.isArray(p.machines)
    ? [...new Set(p.machines.map((m) => str(m)).filter(Boolean))]
    : [];

  const steps: PackStep[] = [];
  if (Array.isArray(p.steps)) {
    for (const item of p.steps) {
      if (!isObj(item)) continue;
      const step = str(item.step);
      const param = str(item.param);
      if (step || param) steps.push({ step, param });
    }
  }

  warnings.push("Upload cropped sticker/print placement images in the Print positions tab");

  const draft: Partial<Packaging> = {
    ...(code ? { id: code } : {}),
    customerId,
    fpsDocNo: str(p.fpsDocNo),
    docDate: str(p.docDate),
    productName: str(p.productName),
    volumeMl,
    revisi,
    fillTolPct,
    fillMinMl,
    fillMaxMl,
    storageTemp: str(p.storageTemp),
    mboxQty,
    inkjetSyntax: str(p.inkjetSyntax),
    bulkStatus: parseBulkStatus(str(p.bulkStatus)),
    note: str(p.note),
    sourceDocName: fileName,
    variants,
    container: [...containerSet],
    machines,
    steps,
    lines,
  };

  return { draft, warnings: [...new Set(warnings)], fileName };
}
