const CATEGORIES: { code: string; label: string; defaultUnit: string }[] = [
  { code: "RM-INT", label: "Raw material — internal", defaultUnit: "kg" },
  { code: "RM-EXT", label: "Raw material — external", defaultUnit: "kg" },
  { code: "RM-IMP", label: "Raw material — import", defaultUnit: "kg" },
  { code: "PKG-INT", label: "Packaging — internal", defaultUnit: "pcs" },
  { code: "PKG-EXT", label: "Packaging — external", defaultUnit: "pcs" },
  { code: "PKG-IMP", label: "Packaging — import", defaultUnit: "pcs" },
  { code: "PREMIX", label: "Premix", defaultUnit: "kg" },
  { code: "AUX-QA", label: "Auxiliary QA/QC", defaultUnit: "" },
  { code: "SFG", label: "SFG", defaultUnit: "kg" },
];

export const CATEGORY_OPTIONS: [string, string][] = CATEGORIES.map(({ code, label }) => [code, label]);

export const CATEGORY_LABEL: Record<string, string> = Object.fromEntries(
  CATEGORIES.map(({ code, label }) => [code, label]),
);

export const UOM_OPTIONS: [string, string][] = [
  ["kg", "kg"], ["gr", "gr"], ["pcs", "pcs"], ["L", "L"], ["ml", "ml"],
];

export const FORMULA_CATEGORIES = new Set(["RM-INT", "RM-EXT", "RM-IMP", "PREMIX", "SFG"]);

export const PACKAGING_CATEGORIES = new Set(["PKG-INT", "PKG-EXT", "PKG-IMP", "AUX-QA"]);

export function defaultUnitForCategory(code: string): string {
  return CATEGORIES.find((c) => c.code === code)?.defaultUnit ?? "";
}

export function categoryOptionsFor(code: string): [string, string][] {
  return CATEGORY_OPTIONS.some(([known]) => known === code) ? CATEGORY_OPTIONS : [[code, code], ...CATEGORY_OPTIONS];
}

export type MaterialTabId = "rm" | "pkg" | "premix" | "sfg" | "aux" | "other";

export const MATERIAL_TABS: { id: Exclude<MaterialTabId, "other">; label: string }[] = [
  { id: "rm", label: "Raw Material" },
  { id: "pkg", label: "Packaging" },
  { id: "premix", label: "Premix" },
  { id: "sfg", label: "SFG" },
  { id: "aux", label: "Auxiliary QA/QC" },
];

export function materialTabFor(code: string): MaterialTabId {
  if (code.startsWith("RM-")) return "rm";
  if (code.startsWith("PKG-")) return "pkg";
  if (code === "PREMIX") return "premix";
  if (code === "SFG") return "sfg";
  if (code === "AUX-QA") return "aux";
  return "other";
}
