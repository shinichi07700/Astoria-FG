import { describe, expect, it, vi } from "vitest";
import {
  RETENTION_DAYS, cutoffUtc, floorDate, fmtBytes, fmtOldest, loadAuditStats, pruneAudit,
} from "../../src/features/audit/prune";

describe("audit prune", () => {
  it("retains 730 days", () => expect(RETENTION_DAYS).toBe(730));

  it("floors the date in WIB", () => {
    expect(floorDate(Date.UTC(2026, 9, 7))).toBe("2024-10-07");
    expect(floorDate(Date.UTC(2026, 9, 7, 14, 0))).toBe("2024-10-07");
    expect(floorDate(Date.UTC(2026, 9, 6, 16, 59))).toBe("2024-10-06");
    expect(floorDate(Date.UTC(2026, 9, 6, 17, 0))).toBe("2024-10-07");
    expect(floorDate(Number.NaN)).toBe("");
    expect(floorDate(null)).toBe("");
  });

  it("converts a plain date to a WIB-midnight UTC cutoff", () => {
    expect(cutoffUtc("2025-10-07")).toBe("2025-10-06T17:00:00.000Z");
    expect(cutoffUtc("2026-01-01")).toBe("2025-12-31T17:00:00.000Z");
    expect(cutoffUtc("2025-02-30")).toBeNull();
    expect(cutoffUtc("2025-10-07T00:00")).toBeNull();
    expect(cutoffUtc("garbage")).toBeNull();
    expect(cutoffUtc("")).toBeNull();
  });

  it("formats byte sizes", () => {
    expect(fmtBytes(0)).toBe("0 B");
    expect(fmtBytes(736)).toBe("736 B");
    expect(fmtBytes(1023)).toBe("1023 B");
    expect(fmtBytes(1024)).toBe("1.0 KB");
    expect(fmtBytes(90112)).toBe("88.0 KB");
    expect(fmtBytes(1572864)).toBe("1.5 MB");
    expect(fmtBytes(1073741824)).toBe("1.0 GB");
    expect(fmtBytes("x")).toBe("-");
    expect(fmtBytes(-1)).toBe("-");
  });

  it("formats the oldest entry in WIB", () => {
    expect(fmtOldest("2025-10-06T17:00:00.000Z")).toBe("2025-10-07 00:00");
    expect(fmtOldest("2026-01-01T03:05:00.000Z")).toBe("2026-01-01 10:05");
    expect(fmtOldest("")).toBe("-");
    expect(fmtOldest(null)).toBe("-");
  });

  it("throws before calling the server on an invalid day", async () => {
    const rpc = vi.fn();
    await expect(pruneAudit("nope", { rpc })).rejects.toThrow("Pick a cutoff date at least 730 days back.");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("passes the cutoff and returns the removed count", async () => {
    const rpc = vi.fn(async () => ({ data: 7, error: null }));
    await expect(pruneAudit("2025-10-07", { rpc })).resolves.toEqual({ removed: 7 });
    expect(rpc).toHaveBeenCalledWith("admin_prune_audit", { cutoff: "2025-10-06T17:00:00.000Z" });
  });

  it("surfaces the server guard message", async () => {
    const rpc = vi.fn(async () => ({ data: null, error: { message: "cutoff must be at least 730 days in the past" } }));
    await expect(pruneAudit("2025-10-07", { rpc })).rejects.toThrow("cutoff must be at least 730 days in the past");
  });

  it("loads and normalizes audit stats", async () => {
    const rpc = vi.fn(async () => ({
      data: { row_count: 12, oldest: "2025-01-01T00:00:00Z", size_bytes: 4096 },
      error: null,
    }));
    await expect(loadAuditStats({ rpc })).resolves.toEqual({
      row_count: 12, oldest: "2025-01-01T00:00:00Z", size_bytes: 4096,
    });
    expect(rpc).toHaveBeenCalledWith("admin_audit_stats", {});
  });
});
