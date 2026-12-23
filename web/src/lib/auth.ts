import { getSupabase } from "./supabase";
import { canOpenNav, type NavId } from "../ui/shell/nav";
import type { PermMap } from "./permissions";

export interface ProfileRow {
  id: string;
  email: string;
  full_name: string;
  emp_id: string;
  role: string;
  updated_at: string;
  pw_temp: boolean;
}

interface Result<T> {
  data: T | null;
  error: { message: string } | null;
}

export interface ProfilesQuery {
  eq(column: string, value: string): { maybeSingle(): PromiseLike<Result<Partial<ProfileRow>>> };
  order(column: string, opts: { ascending: boolean }): PromiseLike<Result<ProfileRow[]>>;
}

export interface ProfilesClient {
  auth: {
    signInWithPassword(creds: { email: string; password: string }): PromiseLike<Result<unknown>>;
    updateUser(attrs: { password: string }): PromiseLike<Result<unknown>>;
    resetPasswordForEmail(email: string, opts: { redirectTo: string }): PromiseLike<Result<unknown>>;
  };
  from(table: "profiles"): {
    select(columns: string): ProfilesQuery;
    upsert(row: Record<string, unknown>): PromiseLike<Result<unknown>>;
  };
}

export type AuthOnly = Pick<ProfilesClient, "auth">;

const PROFILE_COLUMNS = "id, email, full_name, emp_id, role, updated_at, pw_temp";

function api(client?: ProfilesClient): ProfilesClient {
  return client ?? (getSupabase() as unknown as ProfilesClient);
}

function authApi(client?: AuthOnly): AuthOnly {
  return client ?? (getSupabase() as unknown as AuthOnly);
}

export function resolveRole(profile: { role?: string | null } | null): string {
  return profile?.role || "PPIC";
}

export function routerBasepath(baseUrl: string): string {
  const trimmed = baseUrl.replace(/\/$/, "");
  return trimmed === "" ? "/" : trimmed;
}

export function canOpenRoute(id: NavId, role: string, perms?: PermMap): boolean {
  return canOpenNav(id, role, perms);
}

export async function signIn(email: string, password: string) {
  const { error } = await getSupabase().auth.signInWithPassword({ email, password });
  if (error) throw error;
}

export function signOut() {
  return getSupabase().auth.signOut();
}

export async function loadProfile(userId: string, client?: ProfilesClient) {
  const { data, error } = await api(client)
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  return {
    role: resolveRole(data),
    fullName: data.full_name ?? "",
    email: data.email ?? "",
    pwTemp: data.pw_temp === true,
  };
}

export async function listProfiles(client?: ProfilesClient): Promise<ProfileRow[]> {
  const { data, error } = await api(client)
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .order("email", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({ ...r, pw_temp: r.pw_temp === true }));
}

export async function upsertProfile(
  patch: Partial<ProfileRow> & { id: string },
  client?: ProfilesClient,
): Promise<void> {
  const { error } = await api(client)
    .from("profiles")
    .upsert({ ...patch, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}

export async function changePassword(
  email: string,
  current: string,
  next: string,
  client?: AuthOnly,
): Promise<void> {
  const sb = authApi(client);
  const reauth = await sb.auth.signInWithPassword({ email, password: current });
  if (reauth.error) throw new Error(reauth.error.message);
  const { error } = await sb.auth.updateUser({ password: next });
  if (error) throw new Error(error.message);
}

export async function setNewPassword(next: string, client?: AuthOnly): Promise<void> {
  const { error } = await authApi(client).auth.updateUser({ password: next });
  if (error) throw new Error(error.message);
}

export async function sendResetEmail(email: string, redirectTo: string, client?: AuthOnly): Promise<void> {
  const { error } = await authApi(client).auth.resetPasswordForEmail(email, { redirectTo });
  if (error) throw new Error(error.message);
}
