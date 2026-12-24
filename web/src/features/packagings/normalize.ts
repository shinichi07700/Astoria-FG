import type { Packaging, PackagingVariant, PrintPosition } from "../../lib/store/types";

export function parseRevisi(v: unknown, fallback = 0): number {
  if (v === null || v === undefined || v === "") return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

export function normalizeVariants(raw: unknown): PackagingVariant[] {
  if (!Array.isArray(raw)) return [];
  const out: PackagingVariant[] = [];
  for (const item of raw) {
    if (typeof item === "string") {
      const name = item.trim();
      if (name) out.push({ name, na: "" });
    } else if (item && typeof item === "object") {
      const rec = item as Record<string, unknown>;
      const name = typeof rec.name === "string" ? rec.name.trim() : "";
      const na = typeof rec.na === "string" ? rec.na.trim() : "";
      if (name || na) out.push({ name, na });
    }
  }
  return out;
}

export function normalizePrintPositions(raw: unknown): PrintPosition[] {
  if (!Array.isArray(raw)) return [];
  const out: PrintPosition[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === "string" && rec.id.trim() ? rec.id.trim() : `pp-${out.length + 1}`;
    const storagePath = typeof rec.storagePath === "string" ? rec.storagePath.trim() : "";
    out.push({
      id,
      caption: typeof rec.caption === "string" ? rec.caption : "",
      variant: typeof rec.variant === "string" ? rec.variant : "",
      storagePath,
      fileName: typeof rec.fileName === "string" ? rec.fileName : "",
      contentType: typeof rec.contentType === "string" ? rec.contentType : "",
      sizeBytes: Number.isFinite(Number(rec.sizeBytes)) ? Number(rec.sizeBytes) : 0,
    });
  }
  return out;
}

export function normalizePackaging(raw: Partial<Packaging>): Packaging {
  const legacy = raw as Partial<Packaging> & { fillMin?: number; fillMax?: number };
  let volumeMl = legacy.volumeMl;
  let fillTolPct = legacy.fillTolPct;
  if (volumeMl == null) {
    const lo = Number(legacy.fillMin) || 0;
    const hi = Number(legacy.fillMax) || 0;
    volumeMl = lo;
    fillTolPct = lo > 0 && hi > lo ? Math.round(((hi - lo) / lo) * 10000) / 100 : 0;
  }
  return {
    id: String(raw.id ?? ""),
    customerId: String(raw.customerId ?? ""),
    urutanVarian: Number(raw.urutanVarian) || 0,
    productName: String(raw.productName ?? ""),
    volumeMl: Number(volumeMl) || 0,
    fillTolPct: Number(fillTolPct ?? 0) || 0,
    revisi: parseRevisi(raw.revisi, 0),
    inkjetSyntax: String(raw.inkjetSyntax ?? ""),
    note: String(raw.note ?? ""),
    variants: normalizeVariants(raw.variants),
    container: Array.isArray(raw.container) ? raw.container.map((s) => String(s ?? "")).filter(Boolean) : [],
    machines: Array.isArray(raw.machines) ? raw.machines.map((s) => String(s ?? "")).filter(Boolean) : [],
    steps: Array.isArray(raw.steps)
      ? raw.steps.map((s) => ({ step: String(s?.step ?? ""), param: String(s?.param ?? "") }))
      : [],
    storageTemp: String(raw.storageTemp ?? ""),
    mboxQty: Number(raw.mboxQty) || 0,
    fillMinMl: raw.fillMinMl == null ? null : Number(raw.fillMinMl),
    fillMaxMl: raw.fillMaxMl == null ? null : Number(raw.fillMaxMl),
    lines: Array.isArray(raw.lines)
      ? raw.lines.map((l) => ({
        materialCode: String(l?.materialCode ?? ""),
        qty: Number(l?.qty) || 0,
        supportedBy: l?.supportedBy === "Astoria" ? "Astoria" : "Customer",
        note: String(l?.note ?? ""),
      }))
      : [],
    fpsDocNo: String(raw.fpsDocNo ?? ""),
    docDate: String(raw.docDate ?? ""),
    bulkStatus: String(raw.bulkStatus ?? ""),
    sourceDocName: String(raw.sourceDocName ?? ""),
    printPositions: normalizePrintPositions(raw.printPositions),
  };
}
