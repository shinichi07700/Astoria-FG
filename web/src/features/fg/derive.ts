import { Engine } from "../../lib/engine";
import type { Db, Fg } from "../../lib/store/types";

export interface DerivedSku {
  app: string; form: string; seq: number; sizeLetter: string;
  nettoMl: number; rev: number; kode: string;
  overflow: "seq" | "size" | null;
}

export function deriveSku(
  db: Db,
  draft: { brandId: string; formulaId: string; packagingId: string },
  rows: Fg[] = db.fgs,
): DerivedSku {
  const formula = db.formulas.find((f) => f.id === draft.formulaId);
  const pack = db.packagings.find((p) => p.id === draft.packagingId);
  const app = formula ? Engine.appOf(formula.kategori) : "";
  const form = formula?.dosageForm ?? "";
  const nettoMl = pack?.volumeMl ?? 0;
  const rev = pack?.revisi ?? 1;
  const seq = formula ? Engine.seqFor(rows, draft.brandId, app, form, formula.id) : 0;
  const sizeLetter = Engine.sizeFor(rows, draft.brandId, app, form, seq, nettoMl);
  const overflow = !formula ? null : seq === 0 ? "seq" : sizeLetter === "" ? "size" : null;
  return {
    app, form, seq, sizeLetter, nettoMl, rev,
    kode: Engine.skuCode({ brand: draft.brandId, app, form, seq, size: sizeLetter, rev }),
    overflow,
  };
}

export function overflowMessage(overflow: "seq" | "size"): string {
  return overflow === "seq"
    ? "Sequence overflow — max 999 for this brand/category/form"
    : "Size overflow — max 26 sizes for this sequence";
}
