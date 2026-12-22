import { normalizeDb } from "../store/createStore";
import { canonicalEntity } from "../rbac";
import type { Db } from "../store/types";
import type { Mark } from "./engine";
import { TABLES } from "./tables";
import type { SyncReader } from "./transport";

type Row = Record<string, unknown>;
export type Rows = Record<string, Row[]>;

export async function pullAllRows(read: SyncReader): Promise<Rows> {
  const rows: Rows = {};
  for (const table of TABLES) rows[table.name] = await read.selectAll(table.name);
  for (const table of TABLES) {
    for (const child of table.children ?? []) {
      rows[child.name] = await read.selectAll(child.name, { order: child.order });
    }
  }
  rows.audit_log = await read.selectAll("audit_log", { order: "id.desc", limit: 1000 });
  rows.meta_kv = await read.selectAll("meta_kv");
  return rows;
}

export function cloudIsEmpty(rows: Rows): boolean {
  return !(rows.fg_master?.length || rows.materials?.length || rows.boms?.length);
}

function overlay<T extends Row>(
  cloud: T[], local: T[], key: string, marks: Mark[],
): T[] {
  const out = cloud.slice();
  for (const m of marks) {
    const i = out.findIndex((r) => String(r[key]) === String(m.key));
    if (m.op === "delete") { if (i >= 0) out.splice(i, 1); continue; }
    const own = local.find((r) => String(r[key]) === String(m.key));
    if (!own) continue;
    if (i >= 0) out.splice(i, 1);
    out.unshift(own);
  }
  return out;
}

export function mergeCloud(input: {
  local: Db; rows: Rows; pending: Mark[]; auditQueue: number;
}): Db {
  const { local, rows, pending } = input;
  const raw = JSON.parse(JSON.stringify(local)) as Record<string, unknown>;
  for (const table of TABLES) {
    raw[table.store] = (rows[table.name] ?? []).map(table.fromRow);
  }
  const db = normalizeDb(raw as never);

  const bomTable = TABLES.find((t) => t.name === "boms");
  bomTable?.nest?.(db, rows);

  for (const table of TABLES) {
    const marks = pending.filter((m) => m.table === table.name);
    if (!marks.length) continue;
    const current = (db as unknown as Record<string, Row[]>)[table.store] ?? [];
    const localList = (local as unknown as Record<string, Row[]>)[table.store] ?? [];
    (db as unknown as Record<string, Row[]>)[table.store] = overlay(current, localList, table.key, marks);
  }

  const cloudAudit = (rows.audit_log ?? []).map((a) => ({
    ts: String(a.ts ?? ""), user: String(a.user_name ?? ""), role: String(a.role ?? ""),
    action: String(a.action ?? ""), entity: canonicalEntity(String(a.entity ?? "")), detail: String(a.detail ?? ""),
  }));
  db.audit = local.audit.slice(0, input.auditQueue).concat(cloudAudit).slice(0, 1000);

  const kv = (rows.meta_kv ?? []).find((r) => r.key === "app");
  if (kv && kv.value && typeof kv.value === "object") {
    const v = kv.value as { seq?: Record<string, number>; expWarnDays?: number; company?: string };
    if (v.seq) db.meta.seq = { ...db.meta.seq, ...v.seq };
    if (typeof v.expWarnDays === "number") db.meta.expWarnDays = v.expWarnDays;
    if (typeof v.company === "string" && v.company) db.meta.company = v.company;
  }
  db.meta.user = local.meta.user;
  return db;
}
