import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SyncChip, SYNC_LABEL } from "../../src/store/StoreProvider";

describe("SyncChip", () => {
  it("renders the label for each sync state", () => {
    const { rerender } = render(<SyncChip status="offline" />);
    expect(screen.getByText("Offline — queued")).toBeDefined();
    rerender(<SyncChip status="cloud" />);
    expect(screen.getByText("Cloud synced")).toBeDefined();
    rerender(<SyncChip status="syncing" />);
    expect(screen.getByText("Syncing…")).toBeDefined();
  });

  it("exposes a label for every status", () => {
    expect(Object.keys(SYNC_LABEL).sort()).toEqual(["cloud", "local", "login", "offline", "syncing"]);
  });
});
