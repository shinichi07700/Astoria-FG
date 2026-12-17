import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeDb } from "../../src/lib/store/createStore";
import { seed } from "../../src/lib/store/seed";
import type { Db, Fg } from "../../src/lib/store/types";
import { TABLES } from "../../src/lib/sync/tables";
import { mergeFreshFgs, saveNewFg } from "../../src/features/fg/fgCloud";

const fgTable = TABLES.find((t) => t.name === "fg_master")!;

function blankFg(): Fg {
  return {
    id: "", ffs: "", fps: "", deskripsi: "", brandId: "", formulaId: "", packagingId: "",
    app: "", form: "", seq: 0, sizeLetter: "", nettoMl: 0, rev: 0, legacyCode: "",
    kodeNA: "", tglExpire: "", discontinue: false, diubahOleh: "", waktuUpdate: "",
    kodeFG: "", status: "",
  };
}

function toCloudRow(f: Fg): Record<string, unknown> {
  return fgTable.toRow(f as unknown as Record<string, unknown>);
}

function fakeClient(state: { cloud: Fg[]; failFirstInsertWith?: string }) {
  const inserts: Record<string, unknown>[] = [];
  const client = {
    from: () => ({
      select: async () => ({ data: state.cloud.map(toCloudRow), error: null }),
      insert: async (row: Record<string, unknown>) => {
        inserts.push(row);
        if (state.failFirstInsertWith) {
          const code = state.failFirstInsertWith;
          state.failFirstInsertWith = undefined;
          return { error: { code, message: "duplicate key value violates unique constraint" } };
        }
        return { error: null };
      },
    }),
  } as unknown as SupabaseClient;
  return { client, inserts };
}

function withNewFormula(): { db: Db; draft: Fg } {
  const db = normalizeDb(seed());
  db.formulas.push({
    ...db.formulas[0], id: "NEW-F", kategori: "Skincare", dosageForm: "LQ",
  });
  const draft: Fg = {
    ...blankFg(), deskripsi: "New Serum", brandId: "MSL", formulaId: "NEW-F", packagingId: "100200100",
  };
  return { db, draft };
}

function cloudRow(patch: Partial<Fg>): Fg {
  const base = normalizeDb(seed()).fgs[0];
  return {
    ...base, id: patch.kodeFG ?? base.id, ...patch,
  };
}

describe("mergeFreshFgs", () => {
  const local = [
    cloudRow({ id: "LOCAL", kodeFG: "LOCAL", deskripsi: "local" }),
    cloudRow({ id: "A", kodeFG: "A", deskripsi: "local-A" }),
  ];

  it("prefers cloud rows over stale local copies", () => {
    const cloud = [cloudRow({ id: "LOCAL", kodeFG: "LOCAL", deskripsi: "cloud" })];
    const rows = mergeFreshFgs(local, cloud, []);
    expect(rows.find((f) => f.id === "LOCAL")?.deskripsi).toBe("cloud");
  });

  it("layers pending upserts and deletes", () => {
    const cloud = [
      cloudRow({ id: "A", kodeFG: "A", deskripsi: "cloud-A" }),
      cloudRow({ id: "B", kodeFG: "B", deskripsi: "cloud-B" }),
    ];
    const rows = mergeFreshFgs(
      local,
      cloud,
      [
        { table: "fg_master", key: "A", op: "upsert" },
        { table: "fg_master", key: "B", op: "delete" },
      ],
    );
    expect(rows.find((f) => f.id === "A")?.deskripsi).toBe("local-A");
    expect(rows.some((f) => f.id === "B")).toBe(false);
    expect(rows.some((f) => f.id === "LOCAL")).toBe(true);
  });
});

describe("saveNewFg", () => {
  it("auto-adopts the next sequence when a concurrent SKU took the previewed one", async () => {
    const { db, draft } = withNewFormula();
    const taken = cloudRow({
      id: "MSLSKLQ002A01", kodeFG: "MSLSKLQ002A01",
      brandId: "MSL", app: "SK", form: "LQ", formulaId: "OTHER-F", seq: 2, sizeLetter: "A", rev: 1,
    });
    const state = { cloud: [...db.fgs, taken] };
    const { client, inserts } = fakeClient(state);

    const res = await saveNewFg({ client, db, draft, local: db.fgs, pending: [] });
    expect(res.kind).toBe("saved");
    if (res.kind !== "saved") return;
    expect(res.refreshed).toBe(true);
    expect(res.rec.kodeFG).toBe("MSLSKLQ003A01");
    expect(res.rec.seq).toBe(3);
    expect(inserts).toHaveLength(1);
    expect(inserts[0].kode_fg).toBe("MSLSKLQ003A01");
  });

  it("reports duplicate when the same product already exists in cloud", async () => {
    const { db, draft } = withNewFormula();
    const same = cloudRow({
      id: "MSLSKLQ002A01", kodeFG: "MSLSKLQ002A01",
      brandId: "MSL", app: "SK", form: "LQ", formulaId: "NEW-F", seq: 2, sizeLetter: "A", rev: 1,
    });
    const { client, inserts } = fakeClient({ cloud: [...db.fgs, same] });

    const res = await saveNewFg({ client, db, draft, local: db.fgs, pending: [] });
    expect(res).toEqual({ kind: "duplicate", kode: "MSLSKLQ002A01" });
    expect(inserts).toHaveLength(0);
  });

  it("retries after a 23505 insert conflict and re-derives from the fresh set", async () => {
    const { db, draft } = withNewFormula();
    const racer = cloudRow({
      id: "MSLSKLQ002A01", kodeFG: "MSLSKLQ002A01",
      brandId: "MSL", app: "SK", form: "LQ", formulaId: "OTHER-F", seq: 2, sizeLetter: "A", rev: 1,
    });
    let selectCalls = 0;
    const inserts: Record<string, unknown>[] = [];
    const client = {
      from: () => ({
        select: async () => {
          selectCalls += 1;
          const cloud = selectCalls === 1 ? [...db.fgs] : [...db.fgs, racer];
          return { data: cloud.map(toCloudRow), error: null };
        },
        insert: async (row: Record<string, unknown>) => {
          inserts.push(row);
          if (selectCalls === 1) return { error: { code: "23505", message: "duplicate key value violates unique constraint" } };
          return { error: null };
        },
      }),
    } as unknown as SupabaseClient;

    const res = await saveNewFg({ client, db, draft, local: db.fgs, pending: [] });
    expect(res.kind).toBe("saved");
    if (res.kind !== "saved") return;
    expect(res.rec.kodeFG).toBe("MSLSKLQ003A01");
    expect(res.refreshed).toBe(true);
    expect(inserts.map((r) => r.kode_fg)).toEqual(["MSLSKLQ002A01", "MSLSKLQ003A01"]);
  });

  it("falls back to local derivation when offline", async () => {
    const { db, draft } = withNewFormula();
    const res = await saveNewFg({ client: null, db, draft, local: db.fgs, pending: [] });
    expect(res.kind).toBe("saved");
    if (res.kind !== "saved") return;
    expect(res.refreshed).toBe(false);
    expect(res.rec.kodeFG).toBe("MSLSKLQ002A01");
  });

  it("allows a new size at the same brand/category/form/seq (kode differs by size letter)", async () => {
    const db = normalizeDb(seed());
    db.packagings.push({ ...db.packagings[0], id: "NEW-50", volumeMl: 50, revisi: 1 });
    const draft: Fg = {
      ...blankFg(), deskripsi: "Toner 50", brandId: "MSL", formulaId: "TO01MR03", packagingId: "NEW-50",
    };
    const { client, inserts } = fakeClient({ cloud: [...db.fgs] });
    const res = await saveNewFg({ client, db, draft, local: db.fgs, pending: [] });
    expect(res.kind).toBe("saved");
    if (res.kind !== "saved") return;
    expect(res.rec).toMatchObject({ seq: 1, sizeLetter: "B", kodeFG: "MSLSKLQ001B01" });
    expect(inserts[0].kode_fg).toBe("MSLSKLQ001B01");
  });

  it("blocks sequence overflow before saving", async () => {
    const { db, draft } = withNewFormula();
    const full = cloudRow({
      id: "MSLSKLQ999A01", kodeFG: "MSLSKLQ999A01",
      brandId: "MSL", app: "SK", form: "LQ", formulaId: "OTHER-F", seq: 999, sizeLetter: "A", rev: 1,
    });
    const { client, inserts } = fakeClient({ cloud: [...db.fgs, full] });
    const res = await saveNewFg({ client, db, draft, local: db.fgs, pending: [] });
    expect(res).toEqual({ kind: "overflow", overflow: "seq" });
    expect(inserts).toHaveLength(0);
  });
});
