import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import App from "../../src/App";

describe("App", () => {
  it("renders the suite name", () => {
    render(<App />);
    expect(screen.getByRole("heading", { name: "Astoria MES" })).toBeTruthy();
  });
});
