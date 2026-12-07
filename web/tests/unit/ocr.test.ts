import { describe, expect, it, vi } from "vitest";
import { importPdf } from "../../src/lib/ocr";

const file = new File(["%PDF"], "formula.pdf", { type: "application/pdf" });

describe("ocr client", () => {
  it("returns the function payload", async () => {
    const client = { functions: { invoke: vi.fn(async () => ({ data: { formulaCode: "FF01" }, error: null })) } };
    await expect(importPdf(client, file)).resolves.toEqual({ formulaCode: "FF01" });
    expect(client.functions.invoke).toHaveBeenCalledWith("formula-ocr", { body: expect.any(FormData) });
  });

  it("surfaces function errors", async () => {
    const client = { functions: { invoke: vi.fn(async () => ({ data: null, error: { message: "bad pdf" } })) } };
    await expect(importPdf(client, file)).rejects.toThrow("bad pdf");
  });

  it("rejects an empty payload", async () => {
    const client = { functions: { invoke: vi.fn(async () => ({ data: null, error: null })) } };
    await expect(importPdf(client, file)).rejects.toThrow("OCR returned no data");
  });
});
