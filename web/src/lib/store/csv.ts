import { Engine } from "../engine";
import type { Db } from "./types";

export function crosswalkRows(db: Db): string[][] {
  const rows: string[][] = [["Legacy Code", "New SKU Code", "Product Description"]];
  db.fgs.slice().sort((a, b) => a.kodeFG.localeCompare(b.kodeFG) || a.deskripsi.localeCompare(b.deskripsi))
    .forEach((f) => { if (f.legacyCode) rows.push([f.legacyCode, f.kodeFG, f.deskripsi]); });
  return rows;
}

export function masterCsvRows(db: Db): (string | number)[][] {
  const rows: (string | number)[][] = [["F/G Product Code", "Legacy Code", "Product Description", "F/G Status", "Brand",
    "App", "Form", "Seq", "Size", "Netto mL", "Rev", "Formula Code", "Packaging Code",
    "NA Code", "NA Expiry Date", "Discontinue / Revision Flag", "Modified By", "Updated At"]];
  db.fgs.slice().sort((a, b) => a.kodeFG.localeCompare(b.kodeFG) || a.deskripsi.localeCompare(b.deskripsi))
    .forEach((f) => {
      rows.push([f.kodeFG, f.legacyCode || "", f.deskripsi, f.status, f.brandId || "",
        f.app || "", f.form || "", f.seq || "", f.sizeLetter || "", f.nettoMl || "", f.rev || "",
        f.formulaId || f.ffs, f.packagingId || f.fps, f.kodeNA, f.tglExpire,
        f.discontinue ? "TRUE" : "FALSE", f.diubahOleh, f.waktuUpdate]);
    });
  return rows;
}

export function exportMasterCSV(db: Db): void {
  Engine.download(`master-fg-list-${Engine.todayISO()}.csv`, Engine.toCSV(masterCsvRows(db)), "text/csv;charset=utf-8");
}
export function exportCrosswalkCSV(db: Db): void {
  Engine.download(`fg-sku-crosswalk-${Engine.todayISO()}.csv`, Engine.toCSV(crosswalkRows(db)), "text/csv;charset=utf-8");
}
