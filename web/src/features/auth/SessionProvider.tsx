import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { getSupabase } from "../../lib/supabase";
import { loadProfile, signOut } from "../../lib/auth";
import { useIdleSession } from "../../lib/useIdleSession";

type SessionState =
  | { state: "loading" }
  | { state: "signedOut" }
  | { state: "signedIn"; user: { id: string; email: string }; role: string };

const SessionContext = createContext<SessionState>({ state: "loading" });

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionState>({ state: "loading" });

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
        });
      } catch {
        if (alive) setSession({ state: "signedOut" });
      }
    });
    const { data: sub } = getSupabase().auth.onAuthStateChange(async (_event, s) => {
      if (!s?.user) {
        setSession({ state: "signedOut" });
        return;
      }
      const profile = await loadProfile(s.user.id).catch(() => null);
      if (!alive) return;
      setSession({
        state: "signedIn",
        user: { id: s.user.id, email: s.user.email ?? "" },
        role: profile?.role ?? "PPIC",
      });
    });
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  useIdleSession(() => { void signOut(); setSession({ state: "signedOut" }); });

  return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>;
}

export function useSession() {
  return useContext(SessionContext);
}
