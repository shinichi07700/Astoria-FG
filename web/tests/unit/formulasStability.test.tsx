import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRbac } from "../../src/lib/rbac";
import { createStore, type StoreApi } from "../../src/lib/store/createStore";
import { seed } from "../../src/lib/store/seed";
import type { Db } from "../../src/lib/store/types";
import { FeedbackProvider } from "../../src/ui/primitives";
import { emptyFormula, emptyStab } from "../../src/features/formulas/helpers";

let activeStore: StoreApi;

vi.mock("../../src/store/StoreProvider", () => ({
  useStore: () => activeStore,
  useDb: () => activeStore.get(),
  useRbac: () => createRbac("Admin"),
}));

import { FormulasPage } from "../../src/features/formulas/FormulasPage";
import { FormulaEditor } from "../../src/features/formulas/FormulaEditor";

function makeStore(patch: Partial<Db> = {}): StoreApi {
  let raw: string | null = null;
  return createStore({
    storage: { getItem: () => raw, setItem: (_k, v) => { raw = v; } },
    seed: () => ({ ...seed(), ...patch }),
  });
}

function wrap(ui: React.ReactNode) {
  return render(<FeedbackProvider>{ui}</FeedbackProvider>);
}

beforeEach(() => {
  const root = document.createElement("div");
  root.id = "modal-root";
  document.body.appendChild(root);
});

afterEach(() => {
  cleanup();
  document.getElementById("modal-root")?.remove();
});

describe("Master Formula stability display and save rollup", () => {
  it("shows stability lamps, expanded timeline, and filter matches from formulaStab even when m_formula lamps are '-'", () => {
    const fPass = { ...emptyFormula(), id: "SO01LB04", dosageForm: "LQ", productName: "Serum A" };
    const fRun = { ...emptyFormula(), id: "LC04IM01BS.A", dosageForm: "LQ", productName: "Blush B" };
    const fEmpty = { ...emptyFormula(), id: "EMPTY01", dosageForm: "LQ", productName: "Draft C" };

    activeStore = makeStore({
      formulas: [fPass, fRun, fEmpty],
      formulaStab: [
        {
          ...emptyStab("SO01LB04"),
          weeksObserved: 2,
          obs: [
            { cond: "TK", week: 2, status: "OK", note: "OK" },
            { cond: "TKUL", week: 2, status: "OK", note: "OK" },
            { cond: "T50", week: 2, status: "OK", note: "OK" },
            { cond: "TM", week: 2, status: "OK", note: "OK" },
          ],
        },
        {
          ...emptyStab("LC04IM01BS.A"),
          weeksObserved: 12,
          obs: [
            { cond: "TK", week: 12, status: "OK", note: "OK" },
            { cond: "TKUL", week: 12, status: "OK", note: "OK" },
            { cond: "T50", week: 6, status: "Obs", note: "oil" },
            { cond: "TM", week: 5, status: "Obs", note: "oil" },
          ],
        },
      ],
    });

    const { container } = wrap(<FormulasPage />);

    const runRow = container.querySelector('tr.ffs-row[data-id="LC04IM01BS.A"]') as HTMLElement;
    expect(runRow).not.toBeNull();
    const runLamps = Array.from(runRow.querySelectorAll(".ffs-lamp")).map((el) => el.getAttribute("title"));
    expect(runLamps).toEqual(["TK: PASS", "TKUL: PASS", "T50: RUNNING", "TM: RUNNING"]);

    fireEvent.click(runRow);
    const expander = container.querySelector('tr.ffs-expander[data-for="LC04IM01BS.A"]') as HTMLElement;
    const words = Array.from(expander.querySelectorAll(".ffs-tnode em")).map((el) => el.textContent);
    expect(words).toEqual(["PASS", "PASS", "RUNNING", "RUNNING"]);

    const filter = screen.getByLabelText("Filter by stability");
    fireEvent.change(filter, { target: { value: "pass" } });
    expect(container.querySelector('tr.ffs-row[data-id="SO01LB04"]')).not.toBeNull();
    expect(container.querySelector('tr.ffs-row[data-id="LC04IM01BS.A"]')).toBeNull();

    fireEvent.change(filter, { target: { value: "run" } });
    expect(container.querySelector('tr.ffs-row[data-id="LC04IM01BS.A"]')).not.toBeNull();
    expect(container.querySelector('tr.ffs-row[data-id="SO01LB04"]')).toBeNull();
  });

  it("writes rolled-up stability lamps back to the formula record on Save all", () => {
    const f = { ...emptyFormula(), id: "SO01LB04", dosageForm: "LQ", productName: "Serum A" };
    activeStore = makeStore({
      formulas: [f],
      formulaStab: [
        {
          ...emptyStab("SO01LB04"),
          weeksObserved: 4,
          obs: [
            { cond: "TK", week: 4, status: "OK", note: "" },
            { cond: "TKUL", week: 4, status: "Obs", note: "" },
            { cond: "T50", week: 4, status: "FAIL", note: "" },
          ],
        },
      ],
    });

    const onClose = vi.fn();
    wrap(<FormulaEditor row={f} isNew={false} onClose={onClose} />);
    fireEvent.click(within(document.body).getByRole("button", { name: "Save all" }));

    expect(onClose).toHaveBeenCalled();
    expect(activeStore.formulaById("SO01LB04")).toMatchObject({
      stabTk: "Pass",
      stabTkul: "Running",
      stabT50: "Fail",
      stabTm: "-",
    });
  });
});
