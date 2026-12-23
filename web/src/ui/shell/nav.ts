import { canOpenNavWithPerms, defaultPermsForRole, type PermMap } from "../../lib/permissions";

export const NAV = [
  { id: "dashboard", label: "Dashboard", group: "Overview" },
  { id: "fg", label: "Master F/G", group: "Master Data" },
  { id: "materials", label: "Master Material", group: "Master Data" },
  { id: "customers", label: "Master Customer", group: "Master Data" },
  { id: "sales", label: "Master Sales", group: "Master Data" },
  { id: "brands", label: "Master Brand", group: "Master Data" },
  { id: "suppliers", label: "Master Supplier", group: "Master Data" },
  { id: "formulas", label: "Master Formula", group: "Master Data" },
  { id: "formulators", label: "Master Formulator", group: "Master Data" },
  { id: "packagings", label: "Master Packaging", group: "Master Data" },
  { id: "customer-po", label: "Customer PO", group: "Sales" },
  { id: "so", label: "Sales Order", group: "Sales" },
  { id: "bom", label: "Bill of Material", group: "PPIC" },
  { id: "ppic", label: "PPIC Netting", group: "PPIC" },
  { id: "sim", label: "Order Simulation", group: "PPIC" },
  { id: "requests", label: "MR / PR Documents", group: "PPIC" },
  { id: "purchasing", label: "Purchasing", group: "Supply Chain" },
  { id: "warehouse", label: "Warehouse / Stock", group: "Supply Chain" },
  { id: "logistics", label: "FG & Logistics", group: "Supply Chain" },
  { id: "production", label: "Production", group: "Production" },
  { id: "qa", label: "QA / QC", group: "Production" },
  { id: "recode", label: "SKU Recode", group: "Control" },
  { id: "audit", label: "Audit Log", group: "Control" },
  { id: "users", label: "Master User", group: "Control" },
  { id: "settings", label: "Settings & Data", group: "Control" },
] as const;

export type NavItem = (typeof NAV)[number];
export type NavId = NavItem["id"];

export function canOpenNav(id: NavId, role: string, perms?: PermMap): boolean {
  return canOpenNavWithPerms(id, role, perms ?? defaultPermsForRole(role));
}
