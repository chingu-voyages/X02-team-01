import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";

import Console from "./Console";
import { useAuth, type UserRole } from "@/features/auth/AuthProvider";

const { mockUsePathname, mockLogout, mockReplace } = vi.hoisted(() => ({
  mockUsePathname: vi.fn(),
  mockLogout: vi.fn(),
  mockReplace: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => mockUsePathname(),
  useRouter: () => ({ replace: mockReplace }),
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    onClick,
    className,
    "aria-current": ariaCurrent,
  }: {
    href: string;
    children: ReactNode;
    onClick?: () => void;
    className?: string;
    "aria-current"?: "page" | "location";
  }) => (
    <a
      href={href}
      aria-current={ariaCurrent}
      onClick={(event) => {
        event.preventDefault();
        onClick?.();
      }}
      className={className}
    >
      {children}
    </a>
  ),
}));

vi.mock("@/features/auth/AuthProvider", () => ({
  useAuth: vi.fn(),
}));

function setAuthState(
  role: UserRole | null,
  token: string | null = "test-token",
) {
  vi.mocked(useAuth).mockReturnValue({
    token,
    role,
    ready: true,
    setToken: vi.fn(),
    logout: mockLogout,
  } as ReturnType<typeof useAuth>);
}

describe("Console layout shell", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUsePathname.mockReturnValue("/categories");
    setAuthState("learner");
  });

  afterEach(() => {
    cleanup();
  });

  it("renders only children when the user is unauthenticated", () => {
    setAuthState(null, null);

    render(
      <Console>
        <div>Page Content</div>
      </Console>,
    );

    expect(screen.getByText("Page Content")).toBeTruthy();
    expect(
      screen.queryByRole("navigation", { name: "Main navigation" }),
    ).toBeNull();
  });

  it.each(["/login", "/register"])(
    "bypasses the console shell on %s even if a token exists",
    (publicPath) => {
      mockUsePathname.mockReturnValue(publicPath);
      setAuthState("administrator", "test-token");

      render(
        <Console>
          <div>Auth Form</div>
        </Console>,
      );

      expect(screen.getByText("Auth Form")).toBeTruthy();
      expect(
        screen.queryByRole("navigation", { name: "Main navigation" }),
      ).toBeNull();
    },
  );

  it("renders distinct pill indicators and icons across desktop and mobile headers for each role", () => {
    const { rerender } = render(
      <Console>
        <div>Content</div>
      </Console>,
    );

    const learnerBadges = screen.getAllByText("LEARNER CONSOLE");
    expect(learnerBadges).toHaveLength(2);
    for (const label of learnerBadges) {
      const badge = label.closest("span[data-role-badge]");
      expect(badge).toHaveClass("rounded-full", "bg-white/10");
      expect(badge?.querySelector("svg.lucide-graduation-cap")).not.toBeNull();
    }

    setAuthState("contributor");
    rerender(
      <Console>
        <div>Content</div>
      </Console>,
    );
    const contributorBadges = screen.getAllByText("CONTRIBUTOR CONSOLE");
    expect(contributorBadges).toHaveLength(2);
    for (const label of contributorBadges) {
      const badge = label.closest("span[data-role-badge]");
      expect(badge).toHaveClass("rounded-full", "bg-brand-secondary/15");
      expect(badge?.querySelector("svg.lucide-pen-tool")).not.toBeNull();
    }

    setAuthState("administrator");
    rerender(
      <Console>
        <div>Content</div>
      </Console>,
    );
    const adminBadges = screen.getAllByText("ADMIN CONSOLE");
    expect(adminBadges).toHaveLength(2);
    for (const label of adminBadges) {
      const badge = label.closest("span[data-role-badge]");
      expect(badge).toHaveClass(
        "rounded-full",
        "bg-brand-accent",
        "text-brand-text",
      );
      expect(badge?.querySelector("svg.lucide-shield")).not.toBeNull();
    }
  });

  it("renders only learner-permitted sections and items for learners", () => {
    setAuthState("learner");

    render(
      <Console>
        <div>Learner View</div>
      </Console>,
    );

    expect(screen.getAllByText("LEARNER CONSOLE").length).toBeGreaterThan(0);
    expect(screen.getByText("CONTENT MANAGEMENT")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Practice Exams" })).toBeTruthy();
    expect(screen.getByText("ACCOUNT")).toBeTruthy();

    // Admin & Contributor sections/items must be hidden
    expect(screen.queryByText("OVERVIEW")).toBeNull();
    expect(screen.queryByText("GRADING")).toBeNull();
    expect(screen.queryByRole("link", { name: "Manual Grading" })).toBeNull();
    expect(screen.queryByText("USER MANAGEMENT")).toBeNull();
    expect(screen.queryByText("REPORTING")).toBeNull();
    expect(screen.queryByText("Question Bank")).toBeNull();
    expect(screen.queryByText("Certifications & Categories")).toBeNull();
    expect(screen.queryByRole("link", { name: "Manage Exams" })).toBeNull();
    expect(screen.queryByText("Users & Access")).toBeNull();
  });

  it("renders contributor items while hiding admin-only routes", () => {
    setAuthState("contributor");

    render(
      <Console>
        <div>Contributor View</div>
      </Console>,
    );

    expect(screen.getAllByText("CONTRIBUTOR CONSOLE").length).toBeGreaterThan(
      0,
    );
    expect(screen.getByText("OVERVIEW")).toBeTruthy();
    expect(screen.getByText("REPORTING")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Manual Grading" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Question Bank" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Practice Exams" })).toBeTruthy();

    // Admin-only routes remain hidden
    expect(screen.queryByText("USER MANAGEMENT")).toBeNull();
    expect(screen.queryByText("Users & Access")).toBeNull();
    expect(screen.queryByText("Certifications & Categories")).toBeNull();
    expect(screen.queryByRole("link", { name: "Manage Exams" })).toBeNull();
  });

  it("renders all sections and admin routes for administrators", () => {
    setAuthState("administrator");

    render(
      <Console>
        <div>Admin View</div>
      </Console>,
    );

    expect(screen.getAllByText("ADMIN CONSOLE").length).toBeGreaterThan(0);
    expect(screen.getByText("OVERVIEW")).toBeTruthy();
    expect(screen.getByText("CONTENT MANAGEMENT")).toBeTruthy();
    expect(screen.getByText("USER MANAGEMENT")).toBeTruthy();
    expect(screen.getByText("REPORTING")).toBeTruthy();
    expect(screen.getByText("GRADING")).toBeTruthy();

    expect(screen.getByRole("link", { name: "Question Bank" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Manual Grading" })).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Certifications & Categories" }),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Practice Exams" })).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Manage Exams" }).getAttribute("href"),
    ).toBe("/admin/practice-exams");
    expect(
      screen.getByRole("link", { name: "Practice Exams" }).getAttribute("href"),
    ).toBe("/categories");
    expect(screen.getByRole("link", { name: "Users & Access" })).toBeTruthy();
  });

  it("highlights the active navigation link matching the current pathname", () => {
    mockUsePathname.mockReturnValue("/admin/questions/new");
    setAuthState("administrator");

    render(
      <Console>
        <div>New Question</div>
      </Console>,
    );

    const activeLink = screen.getByRole("link", { name: "Question Bank" });
    const inactiveLink = screen.getByRole("link", { name: "Users & Access" });

    expect(activeLink.className).toContain("bg-brand-accent");
    expect(inactiveLink.className).not.toContain("bg-brand-accent");
  });

  it("highlights Manage Exams without highlighting the learner exam link", () => {
    mockUsePathname.mockReturnValue("/admin/practice-exams");
    setAuthState("administrator");

    render(
      <Console>
        <div>Exam Management</div>
      </Console>,
    );

    const manageLink = screen.getByRole("link", { name: "Manage Exams" });
    const practiceLink = screen.getByRole("link", { name: "Practice Exams" });

    expect(manageLink.className).toContain("bg-brand-accent");
    expect(practiceLink.className).not.toContain("bg-brand-accent");
  });

  it.each(["administrator", "contributor", "learner"] as const)(
    "applies Manage Exams permissions in the mobile drawer for %s",
    async (role) => {
      const user = userEvent.setup();
      setAuthState(role);

      render(
        <Console>
          <div>Page Content</div>
        </Console>,
      );

      await user.click(
        screen.getByRole("button", { name: "Open navigation menu" }),
      );

      const links = screen.queryAllByRole("link", { name: "Manage Exams" });
      expect(links).toHaveLength(role === "administrator" ? 2 : 0);
      for (const link of links) {
        expect(link.getAttribute("href")).toBe("/admin/practice-exams");
      }
    },
  );

  it.each(["learner", "contributor", "administrator"] as const)(
    "offers personal history next to Practice Exams for %s",
    (role) => {
      setAuthState(role);
      mockUsePathname.mockReturnValue("/history");
      render(
        <Console>
          <div>History content</div>
        </Console>,
      );

      const history = screen.getByRole("link", { name: "My History" });
      const practice = screen.getByRole("link", { name: "Practice Exams" });
      expect(history.getAttribute("href")).toBe("/history");
      expect(history.getAttribute("aria-current")).toBe("page");
      expect(history.className).toContain("bg-brand-accent");
      expect(practice.getAttribute("aria-current")).toBeNull();
      expect(practice.parentElement).toBe(history.parentElement);
      expect(practice.nextElementSibling).toBe(history);
    },
  );

  it("opens history from the mobile drawer and closes the menu", async () => {
    const user = userEvent.setup();
    render(
      <Console>
        <div>Practice content</div>
      </Console>,
    );
    await user.click(
      screen.getByRole("button", { name: "Open navigation menu" }),
    );
    const drawer = screen.getByRole("complementary", {
      name: "Mobile navigation",
    });
    const history = within(drawer).getByRole("link", { name: "My History" });
    expect(history.getAttribute("href")).toBe("/history");
    expect(history.getAttribute("aria-current")).toBeNull();
    await user.click(history);
    expect(
      screen.queryByRole("complementary", { name: "Mobile navigation" }),
    ).toBeNull();
    expect(
      screen
        .getByRole("button", { name: "Open navigation menu" })
        .getAttribute("aria-expanded"),
    ).toBe("false");
  });

  it("supports keyboard opening, Escape dismissal and a reachable close button", async () => {
    const user = userEvent.setup();
    render(
      <Console>
        <div>Practice content</div>
      </Console>,
    );
    const trigger = screen.getByRole("button", {
      name: "Open navigation menu",
    });
    trigger.focus();
    await user.keyboard("{Enter}");
    const close = screen.getByRole("button", { name: "Close menu" });
    expect(document.activeElement).toBe(close);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("button", { name: "Close menu" })).toBeNull();
    expect(document.activeElement).toBe(trigger);
    await user.keyboard("{Enter}");
    await user.click(screen.getByRole("button", { name: "Close menu" }));
    expect(document.activeElement).toBe(trigger);
  });

  it("marks upcoming sprint features and My Account as disabled", () => {
    setAuthState("administrator");

    render(
      <Console>
        <div>Admin View</div>
      </Console>,
    );

    const dashboardLink = screen.getByRole("link", { name: "Dashboard" });
    expect(dashboardLink.getAttribute("href")).toBe("/admin");

    const myAccountItem = screen.getByText("My Account").closest("div");
    expect(myAccountItem?.getAttribute("aria-disabled")).toBe("true");
  });

  it("calls logout when clicking Log Out", async () => {
    const user = userEvent.setup();
    setAuthState("learner");

    render(
      <Console>
        <div>Learner View</div>
      </Console>,
    );

    await user.click(screen.getByRole("button", { name: "Log Out" }));
    expect(mockLogout).toHaveBeenCalledTimes(1);
  });

  it("opens and closes the mobile navigation drawer", async () => {
    const user = userEvent.setup();
    setAuthState("learner");

    render(
      <Console>
        <div>Learner View</div>
      </Console>,
    );

    const openButton = screen.getByRole("button", {
      name: "Open navigation menu",
    });
    expect(openButton.getAttribute("aria-expanded")).toBe("false");

    await user.click(openButton);

    const closeButton = screen.getByRole("button", {
      name: "Close navigation menu",
    });
    expect(closeButton.getAttribute("aria-expanded")).toBe("true");
    expect(
      screen.getAllByRole("navigation", { name: "Main navigation" }),
    ).toHaveLength(2);

    await user.click(closeButton);
    expect(
      screen
        .getByRole("button", { name: "Open navigation menu" })
        .getAttribute("aria-expanded"),
    ).toBe("false");
  });
});

describe("Enrollment-only navigation", () => {
  afterEach(cleanup);

  it("hides administrator navigation and redirects a protected route", () => {
    mockUsePathname.mockReturnValue("/admin/users");
    const claims = btoa(
      JSON.stringify({ role: "administrator", mfa: "enrollment" }),
    );
    setAuthState("administrator", `header.${claims}.signature`);
    render(
      <Console>
        <div>Privileged content</div>
      </Console>,
    );
    expect(screen.queryByText("Privileged content")).toBeNull();
    expect(screen.queryByRole("link", { name: "My History" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Users & Access" })).toBeNull();
    expect(mockReplace).toHaveBeenCalledWith("/account/security");
  });

  it("allows the enrollment screen without an administrator sidebar", () => {
    mockUsePathname.mockReturnValue("/account/security");
    const claims = btoa(
      JSON.stringify({ role: "administrator", mfa: "enrollment" }),
    );
    setAuthState("administrator", `header.${claims}.signature`);
    render(
      <Console>
        <div>Enrollment content</div>
      </Console>,
    );
    expect(screen.getByText("Enrollment content")).toBeTruthy();
    expect(
      screen.queryByRole("navigation", { name: "Main navigation" }),
    ).toBeNull();
  });
});
