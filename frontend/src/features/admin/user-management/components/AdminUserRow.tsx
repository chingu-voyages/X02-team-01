"use client";

import type { AdminUserItem, ManageableUserRole } from "@/features/admin/user-management/api/admin-users-api";

type AdminUserRowProps = {
  user: AdminUserItem;
  onRequestRoleChange: (
    user: AdminUserItem,
    targetRole: ManageableUserRole,
  ) => void;
  onRequestGradingPermissions: (user: AdminUserItem) => void;
  onRequestPromotion?: (user: AdminUserItem) => void;
};

const rowActionStyle =
  "inline-flex min-h-10 w-full min-w-0 cursor-pointer items-center justify-center rounded-xl border border-brand-border bg-white px-3.5 py-2 text-center text-sm font-semibold text-brand-primary transition-colors hover:bg-brand-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary sm:w-auto";

function roleBadgeClasses(role: AdminUserItem["role"]) {
  if (role === "administrator") return "bg-brand-primary text-white";
  if (role === "contributor")
    return "border border-brand-primary/25 bg-brand-primary/10 text-brand-primary";
  return "border border-brand-border bg-brand-surface text-brand-text/80";
}

export default function AdminUserRow({
  user,
  onRequestRoleChange,
  onRequestGradingPermissions,
  onRequestPromotion,
}: AdminUserRowProps) {
  return (
    <li className="min-w-0 overflow-hidden rounded-2xl border border-brand-border bg-white text-brand-text shadow-2xs transition-colors hover:border-brand-primary/35 wrap-anywhere">
      <div className="flex min-w-0 flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between sm:px-5">
        <div className="min-w-0 space-y-1">
          <p className="font-semibold text-brand-text">
            {user.fullName || "Unnamed account"}
          </p>
          <p className="text-sm text-brand-text/75">{user.email}</p>
          {user.role === "contributor" && (
            <p className="pt-1 text-xs font-medium text-brand-text/70">
              {user.grade_short_answers && user.grade_essays
                ? "Grades: short + essays"
                : user.grade_short_answers
                  ? "Grades: short answers"
                  : user.grade_essays
                    ? "Grades: essays"
                    : "No grading permissions"}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${roleBadgeClasses(user.role)}`}
          >
            {user.role}
          </span>
          <span
            className={`rounded-full px-2.5 py-1 text-xs font-semibold ${user.is_verified ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}
          >
            {user.is_verified ? "verified" : "unverified"}
          </span>
        </div>
      </div>

      {user.role === "administrator" ? (
        <p className="border-t border-brand-border/70 bg-brand-surface/35 px-4 py-2.5 text-xs text-brand-text/75 sm:px-5">
          <span className="font-semibold text-brand-text">Administrator</span> ·
          Protected role. Administrator roles cannot be revoked here.
        </p>
      ) : (
        <div
          className="flex min-w-0 flex-col gap-2 border-t border-brand-border/70 bg-brand-surface/30 px-4 py-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end sm:px-5"
          role="group"
          aria-label={`Access actions for ${user.email}`}
        >
          {user.role === "contributor" && (
            <>
              <button
                type="button"
                className={rowActionStyle}
                onClick={() => onRequestGradingPermissions(user)}
              >
                Grading Permissions
              </button>
              {onRequestPromotion && (
                <button
                  type="button"
                  className={`${rowActionStyle} border-amber-300 text-amber-900 hover:bg-amber-50`}
                  onClick={() => onRequestPromotion(user)}
                >
                  Grant Administrator access
                </button>
              )}
            </>
          )}
          <button
            type="button"
            className={rowActionStyle}
            onClick={() =>
              onRequestRoleChange(
                user,
                user.role === "contributor" ? "learner" : "contributor",
              )
            }
          >
            {user.role === "contributor"
              ? "Revoke Contributor"
              : "Make Contributor"}
          </button>
        </div>
      )}
    </li>
  );
}
