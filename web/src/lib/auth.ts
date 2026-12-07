import { getSupabase } from "./supabase";
import { canOpenNav, type NavId } from "../ui/shell/nav";

export function resolveRole(profile: { role?: string | null } | null): string {
  return profile?.role || "PPIC";
}

export function routerBasepath(baseUrl: string): string {
  const trimmed = baseUrl.replace(/\/$/, "");
  return trimmed === "" ? "/" : trimmed;
}

export function canOpenRoute(id: NavId, role: string): boolean {
  return canOpenNav(id, role);
}

export async function signIn(email: string, password: string) {
  const { error } = await getSupabase().auth.signInWithPassword({ email, password });
  if (error) throw error;
}

export function signOut() {
  return getSupabase().auth.signOut();
}

export async function loadProfile(userId: string) {
  const { data, error } = await getSupabase()
    .from("profiles")
    .select("role, full_name, email")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return { role: resolveRole(data), fullName: data.full_name ?? "", email: data.email ?? "" };
}
