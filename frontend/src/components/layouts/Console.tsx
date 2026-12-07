"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bookmark,
  ClipboardCheck,
  ClipboardList,
  FileQuestion,
  FileText,
  History,
  LayoutGrid,
  LineChart,
  LogOut,
  ShieldCheck,
  Menu,
  MessageSquarePlus,
  Shapes,
  TrendingUp,
  UserCircle,
  UserCog,
  X,
  type LucideIcon,
} from "lucide-react";
import BrandLogo from "@/components/ui/BrandLogo";
import { useAuth, type UserRole } from "@/features/auth/AuthProvider";
import { isEnrollmentOnlyToken } from "@/features/auth/session-scope";
import ConsoleRoleBadge from "./ConsoleRoleBadge";

type NavItem = {
  label: string;
  href?: string;
  icon: LucideIcon;
  roles: UserRole[];
  disabled?: boolean;
};

type NavSection = {
  title: string;
  items: NavItem[];
};

const navSections: NavSection[] = [
  {
    title: "OVERVIEW",
    items: [
      {
        label: "Dashboard",
        href: "/admin",
        icon: LayoutGrid,
        roles: ["contributor", "administrator"],
      },
    ],
  },
  {
    title: "CONTENT MANAGEMENT",
    items: [
      {
        label: "Question Bank",
        href: "/admin/questions",
        icon: FileText,
        roles: ["contributor", "administrator"],
      },
      {
        label: "Question Reviews",
        icon: MessageSquarePlus,
        roles: ["contributor", "administrator"],
        disabled: true,
      },
      {
        label: "Certifications & Categories",
        href: "/admin/catalog",
        icon: Shapes,
        roles: ["administrator"],
      },
      {
        label: "Manage Exams",
        href: "/admin/practice-exams",
        icon: ClipboardList,
        roles: ["administrator"],
      },
      {
        label: "Practice Exams",
        href: "/categories",
        icon: FileQuestion,
        roles: ["learner", "contributor", "administrator"],
      },
      {
        label: "My History",
        href: "/history",
        icon: History,
        roles: ["learner", "contributor", "administrator"],
      },
      {
        label: "Journal",
        href: "/journal",
        icon: Bookmark,
        roles: ["learner", "contributor", "administrator"],
      },
    ],
  },
  {
    title: "GRADING",
    items: [
      {
        label: "Manual Grading",
        href: "/admin/manual-grading",
        icon: ClipboardCheck,
        roles: ["contributor", "administrator"],
      },
    ],
  },
  {
    title: "USER MANAGEMENT",
    items: [
      {
        label: "Users & Access",
        href: "/admin/users",
        icon: UserCog,
        roles: ["administrator"],
      },
    ],
  },
  {
    title: "REPORTING",
    items: [
      {
        label: "Exam Performance",
        href: "/admin/reports/exam-performance",
        icon: TrendingUp,
        roles: ["contributor", "administrator"],
      },
      {
        label: "Question Performance",
        href: "/admin/reports/question-performance",
        icon: LineChart,
        roles: ["contributor", "administrator"],
      },
      {
        label: "Audit Log",
        href: "/admin/audit-log",
        icon: History,
        roles: ["administrator"],
      },
    ],
  },
];

const publicPaths = [
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/landing",
];

// Use a consistent snapshot during server rendering and initial hydration.
// The authenticated navigation is rendered only after the browser session is ready.
const subscribeToHydration = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

export default function Console({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { token, role, ready, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuToggleRef = useRef<HTMLButtonElement>(null);
  const drawerCloseRef = useRef<HTMLButtonElement>(null);

  const closeMobileMenu = useCallback(() => {
    setMobileOpen(false);
    menuToggleRef.current?.focus();
  }, []);

  const hydrated = useSyncExternalStore(
    subscribeToHydration,
    getClientSnapshot,
    getServerSnapshot,
  );

  const isPublicRoute = publicPaths.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );

  // Keep the outer layout shell mounted on workspace routes from first paint
  // so main content coordinates do not shift when session state resolves.
  const enrollmentOnly = hydrated && ready && isEnrollmentOnlyToken(token);
  const securityRoute =
    pathname === "/account/security" || pathname === "/account/security/";
  const blockedByEnrollment =
    enrollmentOnly && !isPublicRoute && !securityRoute;
  const useConsoleLayout = !isPublicRoute && !enrollmentOnly;
  const showConsoleNav =
    useConsoleLayout && hydrated && ready && Boolean(token);

  useEffect(() => {
    if (blockedByEnrollment) router.replace("/account/security");
  }, [blockedByEnrollment, router]);

  useEffect(() => {
    if (!mobileOpen || !showConsoleNav) return;
    drawerCloseRef.current?.focus();
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeMobileMenu();
      }
    };
    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [mobileOpen, showConsoleNav, closeMobileMenu]);

  const visibleSections = navSections
    .map((section) => ({
      ...section,
      items: section.items.filter(
        (item) => role !== null && item.roles.includes(role),
      ),
    }))
    .filter((section) => section.items.length > 0);

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#14133d] bg-[radial-gradient(circle_at_85%_95%,rgba(108,102,226,0.28),transparent_48%),linear-gradient(180deg,#14133d_0%,#1d1c5e_55%,#282678_100%)] text-white">
      {/* Brand Header */}
      <div className="shrink-0 px-5 pb-4 pt-5 lg:pb-3.5 lg:pt-4">
        <Link
          href="/categories"
          onClick={() => setMobileOpen(false)}
          className="block rounded text-white hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
        >
          <BrandLogo className="h-auto w-full" />
        </Link>

        <ConsoleRoleBadge role={role} />
      </div>

      {/* Unified Scroll Area */}
      <div className="sidebar-scroll flex min-h-0 flex-1 flex-col overflow-y-auto">
        {/* Role-Filtered Navigation Sections */}
        <nav
          aria-label="Main navigation"
          className="space-y-4 px-3 pb-4 lg:space-y-3"
        >
          {visibleSections.map((section) => (
            <div key={section.title}>
              <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-white/55">
                {section.title}
              </p>
              <div className="space-y-0.5">
                {section.items.map((item) => {
                  const Icon = item.icon;
                  const isActive =
                    !item.disabled &&
                    Boolean(item.href) &&
                    (pathname === item.href ||
                      (item.href !== "/admin" &&
                        pathname.startsWith(`${item.href}/`)));

                  if (item.disabled || !item.href) {
                    return (
                      <div
                        key={item.label}
                        aria-disabled="true"
                        title="Coming soon"
                        className="flex min-h-11 cursor-not-allowed items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-white/45 select-none lg:min-h-8.5 lg:py-1.5"
                      >
                        <Icon className="size-4 shrink-0" aria-hidden="true" />
                        <span>{item.label}</span>
                      </div>
                    );
                  }

                  return (
                    <Link
                      key={item.label}
                      href={item.href}
                      aria-current={pathname === item.href ? "page" : undefined}
                      prefetch={
                        item.href === "/history" || item.href === "/journal"
                          ? false
                          : undefined
                      }
                      onClick={() => setMobileOpen(false)}
                      className={`flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white lg:min-h-8.5 lg:py-1.5 ${
                        isActive
                          ? "bg-brand-accent font-semibold text-brand-text shadow-xs"
                          : "font-medium text-white/90 hover:bg-white/10 hover:text-white"
                      }`}
                    >
                      <Icon className="size-4 shrink-0" aria-hidden="true" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Bottom Account Section */}
        <div className="mt-auto border-t border-white/10 px-3 py-3.5 lg:py-2.5">
          <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-white/55">
            ACCOUNT
          </p>
          <div className="space-y-0.5">
            {(role === "administrator" || role === "contributor") && (
              <Link
                href="/account/security"
                aria-current={
                  pathname.startsWith("/account/security") ? "page" : undefined
                }
                onClick={() => setMobileOpen(false)}
                className={`flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors lg:min-h-8.5 lg:py-1.5 ${
                  pathname.startsWith("/account/security")
                    ? "bg-brand-accent font-semibold text-brand-text shadow-xs"
                    : "font-medium text-white/90 hover:bg-white/10 hover:text-white"
                }`}
              >
                <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
                <span>Account Security</span>
              </Link>
            )}
            <div
              aria-disabled="true"
              title="Coming soon"
              className="flex min-h-11 cursor-not-allowed items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-white/45 select-none lg:min-h-8.5 lg:py-1.5"
            >
              <UserCircle className="size-4 shrink-0" aria-hidden="true" />
              <span>My Account</span>
            </div>

            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                logout();
              }}
              className="flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-medium text-white/90 transition-colors hover:bg-white/10 hover:text-white lg:min-h-8.5 lg:py-1.5"
            >
              <LogOut className="size-4 shrink-0" aria-hidden="true" />
              <span>Log Out</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div
      className={
        useConsoleLayout
          ? "min-h-screen bg-brand-surface text-brand-text"
          : "contents"
      }
    >
      {/* Mobile Top Header */}
      {useConsoleLayout && (
        <header className="sticky top-0 z-30 flex min-h-17 items-center justify-between bg-brand-primary-dark px-4 py-3 text-white lg:hidden">
          {showConsoleNav ? (
            <>
              <Link
                href="/categories"
                className="flex min-w-0 flex-col items-start text-white hover:opacity-90"
              >
                <BrandLogo className="h-4 w-auto" />
                <ConsoleRoleBadge role={role} compact />
              </Link>

              <button
                type="button"
                ref={menuToggleRef}
                onClick={() =>
                  mobileOpen ? closeMobileMenu() : setMobileOpen(true)
                }
                aria-expanded={mobileOpen}
                aria-controls={
                  mobileOpen ? "mobile-navigation-drawer" : undefined
                }
                aria-label={
                  mobileOpen ? "Close navigation menu" : "Open navigation menu"
                }
                className="flex min-h-11 min-w-11 items-center justify-center rounded-md p-2 text-white hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                {mobileOpen ? (
                  <X className="size-5" />
                ) : (
                  <Menu className="size-5" />
                )}
              </button>
            </>
          ) : (
            <div aria-hidden="true" className="h-11" />
          )}
        </header>
      )}

      {/* Mobile Slide-Over Drawer */}
      {showConsoleNav && mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={closeMobileMenu}
            aria-hidden="true"
          />
          <aside
            id="mobile-navigation-drawer"
            aria-label="Mobile navigation"
            className="relative z-50 flex w-64 max-w-[80vw] flex-col bg-[#14133d] text-white"
          >
            <div className="flex justify-end px-3 pt-2">
              <button
                ref={drawerCloseRef}
                type="button"
                aria-label="Close menu"
                onClick={closeMobileMenu}
                className="flex min-h-11 min-w-11 items-center justify-center rounded-md hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <X aria-hidden="true" className="size-5" />
              </button>
            </div>
            <div className="min-h-0 flex-1">{sidebarContent}</div>
          </aside>
        </div>
      )}

      {/* Stable page wrappers prevent the active page from remounting or
          shifting when the session is restored. Public routes keep their original layout. */}
      <div
        className={
          useConsoleLayout
            ? "lg:grid lg:min-h-screen lg:grid-cols-[256px_minmax(0,1fr)]"
            : "contents"
        }
      >
        {useConsoleLayout && (
          <aside className="hidden bg-[#14133d] lg:sticky lg:top-0 lg:block lg:h-screen">
            {showConsoleNav ? sidebarContent : null}
          </aside>
        )}

        <div
          role={useConsoleLayout ? "main" : undefined}
          className={
            useConsoleLayout
              ? "min-w-0 px-4 py-6 sm:px-6 lg:px-8 lg:py-7"
              : "contents"
          }
        >
          <div
            className={
              useConsoleLayout ? "mx-auto w-full max-w-280" : "contents"
            }
          >
            {blockedByEnrollment ? (
              <p role="status" className="p-6 text-sm text-brand-text/70">
                Complete two-factor setup before accessing the workspace.
              </p>
            ) : (
              children
            )}
          </div>
        </div>
      </div>
    </div>
  );
}