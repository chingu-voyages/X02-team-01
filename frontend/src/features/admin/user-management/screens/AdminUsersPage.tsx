"use client";

import PageHeader from "@/shared/components/layouts/PageHeader";
import { useAuth, useDemoSession } from "@/features/auth/AuthProvider";

import { AccessError, accessPrimary, accessSecondary } from "../components/AccessDialog";
import AdminUserRow from "../components/AdminUserRow";
import AdministratorPromotionDialog from "../components/AdministratorPromotionDialog";
import GradingPermissionsDialog from "../components/GradingPermissionsDialog";
import RoleChangeDialog from "../components/RoleChangeDialog";
import { useAdminUsers } from "@/features/admin/user-management/hooks/useAdminUsers";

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
    <section className="mx-auto w-full min-w-0 max-w-5xl space-y-6 text-brand-text wrap-anywhere">
      <div inert={dialog !== null} className="min-w-0 space-y-6">
        <div className="space-y-4">
          <PageHeader
            headingRef={heading}
            title="Users & Access"
            subtitle="Find accounts, manage Contributor access and grading permissions, or grant Administrator access through a separate security check."
          />

          <details className="rounded-2xl border border-brand-border bg-white px-4 py-3 text-sm shadow-2xs sm:px-5">
            <summary className="flex min-h-9 cursor-pointer items-center font-semibold text-brand-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary">
              How to onboard an administrator
            </summary>
            <p className="mt-2 leading-relaxed text-brand-text/80">
              Ask the person to register with their own password and verify
              their email. Grant Contributor access, have them enable two-factor
              authentication in Account Security, then return here to review
              their eligibility. Administrator promotion requires a recent
              password and MFA sign-in by you.
            </p>
          </details>
        </div>

        <form
          className="flex min-w-0 flex-col gap-2.5 rounded-2xl border border-brand-border bg-white p-3.5 shadow-2xs sm:flex-row sm:items-center sm:px-4"
          onSubmit={(event) => {
            event.preventDefault();
            submitSearch();
          }}
        >
          <input
            ref={search}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by email or name"
            aria-label="Search accounts by email or name"
            className="min-h-10 w-full min-w-0 flex-1 rounded-xl border border-brand-border bg-brand-surface/50 px-3.5 py-2 text-sm text-brand-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
          />
          <div className="flex flex-wrap gap-2">
            <button type="submit" className={accessPrimary}>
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
              <ul aria-label="User accounts" className="min-w-0 space-y-3">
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
