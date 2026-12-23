import { CATEGORY_OPTIONS, materialTabFor, type MaterialTabId } from "../../lib/categories";
import { canWriteMaterialTab, type PermMap } from "../../lib/permissions";

export function pickActiveMaterialTab(
  current: MaterialTabId,
  visible: readonly MaterialTabId[],
): MaterialTabId {
  if (!visible.length) return current;
  return visible.includes(current) ? current : visible[0];
}

export function writableCategoryOptions(perms: PermMap, isAdmin: boolean): [string, string][] {
  return CATEGORY_OPTIONS.filter(([code]) => canWriteMaterialTab(perms, materialTabFor(code), isAdmin));
}
