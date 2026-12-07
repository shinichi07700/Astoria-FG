import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AppShell } from "../../src/ui/shell/AppShell";
import { canOpenNav } from "../../src/ui/shell/nav";

describe("role-filtered navigation", () => {
  it("shows control pages to Admin only", () => {
    expect(canOpenNav("settings", "Admin")).toBe(true);
    expect(canOpenNav("users", "Admin")).toBe(true);
    expect(canOpenNav("recode", "Admin")).toBe(true);
    expect(canOpenNav("settings", "PPIC")).toBe(false);
    expect(canOpenNav("users", "PPIC")).toBe(false);
    expect(canOpenNav("recode", "PPIC")).toBe(false);
  });

  it("renders Admin control entries and hides them for PPIC", () => {
    const { rerender } = render(
      <AppShell role="Admin" current="dashboard" onNavigate={vi.fn()}>view</AppShell>,
    );
    expect(screen.getByRole("button", { name: "Settings & Data" })).toBeTruthy();
    rerender(
      <AppShell role="PPIC" current="dashboard" onNavigate={vi.fn()}>view</AppShell>,
    );
    expect(screen.queryByRole("button", { name: "Settings & Data" })).toBeNull();
  });
});
