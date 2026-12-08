import { describe, expect, it } from "vitest";
import { validatePasswordChange } from "../../src/lib/passwordRules";

describe("password change validation", () => {
  it("requires the current password", () => {
    expect(validatePasswordChange({ current: "", next: "new-pass-1", repeat: "new-pass-1" }))
      .toBe("Enter your current password");
  });

  it("requires at least eight characters", () => {
    expect(validatePasswordChange({ current: "old", next: "1234567", repeat: "1234567" }))
      .toBe("New password must be at least 8 characters");
  });

  it("checks the length before the match", () => {
    expect(validatePasswordChange({ current: "old", next: "123", repeat: "456" }))
      .toBe("New password must be at least 8 characters");
  });

  it("requires matching repeats", () => {
    expect(validatePasswordChange({ current: "old", next: "new-pass-1", repeat: "new-pass-2" }))
      .toBe("New passwords do not match");
  });

  it("requires a different password", () => {
    expect(validatePasswordChange({ current: "same-pass", next: "same-pass", repeat: "same-pass" }))
      .toBe("New password must differ from the current one");
  });

  it("accepts a valid change", () => {
    expect(validatePasswordChange({ current: "old-pass", next: "new-pass-1", repeat: "new-pass-1" }))
      .toBeNull();
  });

  it("skips the current-password checks during recovery", () => {
    expect(validatePasswordChange({ current: "", next: "new-pass-1", repeat: "new-pass-1", recovery: true }))
      .toBeNull();
    expect(validatePasswordChange({ current: "new-pass-1", next: "new-pass-1", repeat: "new-pass-1", recovery: true }))
      .toBeNull();
  });
});
