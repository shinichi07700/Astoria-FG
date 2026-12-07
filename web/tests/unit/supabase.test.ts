import { describe, expect, it } from "vitest";
import { readSupabaseConfig } from "../../src/lib/supabase";

describe("supabase config", () => {
  it("accepts a url and anon key", () => {
    expect(readSupabaseConfig({ VITE_SUPABASE_URL: "https://x.supabase.co", VITE_SUPABASE_ANON_KEY: "k" }))
      .toEqual({ url: "https://x.supabase.co", anonKey: "k" });
  });

  it("names the missing variables", () => {
    expect(() => readSupabaseConfig({ VITE_SUPABASE_URL: "https://x.supabase.co" }))
      .toThrow("VITE_SUPABASE_ANON_KEY");
    expect(() => readSupabaseConfig({}))
      .toThrow("VITE_SUPABASE_URL");
  });
});
