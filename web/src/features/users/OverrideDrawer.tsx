import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { ProfileRow } from "../../lib/auth";
import {
  PERM_DEFS,
  type PermDef,
  type PermKey,
  type PermLevel,
  type PermMap,
} from "../../lib/permissions";
import { Btn, Tag } from "../../ui/primitives";
import { diffUserOverrides } from "./rules";

interface OverrideDrawerProps {
  user: ProfileRow;
  deptPerms: PermMap;
  savedOverrides: Partial<Record<PermKey, PermLevel>>;
  migrated: boolean;
  saving: boolean;
  onClose(): void;
  onSave(upserts: { perm_key: PermKey; level: PermLevel }[], deleteKeys: PermKey[]): void;
}

const GROUPS = Array.from(new Set(PERM_DEFS.map((d) => d.group)));

const SHORT_LEVEL: Record<PermLevel, string> = {
  none: "—",
  view: "V",
  write: "W",
};

export function OverrideDrawer(props: OverrideDrawerProps) {
  const [draft, setDraft] = useState<Partial<Record<PermKey, PermLevel>>>(() => ({ ...props.savedOverrides }));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") props.onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [props.onClose]);

  const diff = useMemo(
    () => diffUserOverrides(props.savedOverrides, draft),
    [props.savedOverrides, draft],
  );
  const pendingCount = diff.upserts.length + diff.deleteKeys.length;
  const activeOverrideCount = Object.keys(draft).length;

  function setOverride(key: PermKey, level: PermLevel | undefined) {
    setDraft((prev) => {
      const next = { ...prev };
      if (level === undefined) delete next[key];
      else next[key] = level;
      return next;
    });
  }

  return createPortal(
    <div
      className="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Access overrides for ${props.user.email || props.user.full_name}`}
      onClick={(e) => { if (e.target === e.currentTarget) props.onClose(); }}
    >
      <div className="override-drawer">
        <div className="drawer-head">
          <div className="drawer-head-top">
            <div>
              <h3>{props.user.full_name || "(Unnamed staff)"}</h3>
              <div className="drawer-sub">{props.user.email || props.user.id}</div>
            </div>
            <Btn onClick={props.onClose}>Close</Btn>
          </div>
          <div className="drawer-meta">
            <div className="drawer-meta-tags">
              <Tag>{props.user.role}</Tag>
              <span className={activeOverrideCount ? "override-pill override-pill--custom" : "override-pill override-pill--inherit"}>
                {activeOverrideCount
                  ? `${activeOverrideCount} ${activeOverrideCount === 1 ? "override" : "overrides"}`
                  : "Inherits dept defaults"}
              </span>
            </div>
            <Btn disabled={activeOverrideCount === 0 || props.saving} onClick={() => setDraft({})}>
              Reset all to dept
            </Btn>
          </div>
        </div>

        <div className="drawer-body">
          {!props.migrated && (
            <div className="access-banner">
              <span>Run migration <code>031_dynamic_permissions.sql</code> before saving per-email overrides.</span>
            </div>
          )}
          {GROUPS.map((group) => {
            const defs = (PERM_DEFS as readonly PermDef[]).filter((d) => d.group === group);
            return (
              <div className="drawer-group" key={group}>
                <div className="drawer-group-title">{group}</div>
                {defs.map((def) => {
                  const deptLvl = props.deptPerms[def.key];
                  const override = draft[def.key];
                  const isCustom = override !== undefined;
                  return (
                    <div className={`drawer-row${isCustom ? " is-overridden" : ""}`} key={def.key}>
                      <div className="drawer-row-info">
                        <span className="drawer-row-label">{def.label}</span>
                        {def.hint && <span className="drawer-row-hint">{def.hint}</span>}
                      </div>
                      <div className="seg-group" role="group" aria-label={def.label}>
                        <button
                          type="button"
                          className={`seg-btn seg-dept${!isCustom ? " active" : ""}`}
                          title={`Inherit department default (${deptLvl})`}
                          onClick={() => setOverride(def.key, undefined)}
                        >
                          Dept ({SHORT_LEVEL[deptLvl]})
                        </button>
                        <button
                          type="button"
                          className={`seg-btn seg-none${override === "none" ? " active" : ""}`}
                          onClick={() => setOverride(def.key, "none")}
                        >
                          None
                        </button>
                        <button
                          type="button"
                          className={`seg-btn seg-view${override === "view" ? " active" : ""}`}
                          onClick={() => setOverride(def.key, "view")}
                        >
                          View
                        </button>
                        {def.maxLevel === "write" && (
                          <button
                            type="button"
                            className={`seg-btn seg-write${override === "write" ? " active" : ""}`}
                            onClick={() => setOverride(def.key, "write")}
                          >
                            Write
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>

        <div className="drawer-foot">
          <span className="drawer-foot-status">
            {pendingCount > 0
              ? `${pendingCount} unsaved ${pendingCount === 1 ? "change" : "changes"}`
              : "No pending changes"}
          </span>
          <div className="btn-row">
            <Btn disabled={props.saving} onClick={props.onClose}>Cancel</Btn>
            <Btn
              variant="primary"
              disabled={!props.migrated || pendingCount === 0 || props.saving}
              onClick={() => props.onSave(diff.upserts, diff.deleteKeys)}
            >
              {props.saving ? "Saving..." : "Save Overrides"}
            </Btn>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
