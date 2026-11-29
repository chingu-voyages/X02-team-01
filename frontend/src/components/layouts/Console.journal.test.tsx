import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { MouseEventHandler, ReactNode } from "react";
import Console from "./Console";

const { auth, pathname, replace } = vi.hoisted(() => ({ auth: vi.fn(), pathname: vi.fn(), replace: vi.fn() }));
vi.mock("@/features/auth/AuthProvider", () => ({ useAuth: auth }));
vi.mock("next/navigation", () => ({ usePathname: pathname, useRouter: () => ({ replace }) }));
vi.mock("next/link", () => ({ default: ({ href, children, onClick, prefetch: _prefetch, ...rest }: {
  href: string; children: ReactNode; onClick?: MouseEventHandler<HTMLAnchorElement>; prefetch?: boolean;
}) => <a {...rest} href={href} onClick={(event) => { event.preventDefault(); onClick?.(event); }}>{children}</a> }));
beforeEach(() => { vi.clearAllMocks(); pathname.mockReturnValue("/journal"); auth.mockReturnValue({ ready: true, token: "token", role: "learner", logout: vi.fn() }); });
afterEach(cleanup);

describe("Journal navigation", () => {
  it.each(["learner", "contributor", "administrator"])("offers only personal journal navigation for %s", (role) => {
    auth.mockReturnValue({ ready: true, token: "token", role, logout: vi.fn() });
    render(<Console><div>Page</div></Console>);
    const journal = screen.getByRole("link", { name: "Journal" });
    expect(journal).toHaveAttribute("href", "/journal");
    expect(journal).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "My History" }).nextElementSibling).toBe(journal);
  });
  it("opens journal from mobile navigation and closes the drawer", async () => {
    render(<Console><div>Page</div></Console>); const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Open navigation menu" }));
    const drawer = screen.getByRole("complementary", { name: "Mobile navigation" });
    await user.click(within(drawer).getByRole("link", { name: "Journal" }));
    expect(screen.queryByRole("complementary", { name: "Mobile navigation" })).toBeNull();
  });
  it("does not expose the link without a session", () => {
    auth.mockReturnValue({ ready: true, token: null, role: null, logout: vi.fn() });
    render(<Console><div>Page</div></Console>);
    expect(screen.queryByRole("link", { name: "Journal" })).toBeNull();
  });
});
