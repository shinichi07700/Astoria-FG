import { describe, expect, it, vi } from "vitest";
import {
  changePassword, listProfiles, loadProfile, sendResetEmail, setNewPassword,
} from "../../src/lib/auth";

describe("profiles and passwords", () => {
  it("lists the roster ordered by email", async () => {
    const rows = [{
      id: "u1", email: "a@x", full_name: "A", emp_id: "E1",
      role: "Admin", updated_at: "", pw_temp: false,
    }];
    const order = vi.fn(async () => ({ data: rows, error: null }));
    const select = vi.fn(() => ({ order }));
    const client = { from: () => ({ select }) };
    await expect(listProfiles(client)).resolves.toEqual(rows);
    expect(select).toHaveBeenCalledWith("id, email, full_name, emp_id, role, updated_at, pw_temp");
    expect(order).toHaveBeenCalledWith("email", { ascending: true });
  });

  it("reads the temp-password flag from the profile", async () => {
    const maybeSingle = vi.fn(async () => ({
      data: { role: "Admin", full_name: "Sari", email: "a@x", pw_temp: true },
      error: null,
    }));
    const client = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle }) }) }) };
    await expect(loadProfile("u1", client)).resolves.toEqual({
      role: "Admin", fullName: "Sari", email: "a@x", pwTemp: true,
    });
  });

  it("re-authenticates before changing a password", async () => {
    const signInWithPassword = vi.fn(async () => ({ error: null }));
    const updateUser = vi.fn(async () => ({ error: null }));
    const client = { auth: { signInWithPassword, updateUser } };
    await changePassword("a@x", "old-pass", "new-pass-1", client);
    expect(signInWithPassword).toHaveBeenCalledWith({ email: "a@x", password: "old-pass" });
    expect(updateUser).toHaveBeenCalledWith({ password: "new-pass-1" });
  });

  it("stops when the current password is wrong", async () => {
    const client = {
      auth: {
        signInWithPassword: vi.fn(async () => ({ error: { message: "Invalid login credentials" } })),
        updateUser: vi.fn(),
      },
    };
    await expect(changePassword("a@x", "bad", "new-pass-1", client))
      .rejects.toThrow("Invalid login credentials");
    expect(client.auth.updateUser).not.toHaveBeenCalled();
  });

  it("updates a session password without re-auth", async () => {
    const updateUser = vi.fn(async () => ({ error: null }));
    await setNewPassword("new-pass-1", { auth: { updateUser } });
    expect(updateUser).toHaveBeenCalledWith({ password: "new-pass-1" });
  });

  it("sends a reset link with the app redirect", async () => {
    const resetPasswordForEmail = vi.fn(async () => ({ error: null }));
    await sendResetEmail("a@x", "https://example.test/app/", { auth: { resetPasswordForEmail } });
    expect(resetPasswordForEmail).toHaveBeenCalledWith("a@x", { redirectTo: "https://example.test/app/" });
  });
});
