import {
  createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore,
  type ReactNode,
} from "react";
import { createStore, type StoreApi } from "../lib/store/createStore";
import type { Db } from "../lib/store/types";
import type { SyncStatus } from "../lib/sync/engine";
import type { createSyncEngine } from "../lib/sync/engine";
import { startCloudSync, type CloudUser } from "../lib/sync/bootstrap";
import { getSupabase } from "../lib/supabase";
import { createRbac } from "../lib/rbac";
import { useSession } from "../features/auth/SessionProvider";

export const SYNC_LABEL: Record<SyncStatus, string> = {
  local: "Local only",
  login: "Sign in",
  syncing: "Syncing…",
  cloud: "Cloud synced",
  offline: "Offline — queued",
};

const StoreContext = createContext<StoreApi | null>(null);
const StatusContext = createContext<SyncStatus>("local");
type SyncEngine = ReturnType<typeof createSyncEngine>;
const EngineContext = createContext<SyncEngine | null | undefined>(undefined);

export function CloudStoreProvider({ user, children }: { user: CloudUser; children: ReactNode }) {
  const [store] = useState(() => createStore());
  const [status, setStatus] = useState<SyncStatus>("local");
  const [engine, setEngine] = useState<SyncEngine | null>(null);

  useEffect(() => {
    let cancelled = false;
    let detach = () => {};
    startCloudSync({ store, user, client: getSupabase(), alive: () => !cancelled })
      .then((result) => {
        if (cancelled) return;
        setStatus(result.pullFailed ? "offline" : result.engine.status());
        setEngine(result.engine);
        detach = result.engine.onChange(setStatus);
      })
      .catch(() => { if (!cancelled) setStatus("offline"); });
    return () => { cancelled = true; detach(); };
  }, [store, user.name, user.email, user.role]);

  return (
    <StoreContext.Provider value={store}>
      <EngineContext.Provider value={engine}>
        <StatusContext.Provider value={status}>{children}</StatusContext.Provider>
      </EngineContext.Provider>
    </StoreContext.Provider>
  );
}

export function useStore(): StoreApi {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useStore must be used inside CloudStoreProvider");
  return store;
}

export function useSyncEngine(): SyncEngine | null {
  const engine = useContext(EngineContext);
  if (engine === undefined) throw new Error("useSyncEngine must be used inside CloudStoreProvider");
  return engine;
}

export function useDb(): Db {
  const store = useStore();
  /* Re-render on every version bump, then read the mutable db snapshot. */
  useSyncExternalStore(store.subscribe, store.version, store.version);
  return store.get();
}

const noopSubscribe = () => () => {};
const zeroVersion = () => 0;

/* Same as useDb but tolerates a missing provider (shell chrome in isolated tests). */
export function useOptionalDb(): Db | null {
  const store = useContext(StoreContext);
  useSyncExternalStore(
    store ? store.subscribe : noopSubscribe,
    store ? store.version : zeroVersion,
    store ? store.version : zeroVersion,
  );
  return store ? store.get() : null;
}

export function useRbac(): ReturnType<typeof createRbac> {
  const session = useSession();
  const role = session.state === "signedIn" ? session.role : "PPIC";
  const perms = session.state === "signedIn" ? session.perms : undefined;
  return useMemo(() => createRbac(role, perms), [role, perms]);
}

export function useSyncStatus(): SyncStatus {
  return useContext(StatusContext);
}

export function SyncChip(props: { status?: SyncStatus }) {
  const ctx = useSyncStatus();
  const status = props.status ?? ctx;
  return <div className={`sync-chip ${status}`}>{SYNC_LABEL[status]}</div>;
}
