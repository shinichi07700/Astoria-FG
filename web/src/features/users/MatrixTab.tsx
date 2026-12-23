import { Fragment, useMemo, useState } from "react";
import {
  NON_ADMIN_ROLES,
  PERM_DEFS,
  cyclePermLevel,
  type NonAdminRole,
  type PermDef,
  type PermKey,
  type PermLevel,
  type PermMap,
} from "../../lib/permissions";
import { Btn, Card, Select, TextInput } from "../../ui/primitives";
import { countDeptLevels, diffMatrix } from "./rules";

export type RoleMatrix = Record<NonAdminRole, PermMap>;

interface MatrixTabProps {
  matrix: RoleMatrix;
  savedMatrix: RoleMatrix;
  migrated: boolean;
  saving: boolean;
  onCycle(role: NonAdminRole, key: PermKey, next: PermLevel): void;
  onDiscard(): void;
  onSave(): void;
}

const LEVEL_LABEL: Record<PermLevel, string> = {
  none: "—",
  view: "View",
  write: "Write",
};

const GROUPS = Array.from(new Set(PERM_DEFS.map((d) => d.group)));
const GROUP_OPTIONS: [string, string][] = [["", "All groups"], ...GROUPS.map((g) => [g, g] as [string, string])];

export function MatrixTab(props: MatrixTabProps) {
  const [search, setSearch] = useState("");
  const [groupFilter, setGroupFilter] = useState("");

  const dirtyCells = useMemo(
    () => diffMatrix(props.savedMatrix, props.matrix),
    [props.savedMatrix, props.matrix],
  );
  const dirtySet = useMemo(
    () => new Set(dirtyCells.map((c) => `${c.role}::${c.perm_key}`)),
    [dirtyCells],
  );

  const groupedDefs = useMemo(() => {
    const q = search.trim().toLowerCase();
    const groups: { group: string; items: PermDef[] }[] = [];
    for (const group of GROUPS) {
      if (groupFilter && group !== groupFilter) continue;
      const items = (PERM_DEFS as readonly PermDef[]).filter((d) => {
        if (d.group !== group) return false;
        if (!q) return true;
        return d.label.toLowerCase().includes(q)
          || d.group.toLowerCase().includes(q)
          || (d.hint ?? "").toLowerCase().includes(q);
      });
      if (items.length) groups.push({ group, items });
    }
    return groups;
  }, [search, groupFilter]);

  return (
    <>
      {!props.migrated && (
        <div className="access-banner">
          <span>
            Dynamic permission tables are not migrated yet. Showing built-in defaults — run migration
            {" "}<code>031_dynamic_permissions.sql</code> before saving changes.
          </span>
        </div>
      )}
      <div className="access-banner access-banner--info">
        <span>
          Click any cell to cycle <b>—</b> (Hidden) → <b>View</b> (Read-only) → <b>Write</b> (Create / Edit / Delete).
          <b> Admin</b> is omitted from this grid and always retains full access to every tab.
        </span>
      </div>
      <Card title="Department default permissions" hint="11 departments × 25 tabs & material sub-tabs" tight>
        <div className="matrix-toolbar">
          <div className="matrix-filters">
            <TextInput
              placeholder="Filter tab or sub-tab..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <Select options={GROUP_OPTIONS} value={groupFilter} onChange={setGroupFilter} />
          </div>
          <div className="matrix-actions">
            <span className="matrix-legend">
              <span className="matrix-legend-item"><i className="lvl-dot lvl-none" /> Hidden</span>
              <span className="matrix-legend-item"><i className="lvl-dot lvl-view" /> View</span>
              <span className="matrix-legend-item"><i className="lvl-dot lvl-write" /> Write</span>
            </span>
            {dirtyCells.length > 0 && (
              <span className="matrix-dirty-badge">
                {dirtyCells.length} unsaved {dirtyCells.length === 1 ? "change" : "changes"}
              </span>
            )}
            <Btn disabled={dirtyCells.length === 0 || props.saving} onClick={props.onDiscard}>
              Discard
            </Btn>
            <Btn
              variant="primary"
              disabled={!props.migrated || dirtyCells.length === 0 || props.saving}
              onClick={props.onSave}
            >
              {props.saving ? "Saving..." : "Save Matrix"}
            </Btn>
          </div>
        </div>

        <div className="matrix-wrap">
          <table className="matrix-tbl">
            <thead>
              <tr>
                <th className="sticky-col">Tab / Sub-tab</th>
                {NON_ADMIN_ROLES.map((role) => {
                  const counts = countDeptLevels(props.matrix[role]);
                  return (
                    <th key={role}>
                      <span className="matrix-dept-name">{role}</span>
                      <span className="matrix-dept-counts" title={`${counts.write} Write, ${counts.view} View, ${counts.none} Hidden`}>
                        <b>{counts.write}W</b> · <em>{counts.view}V</em>
                      </span>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {groupedDefs.length === 0 ? (
                <tr>
                  <td colSpan={NON_ADMIN_ROLES.length + 1} className="empty">
                    No tabs match your filter.
                  </td>
                </tr>
              ) : groupedDefs.map(({ group, items }) => (
                <Fragment key={group}>
                  <tr className="matrix-group-row">
                    <td className="sticky-col">{group}</td>
                    <td colSpan={NON_ADMIN_ROLES.length} />
                  </tr>
                  {items.map((def) => (
                    <tr key={def.key}>
                      <td className="sticky-col">
                        <span className="matrix-row-label">{def.label}</span>
                        {def.hint && <span className="matrix-row-hint">{def.hint}</span>}
                      </td>
                      {NON_ADMIN_ROLES.map((role) => {
                        const lvl = props.matrix[role][def.key];
                        const isDirty = dirtySet.has(`${role}::${def.key}`);
                        const next = cyclePermLevel(lvl, def.maxLevel);
                        return (
                          <td key={role}>
                            <button
                              type="button"
                              className={`matrix-cell-btn lvl-${lvl}${isDirty ? " is-dirty" : ""}`}
                              title={`${role} — ${def.label}: ${lvl} (click for ${next})`}
                              onClick={() => props.onCycle(role, def.key, next)}
                            >
                              {LEVEL_LABEL[lvl]}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
