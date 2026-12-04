"use client";

import { Info, Search } from "lucide-react";

import PageHeader from "@/components/layouts/PageHeader";
import { useAuth, useDemoSession } from "@/features/auth/AuthProvider";

import { AccessError, accessPrimary, accessSecondary } from "./AccessDialog";
import AdminUserRow from "./AdminUserRow";
import AdministratorPromotionDialog from "./AdministratorPromotionDialog";
import GradingPermissionsDialog from "./GradingPermissionsDialog";
import RoleChangeDialog from "./RoleChangeDialog";
import { useAdminUsers } from "@/hooks/useAdminUsers";

function UsersWorkspace({
  token,
  handleError,
  logout,
}: {
  token: string;
  handleError: (error: unknown) => void;
  logout: () => void;
}) {
  const {
    query,
    setQuery,
    request,
    current,
    page,
    dialog,
    busy,
    problem,
    needsRefresh,
    success,
    heading,
    search,
    reload,
    submitSearch,
    clearSearch,
    goToOffset,
    openDialog,
    closeDialog,
    completeDialog,
    submitDialogMutation,
  } = useAdminUsers(token, handleError);

  return (
    <section className="mx-auto w-full min-w-0 max-w-6xl space-y-6 text-brand-text wrap-anywhere">
      <div inert={dialog !== null} className="min-w-0 space-y-6">
        <PageHeader
          headingRef={heading}
          title="Users & Access"
          subtitle="Find accounts, manage Contributor access and grading permissions, or grant Administrator access through a separate security check."
        />

        <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
          {/* Left Utility Rail */}
          <div className="min-w-0 space-y-4 lg:sticky lg:top-6">
            <form
              className="space-y-3 rounded-2xl border border-brand-border bg-white p-4 shadow-2xs"
              onSubmit={(event) => {
                event.preventDefault();
                submitSearch();
              }}
            >
              <label
                htmlFor="users-search-input"
                className="block text-xs font-bold uppercase tracking-wider text-brand-text/70"
              >
                Find Account
              </label>
              <div className="relative">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-brand-text/45"
                />
                <input
                  id="users-search-input"
                  ref={search}
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search by email or name"
                  aria-label="Search accounts by email or name"
                  className="min-h-10 w-full min-w-0 rounded-xl border border-brand-border bg-brand-surface/50 py-2 pr-3 pl-9 text-sm text-brand-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  className={`${accessPrimary} flex-1 justify-center`}
                >
                  Search
                </button>
                {(query || request.query) && (
                  <button
                    type="button"
                    className={accessSecondary}
                    onClick={clearSearch}
                  >
                    Clear search
                  </button>
                )}
              </div>
            </form>

            <details className="group rounded-2xl border border-brand-primary/20 bg-brand-accent-tint px-4 py-3.5 text-sm shadow-2xs">
              <summary className="flex min-h-8 cursor-pointer list-none items-center gap-2 font-semibold text-brand-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary [&::-webkit-details-marker]:hidden">
                <Info
                  aria-hidden="true"
                  className="size-4 shrink-0 text-brand-primary"
                />
                <span>How to onboard an administrator</span>
              </summary>
              <p className="mt-2.5 border-t border-brand-primary/10 pt-2.5 text-xs leading-relaxed text-brand-text/80 sm:text-sm">
                Ask the person to register with their own password and verify
                their email. Grant Contributor access, have them enable
                two-factor authentication in Account Security, then return here
                to review their eligibility. Administrator promotion requires a
                recent password and MFA sign-in by you.
              </p>
            </details>
          </div>

          {/* Right Account Grid */}
          <div className="min-w-0 space-y-4">
            {success && (
              <p
                role="status"
                className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800"
              >
                {success}
              </p>
            )}

            {!current && (
              <p
                role="status"
                className="rounded-2xl border border-brand-border bg-white p-5 text-sm text-brand-text/75 shadow-2xs"
              >
                Loading accounts…
              </p>
            )}

            {current?.error && (
              <div className="space-y-3 rounded-2xl border border-brand-border bg-white p-5 shadow-2xs">
                <AccessError message={current.error} />
                {!current.forbidden && (
                  <button
                    type="button"
                    className={accessSecondary}
                    onClick={reload}
                  >
                    Retry
                  </button>
                )}
              </div>
            )}

            {page && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 text-sm text-brand-text/75">
                  <p role="status" className="font-medium">
                    Showing {page.items.length ? page.offset + 1 : 0}–
                    {page.items.length ? page.offset + page.items.length : 0} of{" "}
                    {page.total} accounts
                    {request.query ? ` matching “${request.query}”` : ""}
                  </p>
                  <button
                    type="button"
                    className={accessSecondary}
                    onClick={reload}
                  >
                    Refresh accounts
                  </button>
                </div>

                {page.items.length === 0 ? (
                  <div className="space-y-3 rounded-2xl border border-brand-border bg-white p-5 text-sm shadow-2xs">
                    <p className="text-brand-text/80">
                      {request.query
                        ? `No accounts match “${request.query}”.`
                        : "No accounts found on this page."}
                    </p>
                    {request.query && (
                      <button
                        type="button"
                        className={accessSecondary}
                        onClick={clearSearch}
                      >
                        Clear filters
                      </button>
                    )}
                  </div>
                ) : (
                  <ul
                    aria-label="User accounts"
                    className="grid min-w-0 grid-cols-1 gap-3.5 md:grid-cols-2"
                  >
                    {page.items.map((user) => (
                      <AdminUserRow
                        key={user.id}
                        user={user}
                        onRequestRoleChange={(target, role) =>
                          openDialog({ kind: "role", user: target, role })
                        }
                        onRequestGradingPermissions={(target) =>
                          openDialog({ kind: "grading", user: target })
                        }
                        onRequestPromotion={(target) =>
                          openDialog({ kind: "promotion", user: target })
                        }
                      />
                    ))}
                  </ul>
                )}

                <nav
                  aria-label="Account pagination"
                  className="flex flex-wrap items-center justify-between gap-2 pt-1 text-sm"
                >
                  <button
                    type="button"
                    className={accessSecondary}
                    disabled={page.offset === 0}
                    onClick={() =>
                      goToOffset(Math.max(0, page.offset - page.limit))
                    }
                  >
                    Previous page
                  </button>
                  <span className="font-medium text-brand-text/75">
                    Page {Math.floor(page.offset / page.limit) + 1} of{" "}
                    {Math.max(1, Math.ceil(page.total / page.limit))}
                  </span>
                  <button
                    type="button"
                    className={accessSecondary}
                    disabled={page.offset + page.limit >= page.total}
                    onClick={() => goToOffset(page.offset + page.limit)}
                  >
                    Next page
                  </button>
                </nav>
              </>
            )}
          </div>
        </div>
      </div>

      {dialog?.kind === "role" && (
        <RoleChangeDialog
          user={dialog.user}
          targetRole={dialog.role}
          isSubmitting={busy}
          error={problem}
          needsRefresh={needsRefresh}
          onCancel={() => closeDialog(needsRefresh)}
          onConfirm={() => void submitDialogMutation()}
        />
      )}

      {dialog?.kind === "grading" && (
        <GradingPermissionsDialog
          user={dialog.user}
          isSubmitting={busy}
          error={problem}
          needsRefresh={needsRefresh}
          onCancel={() => closeDialog(needsRefresh)}
          onSave={(selection) => void submitDialogMutation(selection)}
        />
      )}

      {dialog?.kind === "promotion" && (
        <AdministratorPromotionDialog
          token={token}
          user={dialog.user}
          onCancel={closeDialog}
          onUnauthorized={handleError}
          onSignInAgain={logout}
          onSuccess={(promotion) =>
            completeDialog(
              `${promotion.user.fullName} is now an Administrator. Their previous privileged sessions were invalidated; they must sign in again with MFA.`,
            )
          }
        />
      )}
    </section>
  );
}

export default function AdminUsersPage() {
  const { token, ready, handleError } = useDemoSession();
  const { logout } = useAuth();
  if (!ready || !token) {
    return (
      <p role="status" className="text-sm text-brand-text/70">
        Checking session...
      </p>
    );
  }
  return (
    <UsersWorkspace
      key={token}
      token={token}
      handleError={handleError}
      logout={logout}
    />
  );
}
