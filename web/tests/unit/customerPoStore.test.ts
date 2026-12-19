import { describe, expect, it } from "vitest";
import { createStore } from "../../src/lib/store/createStore";
import type { CustomerPo, CustomerPoLine, SalesOrder } from "../../src/lib/store/types";

function memory() {
  const map: Record<string, string> = {};
  return { getItem: (k: string) => map[k] ?? null, setItem: (k: string, v: string) => { map[k] = v; } };
}
function marketing() {
  const store = createStore({ storage: memory() });
  store.setUser({ name: "Marketing", email: "mkt@astoriaprima.co.id", role: "Marketing" });
  return store;
}
function header(patch: Partial<CustomerPo> = {}): CustomerPo {
  return {
    id: "", poNo: "PO-MSL-0042", customerId: "CUST-MSL", poDate: "2026-12-19",
    status: "Open", note: "", createdBy: "", ...patch,
  };
}
function line(patch: Partial<CustomerPoLine> = {}): CustomerPoLine {
  return {
    id: "", poId: "", lineNo: 0, fgId: "MSLSKLQ001A01", kodeBarang: "MSLSKLQ001A01",
    qty: 10000, deliveryDate: "2026-02-15", note: "", ...patch,
  };
}
function register(store: ReturnType<typeof marketing>, lines = [line()], patch: Partial<CustomerPo> = {}) {
  const res = store.saveCustomerPo(header(patch), lines, true);
  if ("error" in res) throw new Error(res.error);
  return { po: res.po, lines: store.customerPoLinesFor(res.po.id) };
}
function openSo(store: ReturnType<typeof marketing>, ln: CustomerPoLine, qty: number, id: string): SalesOrder {
  const so: SalesOrder = {
    id, noSo: `SO/${id}`, customerId: "CUST-MSL", fgId: ln.fgId, kodeBarang: ln.kodeBarang,
    nettoPerUnit: 0, orderQty: qty, deliveryDate: ln.deliveryDate, status: "Draft", note: "",
    createdBy: "", poLineId: ln.id,
  };
  expect(store.checkSoAgainstPo(so)).toBeNull();
  store.saveSalesOrder(so, true, null);
  return so;
}

describe("customer PO store", () => {
  it("registers a multi-line PO with ids, line numbers, Open status and an audit row", () => {
    const store = marketing();
    const { po, lines } = register(store, [line(), line({ fgId: "MSLSKLQ002A01", kodeBarang: "MSLSKLQ002A01", qty: 5000 })]);
    expect(po.id).toMatch(/^CPO/);
    expect(po.status).toBe("Open");
    expect(po.createdBy).toBe("mkt@astoriaprima.co.id");
    expect(lines.map((l) => [l.lineNo, l.poId === po.id, l.qty])).toEqual([[1, true, 10000], [2, true, 5000]]);
    expect(store.get().audit[0].entity).toBe("Customer PO");
  });

  it("rejects a header or line with missing required data", () => {
    const store = marketing();
    expect(store.saveCustomerPo(header({ customerId: "" }), [line()], true)).toEqual({ error: "Select a customer" });
    expect(store.saveCustomerPo(header({ poNo: " " }), [line()], true)).toEqual({ error: "Customer PO number is required" });
    expect(store.saveCustomerPo(header(), [], true)).toEqual({ error: "Add at least one PO line" });
    expect(store.saveCustomerPo(header(), [line({ fgId: "" })], true)).toEqual({ error: "Line 1: select a Finish Good" });
    expect(store.saveCustomerPo(header(), [line({ qty: 0 })], true)).toEqual({ error: "Line 1: quantity must be positive" });
    expect(store.saveCustomerPo(header(), [line({ deliveryDate: "" })], true)).toEqual({ error: "Line 1: delivery date is required" });
  });

  it("blocks the same PO number twice for one customer but allows it for another", () => {
    const store = marketing();
    register(store);
    expect(store.saveCustomerPo(header({ poNo: "po-msl-0042 " }), [line()], true))
      .toEqual({ error: "PO-MSL-0042 is already registered for this customer" });
    expect("po" in store.saveCustomerPo(header({ customerId: "CUST-OTHER" }), [line()], true)).toBe(true);
  });

  it("splits a line across SOs and tracks the remaining open qty and progress", () => {
    const store = marketing();
    const ln = register(store).lines[0];
    expect(store.poLineProgress(ln.id)).toBe("Not opened");
    openSo(store, ln, 6000, "SO-A");
    expect(store.poLineOpenedQty(ln.id)).toBe(6000);
    expect(store.poLineOpenQty(ln.id)).toBe(4000);
    expect(store.poLineProgress(ln.id)).toBe("Partial");
    openSo(store, ln, 4000, "SO-B");
    expect(store.poLineOpenQty(ln.id)).toBe(0);
    expect(store.poLineProgress(ln.id)).toBe("Fully opened");
    expect(store.sosForPoLine(ln.id).map((s) => s.id).sort()).toEqual(["SO-A", "SO-B"]);
  });

  it("caps SO qty at the open qty, excluding the SO being edited", () => {
    const store = marketing();
    const ln = register(store).lines[0];
    const a = openSo(store, ln, 6000, "SO-A");
    const tooMuch = { ...a, id: "SO-C", orderQty: 4001 };
    expect(store.checkSoAgainstPo(tooMuch)).toBe("Quantity exceeds the PO line open qty 4000");
    expect(store.checkSoAgainstPo({ ...a, orderQty: 10000 })).toBeNull();
    expect(store.checkSoAgainstPo({ ...a, orderQty: 10001 })).toBe("Quantity exceeds the PO line open qty 10000");
  });

  it("frees the qty when a linked Draft SO is deleted", () => {
    const store = marketing();
    const ln = register(store).lines[0];
    openSo(store, ln, 6000, "SO-A");
    store.deleteSalesOrder("SO-A");
    expect(store.poLineOpenQty(ln.id)).toBe(10000);
  });

  it("refuses an SO for a cancelled PO or a different F/G than the line", () => {
    const store = marketing();
    const { po, lines } = register(store);
    const so = { ...openSo(store, lines[0], 1, "SO-A"), id: "SO-X", orderQty: 1 };
    expect(store.checkSoAgainstPo({ ...so, fgId: "OTHER" })).toBe("The SO Finish Good must match the PO line");
    store.deleteSalesOrder("SO-A");
    expect(store.cancelCustomerPo(po.id)).toBeNull();
    expect(store.customerPoById(po.id)!.status).toBe("Cancelled");
    expect(store.checkSoAgainstPo(so)).toBe("This customer PO is Cancelled");
  });

  it("protects lines that already have SOs", () => {
    const store = marketing();
    const { po, lines } = register(store, [line(), line({ fgId: "MSLSKLQ002A01", kodeBarang: "MSLSKLQ002A01", qty: 5000 })]);
    openSo(store, lines[0], 6000, "SO-A");
    const cur = store.customerPoById(po.id)!;
    expect(store.saveCustomerPo(cur, [{ ...lines[0], fgId: "MSLSKLQ003A01" }, lines[1]], false))
      .toEqual({ error: "Line 1 already has sales orders - its Finish Good cannot change" });
    expect(store.saveCustomerPo(cur, [{ ...lines[0], qty: 5999 }, lines[1]], false))
      .toEqual({ error: "Line 1 already has 6000 pcs in sales orders - qty cannot go below that" });
    expect(store.saveCustomerPo(cur, [lines[1]], false))
      .toEqual({ error: "Line 1 already has sales orders - it cannot be removed" });
    const ok = store.saveCustomerPo(cur, [{ ...lines[0], qty: 12000 }], false);
    expect("po" in ok).toBe(true);
    expect(store.customerPoLinesFor(po.id).map((l) => l.qty)).toEqual([12000]);
  });

  it("enforces the PO qty cap when saving through the store", () => {
    const store = marketing();
    const ln = register(store).lines[0];
    const a = openSo(store, ln, 6000, "SO-A");
    expect(() => store.saveSalesOrder({ ...a, id: "SO-B", orderQty: 4001 }, true))
      .toThrow("Quantity exceeds the PO line open qty 4000");
    expect(store.get().salesOrders).toHaveLength(1);
  });

  it("prevents switching or unlinking an existing SO's PO line", () => {
    const store = marketing();
    const ln = register(store).lines[0];
    const a = openSo(store, ln, 6000, "SO-A");
    expect(() => store.saveSalesOrder({ ...a, poLineId: "" }, false, a.id))
      .toThrow("The linked customer PO line cannot change");
  });

  it("locks the customer once a PO has SOs", () => {
    const store = marketing();
    const { po, lines } = register(store);
    openSo(store, lines[0], 100, "SO-A");
    expect(store.saveCustomerPo({ ...po, customerId: "OTHER" }, lines, false))
      .toEqual({ error: "This PO already has sales orders - its customer cannot change" });
  });

  it("rejects linked SOs for another customer", () => {
    const store = marketing();
    const ln = register(store).lines[0];
    const a = openSo(store, ln, 6000, "SO-A");
    expect(store.checkSoAgainstPo({ ...a, customerId: "OTHER" }))
      .toBe("The SO customer must match the customer PO");
  });

  it("only Marketing and Admin may register, cancel or delete a PO", () => {
    const store = marketing();
    const { po, lines } = register(store);
    store.setUser({ name: "PPIC", email: "ppic@x", role: "PPIC" });
    expect(store.saveCustomerPo(po, lines, false)).toEqual({ error: "Only Marketing or Admin may edit customer POs" });
    expect(store.cancelCustomerPo(po.id)).toBe("Only Marketing or Admin may edit customer POs");
    expect(store.deleteCustomerPo(po.id)).toBe("Only Marketing or Admin may edit customer POs");
    store.setUser({ name: "Admin", email: "admin@x", role: "Admin" });
    expect(store.deleteCustomerPo(po.id)).toBeNull();
  });

  it("only cancels or deletes a PO that has no SOs", () => {
    const store = marketing();
    const { po, lines } = register(store);
    openSo(store, lines[0], 100, "SO-A");
    expect(store.cancelCustomerPo(po.id)).toBe("This PO already has sales orders - it cannot be cancelled");
    expect(store.deleteCustomerPo(po.id)).toBe("This PO already has sales orders - it cannot be deleted");
    store.deleteSalesOrder("SO-A");
    expect(store.deleteCustomerPo(po.id)).toBeNull();
    expect(store.get().customerPos).toHaveLength(0);
    expect(store.get().customerPoLines).toHaveLength(0);
  });
});
