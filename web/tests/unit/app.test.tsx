import { describe, expect, it } from "vitest";
import { routerBasepath } from "../../src/lib/auth";
import { NAV } from "../../src/ui/shell/nav";

describe("route table", () => {
  it("covers every nav entry", () => {
    expect(NAV).toHaveLength(22);
    expect(routerBasepath("/next/")).toBe("/next");
  });
});
