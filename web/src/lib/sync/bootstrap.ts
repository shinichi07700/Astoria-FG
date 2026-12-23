import type { SupabaseClient } from "@supabase/supabase-js";
import type { StoreApi } from "../store/createStore";
import { createSyncEngine } from "./engine";
import { cloudIsEmpty, mergeCloud, pullAllRows, type Rows } from "./pull";
import { TABLES, allTableRows, metaValue, rowsForStoreRaw } from "./tables";
import { createSupabaseTransport } from "./transport";

export interface CloudUser { name: string; email: string; role: string }
export interface CloudSyncResult {
  engine: ReturnType<typeof createSyncEngine>;
  cloudEmpty: boolean;
  pullFailed: boolean;
}

export async function startCloudSync(opts: {
  store: StoreApi;
  user: CloudUser;
  client: SupabaseClient;
  alive?: () => boolean;
}): Promise<CloudSyncResult> {
  const { store, user, client } = opts;
  const alive = opts.alive ?? (() => true);
  const engine = createSyncEngine({
    storage: window.localStorage,
    transport: createSupabaseTransport(client),
    tables: TABLES,
    debounceMs: 1200,
    rowsFor: (s, keys) => rowsForStoreRaw(store.get(), s, keys),
    auditRows: (count) => store.get().audit.slice(0, count),
    allRows: () => allTableRows(store.get()),
    metaKv: () => metaValue(store.get()),
  });
  engine.setCloudEmpty(false);
  store.bindSync({
    mark: engine.mark, markAudit: engine.markAudit,
    markAll: engine.markAll, flushSoon: engine.flushSoon,
  });
  store.setUser({ name: user.name, email: user.email, role: user.role });

  let rows: Rows | null = null;
  try {
    rows = await pullAllRows(createSupabaseTransport(client));
  } catch {
    engine.flushSoon();
    return { engine, cloudEmpty: false, pullFailed: true };
  }
  if (!alive()) return { engine, cloudEmpty: cloudIsEmpty(rows), pullFailed: false };

  const empty = cloudIsEmpty(rows);
  engine.setCloudEmpty(empty);
  const local = store.get();
  if (empty && (local.fgs.length || local.materials.length || local.boms.length)) {
    if (user.role === "Admin") engine.markAll();
  } else {
    store.hydrate(mergeCloud({
      local, rows, pending: engine.pendingMarks(), auditQueue: engine.pendingAuditCount(),
    }));
  }
  store.runExpiryAudit();
  engine.flushSoon();
  return { engine, cloudEmpty: empty, pullFailed: false };
}
