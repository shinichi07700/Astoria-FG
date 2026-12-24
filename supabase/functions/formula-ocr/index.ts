import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": Deno.env.get("APP_ORIGIN") ?? "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-ocr-kind",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const authorization = req.headers.get("Authorization") ?? "";
  if (!authorization) return json({ error: "missing bearer token" }, 401);

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: authorization } } },
  );
  const kindHeader = req.headers.get("x-ocr-kind") ?? "formula";
  const kind = ["formula", "lab", "stab", "machine", "customerPo", "packaging"].includes(kindHeader) ? kindHeader : "formula";
  const envByKind: Record<string, string | undefined> = {
    formula: Deno.env.get("N8N_OCR_URL"),
    lab: Deno.env.get("N8N_OCR_LAB_URL"),
    stab: Deno.env.get("N8N_OCR_STAB_URL"),
    machine: Deno.env.get("N8N_OCR_MACHINE_URL"),
    customerPo: Deno.env.get("N8N_OCR_CUSTOMER_PO_URL"),
    packaging: Deno.env.get("N8N_OCR_PACKAGING_URL"),
  };
  const token = authorization.replace(/^Bearer\s+/i, "");
  const [{ data: claimsData, error }, { data: ocrRow }] = await Promise.all([
    supabase.auth.getClaims(token),
    supabase.from("meta_kv").select("value").eq("key", "ocr_webhooks").maybeSingle(),
  ]);
  if (error || !claimsData?.claims?.sub) return json({ error: "invalid session" }, 401);

  const savedValue = ocrRow?.value as unknown;
  const saved = savedValue && typeof savedValue === "object" && !Array.isArray(savedValue)
    ? savedValue as Record<string, unknown>
    : {};
  const savedUrl = typeof saved[kind] === "string" ? saved[kind].trim() : "";
  const upstreamUrl = savedUrl || envByKind[kind];
  const upstreamToken = Deno.env.get("N8N_OCR_TOKEN");
  if (!upstreamUrl || !upstreamToken) return json({ error: `${kind} OCR is not configured` }, 503);
  const contentType = req.headers.get("content-type");
  if (!contentType || !req.body) return json({ error: "missing request body" }, 400);

  const upstream = await fetch(upstreamUrl, {
    method: "POST",
    headers: { "X-Astoria-Token": upstreamToken, "Content-Type": contentType },
    body: req.body,
  });
  const text = await upstream.text();
  return new Response(text, {
    status: upstream.status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
});

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}
