export function unitForCategory(category: string): string {
  return /^(PKG|AUX|PM$|AX$)/.test(category) ? "pcs" : "gr";
}
