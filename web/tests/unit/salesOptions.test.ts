import { describe, expect, it } from "vitest";
import {
  DEFAULT_SALES_REPS, joinSalesNames, nextSalesCode, parseSalesNames,
  salesDisplay, salesNamesFor, sortSalesIds,
} from "../../src/lib/salesOptions";
import { createStore, normalizeDb } from "../../src/lib/store/createStore";
import { seed } from "../../src/lib/store/seed";
import type { Customer } from "../../src/lib/store/types";

function memoryStorage() {
  let value: string | null = null;
  return { getItem: () => value, setItem: (_k: string, next: string) => { value = next; } };
}

describe("sales options", () => {
  it("seeds the five current sales reps", () => {
    expect(DEFAULT_SALES_REPS.map((r) => `${r.id}:${r.name}`)).toEqual([
      "SLS-001:Mora", "SLS-002:Rizky", "SLS-003:Cynthia", "SLS-004:Dewi", "SLS-005:Andrean",
    ]);
  });

  it("generates the next SLS code", () => {
    expect(nextSalesCode([])).toBe("SLS-001");
    expect(nextSalesCode(["SLS-001", "SLS-005", "SLS-003"])).toBe("SLS-006");
  });

  it("parses and joins sales names with semicolons", () => {
    expect(parseSalesNames(" Mora ; dewi, MORA ")).toEqual(["Mora", "dewi"]);
    expect(parseSalesNames("")).toEqual([]);
    expect(joinSalesNames(["Mora", "Dewi", "mora"])).toBe("Mora; Dewi");
  });

  it("resolves names from ids and falls back to the legacy text", () => {
    expect(salesDisplay({ salesIds: ["SLS-004", "SLS-001"], sales: "old" }, DEFAULT_SALES_REPS)).toBe("Mora; Dewi");
    expect(salesDisplay({ salesIds: [], sales: "Rizky; Cynthia" }, DEFAULT_SALES_REPS)).toBe("Rizky; Cynthia");
    expect(salesNamesFor({ salesIds: [], sales: "" }, DEFAULT_SALES_REPS)).toEqual([]);
    expect(sortSalesIds(["SLS-004", "SLS-001", "SLS-004"], DEFAULT_SALES_REPS)).toEqual(["SLS-001", "SLS-004"]);
  });
});

describe("sales state", () => {
  it("backfills missing salesIds from legacy sales text when normalizing", () => {
    const raw = seed();
    const legacy = { ...raw.customers[0], sales: "Mora; Dewi" } as Customer;
    delete (legacy as Partial<Customer>).salesIds;
    const db = normalizeDb({ ...raw, customers: [legacy] });
    expect(db.customers[0].salesIds).toEqual(["SLS-001", "SLS-004"]);
  });

  it("stores and updates a sales rep through saveMaster", () => {
    const store = createStore({ storage: memoryStorage() });
    store.saveMaster("sales", { id: "SLS-006", name: "Budi", active: true }, true);
    expect(store.salesById("SLS-006")).toMatchObject({ name: "Budi", active: true });
    store.saveMaster("sales", { id: "SLS-006", name: "Budi", active: false }, false, "SLS-006");
    expect(store.salesById("SLS-006")?.active).toBe(false);
    expect(store.get().audit[0]).toMatchObject({ entity: "Master Sales", action: "UPDATE" });
  });
});
