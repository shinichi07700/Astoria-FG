import { getSupabase } from "../../lib/supabase";

export const RETENTION_DAYS = 730;
export const WIB_MS = 7 * 60 * 60 * 1000;

export interface AuditStats {
  row_count: number;
  oldest: string | null;
  size_bytes: number;
}

interface RpcResult {
  data: unknown;
  error: { message: string } | null;
}

export interface PruneClient {
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<RpcResult>;
}

function api(client?: PruneClient): PruneClient {
  return client ?? (getSupabase() as unknown as PruneClient);
}

/* Oldest WIB calendar day the picker may offer; "" when the clock input is unusable. */
export function floorDate(nowMs: number | null | undefined): string {
  if (nowMs === null || nowMs === undefined || (nowMs as unknown) === "") return "";
  const n = Number(nowMs);
  if (!Number.isFinite(n)) return "";
  const d = new Date(n - RETENTION_DAYS * 86400000 + WIB_MS);
  return d.toISOString().slice(0, 10);
}

/* "YYYY-MM-DD" -> ISO instant of that day's WIB midnight; plain valid dates only. */
export function cutoffUtc(day: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day || "")) return null;
  const y = Number(day.slice(0, 4));
  const m = Number(day.slice(5, 7));
  const d = Number(day.slice(8, 10));
  const ms = Date.UTC(y, m - 1, d);
  const t = new Date(ms);
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
  return new Date(ms - WIB_MS).toISOString();
}

export function fmtBytes(n: unknown): string {
  let v = Number(n);
  if (!Number.isFinite(v) || v < 0) return "-";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i += 1; }
  return i === 0 ? `${v} ${units[i]}` : `${v.toFixed(1)} ${units[i]}`;
}

export function fmtOldest(iso: unknown): string {
  const ms = Date.parse(iso == null ? "" : String(iso));
  if (!Number.isFinite(ms)) return "-";
  const d = new Date(ms + WIB_MS);
  const p = (x: number) => (x < 10 ? "0" : "") + x;
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

export async function loadAuditStats(client?: PruneClient): Promise<AuditStats> {
  const { data, error } = await api(client).rpc("admin_audit_stats", {});
  if (error) throw new Error(error.message);
  const row = (data ?? {}) as Partial<AuditStats>;
  return {
    row_count: Number(row.row_count) || 0,
    oldest: row.oldest ? String(row.oldest) : null,
    size_bytes: Number(row.size_bytes) || 0,
  };
}

export async function pruneAudit(day: string, client?: PruneClient): Promise<{ removed: number }> {
  const cutoff = cutoffUtc(day);
  if (!cutoff) throw new Error(`Pick a cutoff date at least ${RETENTION_DAYS} days back.`);
  const { data, error } = await api(client).rpc("admin_prune_audit", { cutoff });
  if (error) throw new Error(error.message);
  if (data && typeof data === "object" && "removed" in data) {
    return { removed: Number((data as { removed: unknown }).removed) || 0 };
  }
  return { removed: Number(data) || 0 };
}
