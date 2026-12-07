import { Engine } from "../../lib/engine";
import type { Db } from "../../lib/store/types";

export interface DerivedSku {
  app: string; form: string; seq: number; sizeLetter: string;
  nettoMl: number; rev: number; kode: string;
}

export function deriveSku(db: Db, draft: { brandId: string; formulaId: string; packagingId: string }): DerivedSku {
  const formula = db.formulas.find((f) => f.id === draft.formulaId);
  const pack = db.packagings.find((p) => p.id === draft.packagingId);
  const app = formula ? Engine.appOf(formula.kategori) : "";
  const form = formula?.dosageForm ?? "";
  const nettoMl = pack?.volumeMl ?? 0;
  const rev = pack?.revisi ?? 1;
  const seq = formula ? Engine.seqFor(db.fgs, draft.brandId, app, form, formula.id) : 0;
  const sizeLetter = Engine.sizeFor(db.fgs, draft.brandId, app, form, seq, nettoMl);
  return {
    app, form, seq, sizeLetter, nettoMl, rev,
    kode: Engine.skuCode({ brand: draft.brandId, app, form, seq, size: sizeLetter, rev }),
  };
}
