import type { SupabaseClient } from "@supabase/supabase-js";
import type { SyncTransport } from "./types";

type Row = Record<string, unknown>;
export interface SyncReader {
  selectAll(table: string, opts?: { order?: string; limit?: number }): Promise<Row[]>;
}

export type ParsedFilter =
  | { col: string; op: "in"; values: string[] }
  | { col: string; op: "notnull" }
  | { col: string; op: "eq"; values: string[] };

export function parseFilter(filter: string): ParsedFilter {
  const eq = filter.indexOf("=");
  const col = filter.slice(0, eq);
  const expr = filter.slice(eq + 1);
  if (expr.startsWith("in.(")) {
    const body = expr.slice(4, -1);
    const values = (body.match(/"(?:[^"]|"")*"/g) ?? []).map((v) => v.slice(1, -1).replace(/""/g, '"'));
    return { col, op: "in", values };
  }
  if (expr === "not.is.null") return { col, op: "notnull" };
  return { col, op: "eq", values: [expr.replace(/^eq\./, "")] };
}

interface QueryResult { data: Row[] | null; error: { message: string } | null }
interface Query extends PromiseLike<QueryResult> {
  order(column: string, opts: { ascending: boolean }): Query;
  limit(n: number): Query;
  in(column: string, values: string[]): Query;
  not(column: string, operator: string, value: null): Query;
  eq(column: string, value: string): Query;
}
interface QueryBuilder {
  select(columns: string): Query;
  upsert(rows: Row[]): PromiseLike<{ error: { message: string } | null }>;
  insert(rows: Row[]): PromiseLike<{ error: { message: string } | null }>;
  delete(): Query;
}

export function createSupabaseTransport(client: SupabaseClient): SyncTransport & SyncReader {
  const from = (table: string) => (client as unknown as { from(name: string): QueryBuilder }).from(table);

  async function selectAll(table: string, opts: { order?: string; limit?: number } = {}): Promise<Row[]> {
    let q = from(table).select("*");
    if (opts.order) {
      const [col, dir] = opts.order.split(".");
      q = q.order(col, { ascending: dir !== "desc" });
    }
    if (opts.limit) q = q.limit(opts.limit);
    const { data, error } = await q;
    if (error) throw new Error(`${table}: ${error.message}`);
    return data ?? [];
  }
  async function upsert(table: string, rows: Row[]): Promise<void> {
    const { error } = await from(table).upsert(rows);
    if (error) throw new Error(`${table}: ${error.message}`);
  }
  async function insert(table: string, rows: Row[]): Promise<void> {
    const { error } = await from(table).insert(rows);
    if (error) throw new Error(`${table}: ${error.message}`);
  }
  async function remove(table: string, filter: string): Promise<void> {
    const parsed = parseFilter(filter);
    let q = from(table).delete();
    if (parsed.op === "in") q = q.in(parsed.col, parsed.values);
    else if (parsed.op === "notnull") q = q.not(parsed.col, "is", null);
    else q = q.eq(parsed.col, parsed.values[0]);
    const { error } = await q;
    if (error) throw new Error(`${table}: ${error.message}`);
  }

  return {
    online: () => (typeof navigator === "undefined" ? true : navigator.onLine),
    /* The engine is only mounted while a session exists; sign-out tears it down. */
    signedIn: () => true,
    selectAll, upsert, insert, remove,
  };
}
