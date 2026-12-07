import { describe, expect, it } from "vitest";
import { expired, shouldWrite } from "../../src/lib/idleSession";

const HOUR = 60 * 60 * 1000;
const T0 = 1760000000000;

describe("expired", () => {
  it("keeps a session one second short of the hour", () => {
    expect(expired(T0 + HOUR - 1000, String(T0), HOUR)).toBe(false);
  });
  it("expires exactly at the hour and after", () => {
    expect(expired(T0 + HOUR, String(T0), HOUR)).toBe(true);
    expect(expired(T0 + HOUR + 45 * 60 * 1000, String(T0), HOUR)).toBe(true);
  });
  it("treats missing, empty, and garbage timestamps as live", () => {
    expect(expired(T0 + 3 * HOUR, null, HOUR)).toBe(false);
    expect(expired(T0 + 3 * HOUR, "", HOUR)).toBe(false);
    expect(expired(T0 + 3 * HOUR, "not-a-number", HOUR)).toBe(false);
  });
  it("accepts numbers as well as strings", () => {
    expect(expired(T0 + HOUR, T0, HOUR)).toBe(true);
  });
});

describe("shouldWrite", () => {
  it("writes when there is no timestamp", () => {
    expect(shouldWrite(T0, null, 20000)).toBe(true);
  });
  it("throttles inside the gap and writes once past it", () => {
    expect(shouldWrite(T0 + 19999, String(T0), 20000)).toBe(false);
    expect(shouldWrite(T0 + 20000, String(T0), 20000)).toBe(true);
  });
});
