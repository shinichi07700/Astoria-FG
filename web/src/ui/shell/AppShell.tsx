import type { ReactNode } from "react";
import { canOpenNav, NAV, type NavId } from "./nav";
import type { PermMap } from "../../lib/permissions";
import { SyncChip } from "../../store/StoreProvider";
import { AccountChip, SignOutButton } from "../../features/auth/AccountModal";
import { Logo } from "../Logo";
import "./shell.css";

export function AppShell(props: {
  role: string;
  perms?: PermMap;
  current: NavId;
  onNavigate: (id: NavId) => void;
  children: ReactNode;
}) {
  const items = NAV.filter((n) => canOpenNav(n.id, props.role, props.perms));
  let lastGroup = "";
  return (
    <div className="shell">
      <header className="shell__top">
        <Logo className="shell__brand" />
        <div className="shell__top-right">
          <AccountChip />
          <SignOutButton />
        </div>
      </header>
      <nav className="shell__nav" aria-label="Main">
        {items.map((n) => {
          const showGroup = n.group !== lastGroup;
          lastGroup = n.group;
          return (
            <div key={n.id}>
              {showGroup && <div className="nav-group-label">{n.group}</div>}
              <button
                type="button"
                className={"nav-btn" + (props.current === n.id ? " nav-btn--active" : "")}
                onClick={() => props.onNavigate(n.id)}
              >
                {n.label}
              </button>
            </div>
          );
        })}
      </nav>
      <div className="shell__view">{props.children}</div>
      <SyncChip />
    </div>
  );
}
