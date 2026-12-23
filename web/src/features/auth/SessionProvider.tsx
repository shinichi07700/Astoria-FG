import {
  createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode,
} from "react";
import { getSupabase } from "../../lib/supabase";
import { loadProfile, signOut } from "../../lib/auth";
import { defaultPermsForRole, loadMyPermissions, type PermMap } from "../../lib/permissions";
import { useIdleSession } from "../../lib/useIdleSession";

type SignedInState = {
  state: "signedIn";
  user: { id: string; email: string };
  role: string;
  pwTemp: boolean;
  perms: PermMap;
};

type SessionState =
  | { state: "loading" }
  | { state: "signedOut" }
  | SignedInState;

export interface SessionOps {
  reload(): Promise<void>;
  recovery: boolean;
  clearRecovery(): void;
}

const SessionContext = createContext<SessionState>({ state: "loading" });
const OpsContext = createContext<SessionOps>({
  reload: async () => {}, recovery: false, clearRecovery: () => {},
});

async function loadUserSession(user: { id: string; email?: string }): Promise<SignedInState> {
  const profile = await loadProfile(user.id);
  const role = profile?.role ?? "PPIC";
  const perms = await loadMyPermissions(user.id, role).catch(() => defaultPermsForRole(role));
  return {
    state: "signedIn",
    user: { id: user.id, email: user.email ?? "" },
    role,
    pwTemp: profile?.pwTemp ?? false,
    perms,
  };
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionState>({ state: "loading" });
  const [recovery, setRecovery] = useState(false);

  const applyUser = useCallback(async (user: { id: string; email?: string }) => {
    try {
      setSession(await loadUserSession(user));
    } catch {
      setSession({ state: "signedOut" });
    }
  }, []);

  const reload = useCallback(async () => {
    const { data } = await getSupabase().auth.getSession();
    const user = data.session?.user;
    if (!user) return setSession({ state: "signedOut" });
    await applyUser(user);
  }, [applyUser]);

  useEffect(() => {
    let alive = true;
    getSupabase().auth.getSession().then(async ({ data }) => {
      if (!alive) return;
      const user = data.session?.user;
      if (!user) return setSession({ state: "signedOut" });
      try {
        const next = await loadUserSession(user);
        if (alive) setSession(next);
      } catch {
        if (alive) setSession({ state: "signedOut" });
      }
    });
    const { data: sub } = getSupabase().auth.onAuthStateChange(async (event, s) => {
      if (event === "PASSWORD_RECOVERY") setRecovery(true);
      if (!s?.user) {
        setRecovery(false);
        setSession({ state: "signedOut" });
        return;
      }
      const next = await loadUserSession(s.user).catch(async () => ({
        state: "signedIn" as const,
        user: { id: s.user.id, email: s.user.email ?? "" },
        role: "PPIC",
        pwTemp: false,
        perms: defaultPermsForRole("PPIC"),
      }));
      if (alive) setSession(next);
    });
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  useIdleSession(() => { void signOut(); setSession({ state: "signedOut" }); });

  const ops = useMemo<SessionOps>(
    () => ({ reload, recovery, clearRecovery: () => setRecovery(false) }),
    [reload, recovery],
  );

  return (
    <SessionContext.Provider value={session}>
      <OpsContext.Provider value={ops}>{children}</OpsContext.Provider>
    </SessionContext.Provider>
  );
}

export function useSession() {
  return useContext(SessionContext);
}

export function useSessionOps() {
  return useContext(OpsContext);
}
