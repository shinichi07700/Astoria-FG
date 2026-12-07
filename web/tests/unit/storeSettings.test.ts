import { describe, expect, it } from "vitest";
import { createStore } from "../../src/lib/store/createStore";
import { seed } from "../../src/lib/store/seed";
import { SEQ_KEYS } from "../../src/lib/store/types";

function memoryStorage() {
  let value: string | null = null;
  return { getItem: () => value, setItem: (_k: string, next: string) => { value = next; } };
}

describe("store settings and backup", () => {
  it("saves acting user, warning window and audits the change", () => {
    const store = createStore({ storage: memoryStorage(), seed });
    store.saveSettings({ name: "  Sari  ", email: "sari@astoriaprima.co.id", role: "Admin" }, 30);
    expect(store.get().meta.user).toEqual({
      name: "Sari", email: "sari@astoriaprima.co.id", role: "Admin",
    });
    expect(store.get().meta.expWarnDays).toBe(30);
    expect(store.get().audit[0]).toMatchObject({
      action: "UPDATE", entity: "Settings",
      detail: "user Sari (Admin), NA warning 30 days",
    });
  });

  it("defaults name and warning window like the legacy form", () => {
    const store = createStore({ storage: memoryStorage(), seed });
    store.saveSettings({ name: "   ", email: "", role: "PPIC" }, Number.NaN);
    expect(store.get().meta.user.name).toBe("User");
    expect(store.get().meta.expWarnDays).toBe(90);
  });

  it("exports a dated JSON backup through the download hook", () => {
    const calls: string[] = [];
    const store = createStore({
      storage: memoryStorage(), seed,
      download: (filename, text) => calls.push(`${filename}|${text.slice(0, 1)}`),
    });
    const text = store.exportJSON();
    expect(JSON.parse(text).fgs.length).toBeGreaterThan(0);
    expect(calls[0]).toMatch(/^astoria-fg-suite-backup-\d{4}-\d{2}-\d{2}\.json\|/);
  });

  it("rejects a file that is not a backup", () => {
    const store = createStore({ storage: memoryStorage(), seed });
    expect(() => store.importJSON("{\"foo\":1}")).toThrow("Not a valid backup file");
  });

  it("restores a backup, audits it and marks every table dirty", () => {
    const marks: string[] = [];
    const store = createStore({ storage: memoryStorage(), seed });
    store.bindSync({
      mark: () => {}, markAudit: () => {}, flushSoon: () => {},
      markAll: () => { marks.push("all"); },
    });
    const backup = store.get();
    backup.fgs[0].deskripsi = "Restored Product";
    store.hydrate(seed());
    store.importJSON(JSON.stringify(backup));
    expect(store.get().fgs[0].deskripsi).toBe("Restored Product");
    expect(store.get().audit[0]).toMatchObject({
      action: "IMPORT", entity: "Database", detail: "Full backup restored",
    });
    expect(marks).toContain("all");
  });

  it("resets to the sample dataset with a complete sequence map", () => {
    const store = createStore({ storage: memoryStorage(), seed });
    store.get().fgs = [];
    store.resetToSample();
    expect(store.get().fgs.length).toBeGreaterThan(0);
    for (const key of SEQ_KEYS) expect(typeof store.get().meta.seq[key]).toBe("number");
  });
});
