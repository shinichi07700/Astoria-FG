import { describe, expect, it, vi } from "vitest";
import { importPdf } from "../../src/lib/ocr";

const file = new File(["%PDF"], "formula.pdf", { type: "application/pdf" });

describe("ocr client", () => {
  it("returns the function payload", async () => {
    const payload = { ok: true, formulaCode: "FF01" };
    const client = { functions: { invoke: vi.fn(async () => ({ data: payload, error: null })) } };
    await expect(importPdf(client, file)).resolves.toEqual(payload);
    expect(client.functions.invoke).toHaveBeenCalledWith("formula-ocr", {
      body: expect.any(FormData),
      headers: { "x-ocr-kind": "formula" },
    });
  });

  it("surfaces an ok:false error returned with HTTP 200", async () => {
    const client = {
      functions: {
        invoke: vi.fn(async () => ({
          data: { ok: false, error: "OpenAI did not return valid JSON" },
          error: null,
        })),
      },
    };
    await expect(importPdf(client, file)).rejects.toThrow("OpenAI did not return valid JSON");
  });

  it("rejects an unexpected body without ok:true", async () => {
    const client = {
      functions: { invoke: vi.fn(async () => ({ data: { message: "Workflow was started" }, error: null })) },
    };
    await expect(importPdf(client, file)).rejects.toThrow("OCR returned an unexpected response");
  });

  it("forwards the document kind as a request header", async () => {
    const client = { functions: { invoke: vi.fn(async () => ({ data: { ok: true }, error: null })) } };
    await importPdf(client, file, { kind: "lab" });
    expect(client.functions.invoke).toHaveBeenCalledWith("formula-ocr", {
      body: expect.any(FormData),
      headers: { "x-ocr-kind": "lab" },
    });
  });

  it("rejects non-PDF files before invoking", async () => {
    const client = { functions: { invoke: vi.fn() } };
    const doc = new File(["x"], "formula.docx");
    await expect(importPdf(client, doc)).rejects.toThrow(
      "Only .pdf files are supported - convert the Word document to PDF first",
    );
    expect(client.functions.invoke).not.toHaveBeenCalled();
  });

  it("rejects files larger than 10 MB", async () => {
    const client = { functions: { invoke: vi.fn() } };
    const big = { name: "big.pdf", size: 11 * 1024 * 1024 } as File;
    await expect(importPdf(client, big)).rejects.toThrow("The PDF is larger than 10 MB");
    expect(client.functions.invoke).not.toHaveBeenCalled();
  });

  it("times out a stalled workflow", async () => {
    const client = { functions: { invoke: vi.fn(() => new Promise<never>(() => {})) } };
    await expect(importPdf(client, file, { timeoutMs: 1 })).rejects.toThrow(
      "Timed out waiting for the OCR workflow - try again or enter the data manually",
    );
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
