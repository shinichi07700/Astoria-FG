export function normalizePrint(text: string): string {
  return String(text ?? "")
    .replace(/PT ASTORIA PRIMA\s*-\s*generated[\s\S]*$/i, "PT ASTORIA PRIMA")
    .replace(/\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2})?/g, "TIMESTAMP")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
