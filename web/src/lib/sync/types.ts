export type SyncStatus = "local" | "login" | "syncing" | "cloud" | "offline";
export type SyncOp = "upsert" | "delete";

export interface SyncChild {
  name: string;
  fk: string;
  flatten(record: Record<string, unknown>): Record<string, unknown>[];
}
export interface SyncTable {
  name: string;
  store: string;
  pk: string;
  toRow(record: Record<string, unknown>): Record<string, unknown>;
  children?: SyncChild[];
}
export interface SyncTransport {
  online(): boolean;
  signedIn(): boolean;
  upsert(table: string, rows: Record<string, unknown>[]): Promise<void>;
  remove(table: string, filter: string): Promise<void>;
  insert(table: string, rows: Record<string, unknown>[]): Promise<void>;
}
export interface AuditRow {
  ts: string; user: string; role: string; action: string; entity: string; detail: string;
}

export interface SyncEngineOptions {
  storage: Pick<Storage, "getItem" | "setItem">;
  transport: SyncTransport;
  tables: SyncTable[];
  rowsFor(store: string, keys: string[]): Record<string, unknown>[];
  auditRows(count: number): AuditRow[];
  allRows?(): { table: SyncTable; rows: Record<string, unknown>[] }[];
  metaKv?(): { key: string; value: Record<string, unknown> } | null;
  debounceMs?: number;
}
