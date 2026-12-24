// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { stripTypeScriptTypes } from "node:module";
import { describe, expect, it, vi } from "vitest";

function edge(saved: Record<string, string>, env: Record<string, string> = {}) {
  let handle!: (request: Request) => Promise<Response>;
  const fetch = vi.fn(async () => new Response(JSON.stringify({ ok: true, customerPo: { poNo: "PO-42", lines: [] } }), { status: 200 }));
  const source = stripTypeScriptTypes(readFileSync(resolve("../supabase/functions/formula-ocr/index.ts"), "utf8"))
    .replace('import { createClient } from "jsr:@supabase/supabase-js@2";', 'const { createClient } = require("supabase");');
  const supabase = {
    auth: {
      getClaims: async (token: string) => token === "session"
        ? { data: { claims: { sub: "marketing-user" } }, error: null }
        : { data: null, error: { message: "invalid JWT" } },
    },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { value: saved }, error: null }) }) }) }),
  };
  runInNewContext(source, {
    exports: {}, require: () => ({ createClient: () => supabase }), Response, fetch,
    Deno: { env: { get: (key: string) => ({ SUPABASE_URL: "https://example.test", SUPABASE_ANON_KEY: "anon", N8N_OCR_TOKEN: "server-only-token", ...env })[key] }, serve: (fn: typeof handle) => { handle = fn; } },
  });
  const request = (kind: string) => {
    const body = new FormData();
    body.append("file", new Blob(["%PDF"], { type: "application/pdf" }), "po.pdf");
    return new Request("https://example.test/functions/v1/formula-ocr", { method: "POST", headers: { Authorization: "Bearer session", "x-ocr-kind": kind }, body });
  };
  return { handle, fetch, request };
}

describe("PDF import edge routing", () => {
  it("rejects an invalid session before calling n8n", async () => {
    const e = edge({ formula: "https://example.test/formula" });
    const body = new FormData();
    body.append("file", new Blob(["%PDF"], { type: "application/pdf" }), "po.pdf");
    const req = new Request("https://example.test/functions/v1/formula-ocr", {
      method: "POST", headers: { Authorization: "Bearer bad", "x-ocr-kind": "formula" }, body,
    });
    const response = await e.handle(req);
    expect(response.status).toBe(401);
    expect(e.fetch).not.toHaveBeenCalled();
  });

  it("routes customer POs to the saved webhook with the token only on the upstream request", async () => {
    const e = edge({ formula: "https://example.test/formula", customerPo: "https://example.test/customer-po" });
    const response = await e.handle(e.request("customerPo"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, customerPo: { poNo: "PO-42", lines: [] } });
    expect(e.fetch).toHaveBeenCalledWith("https://example.test/customer-po", expect.objectContaining({
      headers: expect.objectContaining({
        "X-Astoria-Token": "server-only-token",
        "Content-Type": expect.stringContaining("multipart/form-data; boundary="),
      }),
      body: expect.any(ReadableStream),
    }));
    expect(response.headers.has("X-Astoria-Token")).toBe(false);
  });

  it("falls back to the Customer PO server secret when the saved URL is blank", async () => {
    const e = edge({ customerPo: "" }, { N8N_OCR_CUSTOMER_PO_URL: "https://example.test/customer-po-default" });
    expect((await e.handle(e.request("customerPo"))).status).toBe(200);
    expect(e.fetch).toHaveBeenCalledWith("https://example.test/customer-po-default", expect.anything());
  });

  it("does not send a customer PO to the formula webhook when unconfigured", async () => {
    const e = edge({ formula: "https://example.test/formula" });
    const response = await e.handle(e.request("customerPo"));
    expect(response.status).toBe(503);
    expect(e.fetch).not.toHaveBeenCalled();
  });

  it("keeps existing document kinds on their own webhooks", async () => {
    for (const kind of ["formula", "lab", "stab", "machine", "packaging"]) {
      const e = edge({ [kind]: `https://example.test/${kind}` });
      expect((await e.handle(e.request(kind))).status).toBe(200);
      expect(e.fetch).toHaveBeenCalledWith(`https://example.test/${kind}`, expect.anything());
    }
  });

  it("falls back to the Packaging FPS server secret and refuses unconfigured packaging imports", async () => {
    const fallback = edge({ packaging: "" }, { N8N_OCR_PACKAGING_URL: "https://example.test/packaging-default" });
    expect((await fallback.handle(fallback.request("packaging"))).status).toBe(200);
    expect(fallback.fetch).toHaveBeenCalledWith("https://example.test/packaging-default", expect.anything());

    const missing = edge({ formula: "https://example.test/formula" });
    const res = await missing.handle(missing.request("packaging"));
    expect(res.status).toBe(503);
    expect(missing.fetch).not.toHaveBeenCalled();
  });
});
