import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSyncEngine, type SyncTable, type SyncTransport } from "../../src/lib/sync/engine";

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v); },
  };
}

const notes: SyncTable = {
  name: "notes", store: "notes", pk: "id",
  toRow: (r) => ({ id: r.id, text: r.text }),
  children: [{
    name: "note_lines", fk: "note_id",
    flatten: (r) => ((r.lines ?? []) as { id: string; text: string }[]).map((l) => ({ id: l.id, note_id: r.id, text: l.text })),
  }],
};

function fakeTransport(overrides: Partial<SyncTransport> = {}) {
  const calls: string[] = [];
  const transport: SyncTransport = {
    online: () => true,
    signedIn: () => true,
    upsert: vi.fn(async (t, rows) => { calls.push(`upsert:${t}:${rows.length}`); }),
    remove: vi.fn(async (t, f) => { calls.push(`remove:${t}:${f}`); }),
    insert: vi.fn(async (t, rows) => { calls.push(`insert:${t}:${rows.length}`); }),
    ...overrides,
  };
  return { transport, calls };
}

describe("sync engine", () => {
  beforeEach(() => vi.useRealTimers());

  it("debounces marks into one flush", async () => {
    vi.useFakeTimers();
    const { transport } = fakeTransport();
    const engine = createSyncEngine({
      storage: memoryStorage(), transport, tables: [notes],
      rowsFor: () => [{ id: "N1", text: "a", lines: [{ id: "L1", text: "x" }] }],
      auditRows: () => [],
    });
    engine.mark("notes", "N1");
    engine.mark("notes", "N1");
    expect(engine.pendingCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(1200);
    expect(transport.upsert).toHaveBeenCalledWith("notes", [{ id: "N1", text: "a" }]);
  });

  it("pushes children after the parent upsert", async () => {
    const { transport, calls } = fakeTransport();
    const engine = createSyncEngine({
      storage: memoryStorage(), transport, tables: [notes],
      rowsFor: () => [{ id: "N1", text: "a", lines: [{ id: "L1", text: "x" }] }],
      auditRows: () => [],
    });
    engine.mark("notes", "N1", "upsert");
    await engine.flush();
    expect(calls).toEqual(["upsert:notes:1", "remove:note_lines:note_id=in.(\"N1\")", "insert:note_lines:1"]);
  });

  it("deletes children before parents", async () => {
    const { calls, transport } = fakeTransport();
    const engine = createSyncEngine({
      storage: memoryStorage(), transport, tables: [notes],
      rowsFor: () => [], auditRows: () => [],
    });
    engine.mark("notes", "N1", "delete");
    await engine.flush();
    expect(calls).toEqual(["remove:note_lines:note_id=in.(\"N1\")", "remove:notes:id=in.(\"N1\")"]);
  });

  it("sends queued audit rows in chronological order", async () => {
    const { transport } = fakeTransport();
    const engine = createSyncEngine({
      storage: memoryStorage(), transport, tables: [notes],
      rowsFor: () => [],
      auditRows: () => [
        { ts: "2", user: "A", role: "Admin", action: "update", entity: "X", detail: "" },
        { ts: "1", user: "A", role: "Admin", action: "create", entity: "X", detail: "" },
      ],
    });
    engine.markAudit();
    engine.markAudit();
    await engine.flush();
    expect(transport.insert).toHaveBeenCalledWith("audit_log", [
      { ts: "1", user_name: "A", role: "Admin", action: "create", entity: "X", detail: "" },
      { ts: "2", user_name: "A", role: "Admin", action: "update", entity: "X", detail: "" },
    ]);
  });

  it("goes offline when the transport is offline and keeps the queue", async () => {
    const { transport } = fakeTransport({ online: () => false });
    const engine = createSyncEngine({
      storage: memoryStorage(), transport, tables: [notes],
      rowsFor: () => [], auditRows: () => [],
    });
    engine.mark("notes", "N1");
    await engine.flush();
    expect(engine.status()).toBe("offline");
    expect(engine.pendingCount()).toBe(1);
  });

  it("keeps the queue when a push fails", async () => {
    const { transport } = fakeTransport({ upsert: vi.fn(async () => { throw new Error("boom"); }) });
    const engine = createSyncEngine({
      storage: memoryStorage(), transport, tables: [notes],
      rowsFor: () => [{ id: "N1", text: "a" }], auditRows: () => [],
    });
    engine.mark("notes", "N1");
    await engine.flush();
    expect(engine.status()).toBe("offline");
    expect(engine.pendingCount()).toBe(1);
  });

  it("restores pending marks from storage", () => {
    const storage = memoryStorage();
    storage.setItem("astoria_sync_pending", JSON.stringify({
      marks: { "notes:N1": { table: "notes", key: "N1", op: "upsert" } }, audit: 0,
    }));
    const { transport } = fakeTransport();
    const engine = createSyncEngine({
      storage, transport, tables: [notes], rowsFor: () => [], auditRows: () => [],
    });
    expect(engine.pendingCount()).toBe(1);
  });

  it("persists marks across engine instances", () => {
    const storage = memoryStorage();
    const { transport } = fakeTransport();
    const a = createSyncEngine({ storage, transport, tables: [notes], rowsFor: () => [], auditRows: () => [] });
    a.mark("notes", "N1");
    const b = createSyncEngine({ storage, transport, tables: [notes], rowsFor: () => [], auditRows: () => [] });
    expect(b.pendingMarks()).toEqual([{ table: "notes", key: "N1", op: "upsert" }]);
    expect(b.pendingCount()).toBe(1);
  });

  it("pushes every table after markAll without wiping an empty cloud", async () => {
    const { transport, calls } = fakeTransport();
    const engine = createSyncEngine({
      storage: memoryStorage(), transport, tables: [notes],
      rowsFor: () => [], auditRows: () => [],
      allRows: () => [{ table: notes, rows: [{ id: "N9", text: "all", lines: [{ id: "L9", text: "z" }] }] }],
    });
    engine.setCloudEmpty(true);
    engine.markAll();
    await engine.flush();
    expect(calls).toEqual(["upsert:notes:1", "insert:note_lines:1"]);
    expect(engine.pendingCount()).toBe(0);
  });

  it("wipes the cloud before a full replace when it holds rows", async () => {
    const { transport, calls } = fakeTransport();
    const engine = createSyncEngine({
      storage: memoryStorage(), transport, tables: [notes],
      rowsFor: () => [], auditRows: () => [],
      allRows: () => [{ table: notes, rows: [{ id: "N9", text: "all", lines: [] }] }],
    });
    engine.setCloudEmpty(false);
    engine.markAll();
    await engine.flush();
    expect(calls).toEqual([
      "remove:note_lines:note_id=not.is.null",
      "remove:notes:id=not.is.null",
      "remove:meta_kv:key=not.is.null",
      "upsert:notes:1",
    ]);
  });

  it("upserts the meta_kv snapshot after a flush", async () => {
    const { transport } = fakeTransport();
    const engine = createSyncEngine({
      storage: memoryStorage(), transport, tables: [notes],
      rowsFor: () => [{ id: "N1", text: "a", lines: [] }],
      auditRows: () => [],
      metaKv: () => ({ key: "app", value: { seq: { bom: 1 }, expWarnDays: 90, company: "PT ASTORIA PRIMA" } }),
    });
    engine.mark("notes", "N1");
    await engine.flush();
    expect(transport.upsert).toHaveBeenCalledWith("meta_kv", [
      { key: "app", value: { seq: { bom: 1 }, expWarnDays: 90, company: "PT ASTORIA PRIMA" } },
    ]);
  });
});
