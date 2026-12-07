import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ComboBox, DataTable, StatusPill } from "../../src/ui/primitives";

describe("primitives", () => {
  it("renders rows and the empty state", () => {
    const cols = [{ label: "Code", render: (r: { code: string }) => r.code }];
    const { rerender } = render(<DataTable cols={cols} rows={[{ code: "A1" }]} />);
    expect(screen.getByText("A1")).toBeDefined();
    rerender(<DataTable cols={cols} rows={[]} emptyText="Nothing here" />);
    expect(screen.getByText("Nothing here")).toBeDefined();
  });

  it("maps a status to the legacy pill classes", () => {
    render(<StatusPill status="Pending BPOM" />);
    expect(screen.getByText("Pending BPOM").className).toContain("pill");
  });

  it("filters a combo and picks by mouse", () => {
    const onChange = vi.fn();
    render(<ComboBox options={[["RM-1003", "Niacinamide PC"], ["RM-1001", "Aqua"]]} value="" onChange={onChange} />);
    const box = screen.getByPlaceholderText("Type to search...");
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: "nia" } });
    expect(screen.queryByText("Aqua")).toBeNull();
    fireEvent.mouseDown(screen.getByText("Niacinamide PC"));
    expect(onChange).toHaveBeenCalledWith("RM-1003");
  });
});
