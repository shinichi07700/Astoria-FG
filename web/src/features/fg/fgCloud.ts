import type { SupabaseClient } from "@supabase/supabase-js";
import { Engine } from "../../lib/engine";
import type { Db, Fg } from "../../lib/store/types";
import type { Mark } from "../../lib/sync/engine";
import { TABLES } from "../../lib/sync/tables";
import { deriveSku, type DerivedSku } from "./derive";

const fgTable = TABLES.find((t) => t.name === "fg_master")!;

/* Fresh cloud rows take precedence; unsynced local rows are layered back in. */
export function mergeFreshFgs(local: Fg[], cloud: Fg[], pending: Mark[]): Fg[] {
  const marks = pending.filter((m) => m.table === "fg_master");
  const deleted = new Set(marks.filter((m) => m.op === "delete").map((m) => m.key));
  const replaced = new Set(marks.filter((m) => m.op === "upsert").map((m) => m.key));
  const localById = new Map(local.map((f) => [f.id, f]));
  const out: Fg[] = [];
  const seen = new Set<string>();
  for (const f of cloud) {
    if (deleted.has(f.id)) continue;
    const own = localById.get(f.id);
    out.push(replaced.has(f.id) && own ? own : f);
    seen.add(f.id);
  }
  for (const f of local) {
    if (seen.has(f.id) || deleted.has(f.id)) continue;
    out.push(f);
  }
  return out;
}

async function fetchCloudFgs(client: SupabaseClient): Promise<Fg[]> {
  const { data, error } = await client.from("fg_master").select("*");
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => fgTable.fromRow(r as Record<string, unknown>) as unknown as Fg);
}

export function finishNewFg(db: Db, draft: Fg, d: DerivedSku): Fg {
  const rec: Fg = {
    ...draft, ffs: draft.formulaId, fps: draft.packagingId,
    app: d.app, form: d.form, seq: d.seq, sizeLetter: d.sizeLetter,
    nettoMl: d.nettoMl, rev: d.rev, kodeFG: d.kode, id: d.kode,
  };
  rec.status = Engine.evaluateStatus(rec.formulaId || rec.ffs, rec.packagingId || rec.fps, rec.kodeNA, rec.tglExpire, rec.discontinue);
  rec.diubahOleh = db.meta.user.email || db.meta.user.name;
  rec.waktuUpdate = Engine.nowWIB();
  return rec;
}

export type SaveNewFgOutcome =
  | { kind: "saved"; rec: Fg; derived: DerivedSku; refreshed: boolean }
  | { kind: "overflow"; overflow: "seq" | "size" }
  | { kind: "duplicate"; kode: string }
  | { kind: "conflict" };

/* New SKUs are inserted synchronously so the DB unique index on kode_fg rejects
   a concurrent duplicate; on 23505 we re-read cloud rows and re-derive (auto-adopting
   the next free seq / size letter). Same product created twice surfaces as duplicate. */
export async function saveNewFg(opts: {
  client: SupabaseClient | null;
  db: Db;
  draft: Fg;
  local: Fg[];
  pending: Mark[];
  attempts?: number;
}): Promise<SaveNewFgOutcome> {
  const { client, db, draft, local, pending } = opts;
  const localDerived = deriveSku(db, draft);
  if (localDerived.overflow) return { kind: "overflow", overflow: localDerived.overflow };

  const localSave = (): SaveNewFgOutcome => ({
    kind: "saved", rec: finishNewFg(db, draft, localDerived), derived: localDerived, refreshed: false,
  });
  if (!client) return localSave();

  const attempts = opts.attempts ?? 3;
  for (let i = 0; i < attempts; i++) {
    let cloud: Fg[];
    try { cloud = await fetchCloudFgs(client); } catch { return localSave(); }
    const rows = mergeFreshFgs(local, cloud, pending);
    const d = deriveSku(db, draft, rows);
    if (d.overflow) return { kind: "overflow", overflow: d.overflow };
    const rec = finishNewFg(db, draft, d);
    if (rows.some((f) => f.id === rec.id)) {
      return { kind: "duplicate", kode: rec.id };
    }
    const { error } = await client.from("fg_master").insert(fgTable.toRow(rec as unknown as Record<string, unknown>) as never);
    if (!error) return { kind: "saved", rec, derived: d, refreshed: d.kode !== localDerived.kode };
    if (error.code !== "23505") return localSave();
  }
  return { kind: "conflict" };
}
