import {
  createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode,
} from "react";
import { getSupabase } from "../../lib/supabase";
import { loadProfile, signOut } from "../../lib/auth";
import { useIdleSession } from "../../lib/useIdleSession";

type SessionState =
  | { state: "loading" }
  | { state: "signedOut" }
  | { state: "signedIn"; user: { id: string; email: string }; role: string; pwTemp: boolean };

export interface SessionOps {
  reload(): Promise<void>;
  recovery: boolean;
  clearRecovery(): void;
}

const SessionContext = createContext<SessionState>({ state: "loading" });
const OpsContext = createContext<SessionOps>({
  reload: async () => {}, recovery: false, clearRecovery: () => {},
});

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionState>({ state: "loading" });
  const [recovery, setRecovery] = useState(false);

  const applyUser = useCallback(async (user: { id: string; email?: string }) => {
    try {
      const profile = await loadProfile(user.id);
      setSession({
        state: "signedIn",
        user: { id: user.id, email: user.email ?? "" },
        role: profile?.role ?? "PPIC",
        pwTemp: profile?.pwTemp ?? false,
      });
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
        const profile = await loadProfile(user.id);
        if (!alive) return;
        setSession({
          state: "signedIn",
          user: { id: user.id, email: user.email ?? "" },
          role: profile?.role ?? "PPIC",
          pwTemp: profile?.pwTemp ?? false,
        });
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
      const profile = await loadProfile(s.user.id).catch(() => null);
      if (!alive) return;
      setSession({
        state: "signedIn",
        user: { id: s.user.id, email: s.user.email ?? "" },
        role: profile?.role ?? "PPIC",
        pwTemp: profile?.pwTemp ?? false,
      });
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
