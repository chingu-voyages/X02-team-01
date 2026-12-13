import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { redirect } from "next/navigation";
import Home from "./page";

vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
}));

describe("Home page", () => {
  it("redirects directly to the landing page", () => {
    const redirectSignal = new Error("NEXT_REDIRECT");

    vi.mocked(redirect).mockImplementationOnce(() => {
      throw redirectSignal;
    });

    expect(() => Home()).toThrow(redirectSignal);

    expect(redirect).toHaveBeenCalledExactlyOnceWith(
      "/landing",
    );
  });
});
