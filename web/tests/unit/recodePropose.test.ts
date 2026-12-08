import { describe, expect, it } from "vitest";
import { seed } from "../../src/lib/store/seed";
import { Engine } from "../../src/lib/engine";
import type { Db } from "../../src/lib/store/types";
import {
  legacyRows, proposeRecode, recodeError, waktuVal, type RecodeState,
} from "../../src/features/recode/propose";

function fixture(): Db {
  const db = seed();
  const base = db.fgs[0];
  const legacy = (id: string, waktu: string) => ({
    ...base, id, kodeFG: id, brandId: "", formulaId: "", packagingId: "",
    app: "", form: "", seq: 0, sizeLetter: "", legacyCode: "", waktuUpdate: waktu,
  });
  db.fgs = [
    legacy("TO01MR03|100200100", "2026-01-02 10:00"),
    legacy("TO01MR03|100200101", "2026-01-01 08:00"),
    db.fgs[1],
  ];
  return db;
}

function state(over: Partial<RecodeState> = {}): RecodeState {
  return { brand: "MSL", formulaId: "TO01MR03", packagingId: "100200100", seq: 0, size: "", ...over };
}

describe("SKU recode proposal", () => {
  it("lists only legacy rows, oldest first", () => {
    const rows = legacyRows(fixture());
    expect(rows.map((f) => f.id)).toEqual(["TO01MR03|100200101", "TO01MR03|100200100"]);
  });

  it("parses non-padded WIB timestamps", () => {
    expect(waktuVal("2026-1-2 3:4").valueOf()).toBeGreaterThan(0);
    expect(waktuVal("2026-1-2 3:4")).toBeGreaterThan(waktuVal("2026-1-2 3:3"));
    expect(waktuVal("garbage")).toBe(0);
  });

  it("proposes the 13-char code from brand, formula and FPS", () => {
    const db = fixture();
    const p = proposeRecode(db, state());
    expect(p).toMatchObject({ app: "SK", form: "LQ", netto: 100, rev: 1, seq: 1, size: "A" });
    expect(Engine.skuCode({
      brand: p.brand, app: p.app, form: p.form, seq: p.seq, size: p.size, rev: p.rev,
    })).toBe("MSLSKLQ001A01");
    expect(recodeError(db, p)).toBeNull();
  });

  it("validates in the legacy order", () => {
    const db = fixture();
    expect(recodeError(db, proposeRecode(db, state({ brand: "" })))).toBe("Pick a brand");

    db.formulas = [...db.formulas, { ...db.formulas[0], id: "FFS-NOFORM", dosageForm: "" }];
    const noForm = proposeRecode(db, state({ formulaId: "FFS-NOFORM" }));
    expect(recodeError(db, noForm)).toBe("Formula needs category + dosage form first");

    const good = proposeRecode(db, state());
    expect(recodeError(db, { ...good, seq: 0 })).toBe("Seq/size invalid");
    expect(recodeError(db, { ...good, size: "!" })).toBe("Seq/size invalid");
  });

  it("refuses a code already issued to another F/G", () => {
    const db = fixture();
    db.fgs[2] = {
      ...db.fgs[2], id: "MSLSKLQ001A01", kodeFG: "MSLSKLQ001A01",
      brandId: "MSL", formulaId: "TO01MR03", packagingId: "100200100",
      app: "SK", form: "LQ", seq: 1, sizeLetter: "A",
    };
    const p = proposeRecode(db, state());
    expect(p.seq).toBe(1);
    expect(recodeError(db, p)).toBe("Code already issued: MSLSKLQ001A01");
  });
});
