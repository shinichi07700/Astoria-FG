import type { AuditRow, SyncEngineOptions, SyncOp, SyncStatus } from "./types";

export type {
  AuditRow, SyncEngineOptions, SyncOp, SyncStatus, SyncTable, SyncTransport, SyncChild,
} from "./types";

const PENDING_KEY = "astoria_sync_pending";

export type Mark = { table: string; key: string; op: SyncOp };

function quote(value: string) {
  return `"${String(value).replace(/"/g, '""')}"`;
}
function inList(ids: string[]) {
  return `in.(${ids.map(quote).join(",")})`;
}

export function createSyncEngine(opts: SyncEngineOptions) {
  const debounceMs = opts.debounceMs ?? 1200;
  let status: SyncStatus = "local";
  let pending: Record<string, Mark> = {};
  let auditQueue = 0;
  let replaceAll = false;
  let cloudEmpty = true;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const listeners: ((s: SyncStatus) => void)[] = [];

  loadPending();

  function loadPending() {
    try {
      const raw = opts.storage.getItem(PENDING_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as { marks?: Record<string, Mark>; audit?: number; replaceAll?: boolean };
      pending = parsed.marks ?? {};
      auditQueue = parsed.audit ?? 0;
      replaceAll = !!parsed.replaceAll;
    } catch {
      pending = {};
      auditQueue = 0;
      replaceAll = false;
    }
  }
  function savePending() {
    opts.storage.setItem(PENDING_KEY, JSON.stringify({ marks: pending, audit: auditQueue, replaceAll }));
  }
  function setStatus(next: SyncStatus) {
    if (next === status) return;
    status = next;
    listeners.forEach((fn) => fn(next));
  }
  function pendingCount() {
    return Object.keys(pending).length + auditQueue + (replaceAll ? 1 : 0);
  }
  function mark(table: string, key: string, op: SyncOp = "upsert") {
    pending[`${table}:${key}`] = { table, key, op };
    savePending();
    flushSoon();
  }
  function markAudit() {
    auditQueue += 1;
    savePending();
    flushSoon();
  }
  function markAll() {
    replaceAll = true;
    savePending();
    flushSoon();
  }
  function flushSoon() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { timer = null; void flush(); }, debounceMs);
  }

  async function pushEverything() {
    for (const { table, rows } of opts.allRows?.() ?? []) {
      if (rows.length) await opts.transport.upsert(table.name, rows);
      for (const child of table.children ?? []) {
        const flat = rows.flatMap((r) => child.flatten(r));
        if (flat.length) await opts.transport.insert(child.name, flat);
      }
    }
  }

  async function flush() {
    if (status === "syncing") return;
    if (!opts.transport.signedIn()) return;
    if (!opts.transport.online()) { setStatus("offline"); return; }
    if (!pendingCount()) { setStatus("cloud"); return; }
    setStatus("syncing");

    const marks = Object.values(pending);
    const auditCount = auditQueue;
    const doReplace = replaceAll;
    try {
      if (doReplace) {
        if (!cloudEmpty) {
          for (const table of [...opts.tables].reverse()) {
            for (const child of [...(table.children ?? [])].reverse()) {
              await opts.transport.remove(child.name, `${child.fk}=not.is.null`);
            }
            await opts.transport.remove(table.name, `${table.pk}=not.is.null`);
          }
          await opts.transport.remove("meta_kv", "key=not.is.null");
        }
        await pushEverything();
      } else {
        for (const table of [...opts.tables].reverse()) {
          const ids = marks.filter((m) => m.table === table.name && m.op === "delete").map((m) => m.key);
          if (!ids.length) continue;
          for (const child of [...(table.children ?? [])].reverse()) {
            await opts.transport.remove(child.name, `${child.fk}=${inList(ids)}`);
          }
          await opts.transport.remove(table.name, `${table.pk}=${inList(ids)}`);
        }
        for (const table of opts.tables) {
          const ids = marks.filter((m) => m.table === table.name && m.op === "upsert").map((m) => m.key);
          if (!ids.length) continue;
          const recs = opts.rowsFor(table.store, ids);
          await opts.transport.upsert(table.name, recs.map(table.toRow));
          for (const child of table.children ?? []) {
            await opts.transport.remove(child.name, `${child.fk}=${inList(ids)}`);
            const rows = recs.flatMap(child.flatten);
            await opts.transport.insert(child.name, rows);
          }
        }
      }
      if (auditCount > 0) {
        const rows: AuditRow[] = opts.auditRows(auditCount);
        await opts.transport.insert("audit_log", rows.reverse().map((a) => ({
          ts: a.ts, user_name: a.user, role: a.role,
          action: a.action, entity: a.entity, detail: a.detail,
        })));
      }
      const meta = opts.metaKv?.();
      if (meta) await opts.transport.upsert("meta_kv", [meta]);
      pending = {};
      auditQueue = 0;
      replaceAll = false;
      savePending();
      setStatus("cloud");
    } catch {
      setStatus("offline");
    }
  }

  return {
    status: () => status,
    onChange(fn: (s: SyncStatus) => void) {
      listeners.push(fn);
      return () => {
        const i = listeners.indexOf(fn);
        if (i >= 0) listeners.splice(i, 1);
      };
    },
    pendingCount,
    pendingMarks: () => Object.values(pending),
    pendingAuditCount: () => auditQueue,
    isReplaceAll: () => replaceAll,
    setCloudEmpty(v: boolean) { cloudEmpty = v; },
    mark,
    markAudit,
    markAll,
    flushSoon,
    flush,
  };
}
