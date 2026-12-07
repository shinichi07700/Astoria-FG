/* ============================================================
   SUPABASE CONFIG
   Paste your project credentials here (Supabase Dashboard >
   Project Settings > API). The anon key is safe to embed in
   client code because Row Level Security protects the data.
   Leave both empty to keep running in local-only mode.
   ============================================================ */
window.ASTORIA_SUPABASE = {
  url: "https://txruugumfhnnqimvrmsp.supabase.co",
  anonKey: "sb_publishable_otmowujHcjNdHyqR-ostMg_7sP0N06u"
};

/* Formula PDF import (n8n + OpenAI). Fill both values after importing
   integrations/n8n/formula-ocr.workflow.json - see that folder's README.
   When either value is empty the "Import from PDF" button stays hidden.
   The token is client-visible by design (internal tool; rotate if leaked). */
window.ASTORIA_OCR = {
  webhookUrl: "https://n8n-bdghopjw19dv.eu1.sumopod.my.id/webhook/astoria/formula-ocr",   /* e.g. https://<n8n-host>/webhook/astoria/formula-ocr */
  token: "1234567890"         /* X-Astoria-Token Header Auth value */
};
