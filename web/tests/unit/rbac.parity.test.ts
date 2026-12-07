import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import {
  DASH_ENTITIES, FG_EDITOR_ROLES, FG_FIELD_RIGHTS, MASTER_EDITORS,
  PPIC_PLANNERS, ROLES, SO_EDITORS, STATES,
} from "../../src/lib/rbac";

function loadLegacy() {
  const file = path.resolve(process.cwd(), "..", "assets", "js", "rbac.js");
  const sandbox: { window: Record<string, unknown> } = { window: {} };
  vm.runInNewContext(readFileSync(file, "utf8"), sandbox);
  return sandbox.window.RBAC as Record<string, unknown>;
}

describe("rbac parity with assets/js/rbac.js", () => {
  const legacy = loadLegacy();
  it.each(["ROLES", "FG_EDITOR_ROLES", "FG_FIELD_RIGHTS", "MASTER_EDITORS",
    "SO_EDITORS", "PPIC_PLANNERS", "STATES", "DASH_ENTITIES"])(
    "matches %s",
    (key) => {
      const ported: Record<string, unknown> = {
        ROLES, FG_EDITOR_ROLES, FG_FIELD_RIGHTS, MASTER_EDITORS,
        SO_EDITORS, PPIC_PLANNERS, STATES, DASH_ENTITIES,
      };
      expect(ported[key]).toEqual(legacy[key]);
    },
  );
});
