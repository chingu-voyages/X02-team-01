import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import Console from "./Console";

const mock = vi.hoisted(() => ({ role: "administrator", path: "/admin/audit-log" }));
vi.mock("@/features/auth/AuthProvider", () => ({
  useAuth: () => ({ role: mock.role, token: "session-token", ready: true, logout: vi.fn() }),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => mock.path,
  useRouter: () => ({ replace: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, onClick, ...props }: {
    href: string; children: ReactNode; onClick?: () => void;
  }) => <a {...props} href={href} onClick={(event) => { event.preventDefault(); onClick?.(); }}>{children}</a>,
}));

beforeEach(() => { mock.role = "administrator"; mock.path = "/admin/audit-log"; });
afterEach(cleanup);

describe("administrator audit log navigation", () => {
  it("shows a real audit link with active styling only for administrators", () => {
    render(<Console><p>Page</p></Console>);
    const link = screen.getByRole("link", { name: "Audit Log" });
    expect(link).toHaveAttribute("href", "/admin/audit-log");
    expect(link).toHaveAttribute("aria-current", "page");
    expect(link.className).toContain("bg-brand-accent");
    expect(screen.getByRole("link", { name: "Dashboard" }).className).not.toContain("bg-brand-accent");
  });
  it("hides administrator audit history from contributors", () => {
    mock.role = "contributor";
    render(<Console><p>Page</p></Console>);
    expect(screen.queryByRole("link", { name: "Audit Log" })).toBeNull();
  });
  it("lets administrators open the audit page from mobile navigation", async () => {
    const user = userEvent.setup();
    mock.path = "/admin";
    render(<Console><p>Page</p></Console>);
    await user.click(screen.getByRole("button", { name: "Open navigation menu" }));
    const drawer = screen.getByRole("complementary", { name: "Mobile navigation" });
    const link = within(drawer).getByRole("link", { name: "Audit Log" });
    await user.click(link);
    expect(screen.queryByRole("complementary", { name: "Mobile navigation" })).toBeNull();
  });
});
