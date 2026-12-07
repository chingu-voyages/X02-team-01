import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Home from "./page";

const replaceMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: replaceMock,
  }),
}));

describe("Home page", () => {
  beforeEach(() => {
    replaceMock.mockClear();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders a loading status and redirects to /landing", () => {
    render(<Home />);

    expect(screen.getByRole("status")).toHaveTextContent("Loading...");
    expect(replaceMock).toHaveBeenCalledTimes(1);
    expect(replaceMock).toHaveBeenCalledWith("/landing");
  });
});