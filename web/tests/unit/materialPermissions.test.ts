import { describe, expect, it } from "vitest";
import { defaultPermsForRole } from "../../src/lib/permissions";
import { pickActiveMaterialTab, writableCategoryOptions } from "../../src/features/materials/access";

describe("material sub-tab access helpers", () => {
  it("keeps active tab if visible, otherwise falls back to first visible tab", () => {
    expect(pickActiveMaterialTab("rm", ["pkg", "aux"])).toBe("pkg");
    expect(pickActiveMaterialTab("premix", ["rm", "premix", "sfg"])).toBe("premix");
    expect(pickActiveMaterialTab("rm", [])).toBe("rm");
  });

  it("restricts writable category options to sub-tabs with write permission", () => {
    const rndFormula = defaultPermsForRole("RND Formula");
    const formulaCodes = writableCategoryOptions(rndFormula, false).map(([code]) => code);
    expect(formulaCodes).toEqual(["RM-INT", "RM-EXT", "RM-IMP", "PREMIX", "SFG"]);

    const rndPkg = defaultPermsForRole("RND Packaging");
    const pkgCodes = writableCategoryOptions(rndPkg, false).map(([code]) => code);
    expect(pkgCodes).toEqual(["PKG-INT", "PKG-EXT", "PKG-IMP"]);

    const adminCodes = writableCategoryOptions(defaultPermsForRole("Admin"), true).map(([code]) => code);
    expect(adminCodes).toHaveLength(9);
  });
});
