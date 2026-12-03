"use client";

import { useEffect, useRef, useState } from "react";

import { ApiError } from "@/lib/api-client";
import {
  changeAdminUserRole,
  getAdminUsers,
  updateGradingPermissions,
  type AdminUserItem,
  type AdminUsersPage as UsersPage,
  type ManageableUserRole,
} from "@/lib/admin-users-api";

import type { GradingSelection } from "../features/admin/user-management/GradingPermissionsDialog";

export const defaultUsersLimit = 50;

export type UsersRequest = {
  query: string;
  offset: number;
  limit: number;
};

export type UsersListResult = {
  request: UsersRequest;
  page: UsersPage | null;
  error: string | null;
  forbidden: boolean;
};

export type ActiveUserDialog =
  | { kind: "role"; user: AdminUserItem; role: ManageableUserRole }
  | { kind: "grading" | "promotion"; user: AdminUserItem };

export function useAdminUsers(
  token: string,
  handleError: (error: unknown) => void,
) {
  const [query, setQuery] = useState("");
  const [request, setRequest] = useState<UsersRequest>({
    query: "",
    offset: 0,
    limit: defaultUsersLimit,
  });
  const [result, setResult] = useState<UsersListResult | null>(null);
  const [dialog, setDialog] = useState<ActiveUserDialog | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);

  const mutation = useRef(false);
  const mounted = useRef(false);
  const opener = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const search = useRef<HTMLInputElement>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load =
      request.offset === 0 && request.limit === defaultUsersLimit
        ? getAdminUsers(token, request.query)
        : getAdminUsers(token, request.query, {
            limit: request.limit,
            offset: request.offset,
          });
    load
      .then((page) => {
        if (cancelled) return;
        setResult({ request, page, error: null, forbidden: false });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof ApiError && error.status === 401)
          handleError(error);
        setResult({
          request,
          page: null,
          error:
            error instanceof Error ? error.message : "Unable to load accounts",
          forbidden: error instanceof ApiError && error.status === 403,
        });
      });
    return () => {
      cancelled = true;
    };
  }, [request, token, handleError]);

  useEffect(() => {
    if (!dialog && opener.current) {
      if (success || !opener.current.isConnected) heading.current?.focus();
      else opener.current.focus();
      opener.current = null;
    }
  }, [dialog, success]);

  const current = result?.request === request ? result : null;
  const page = current?.page ?? null;

  function reload() {
    setRequest((previous) => ({ ...previous }));
  }

  function submitSearch() {
    setSuccess(null);
    setRequest({ query: query.trim(), offset: 0, limit: defaultUsersLimit });
  }

  function clearSearch() {
    setQuery("");
    setSuccess(null);
    setRequest({ query: "", offset: 0, limit: defaultUsersLimit });
    search.current?.focus();
  }

  function goToOffset(offset: number) {
    setRequest((previous) => ({
      query: previous.query,
      offset,
      limit: previous.limit,
    }));
  }

  function openDialog(next: ActiveUserDialog) {
    if (dialog || mutation.current) return;
    opener.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    setProblem(null);
    setNeedsRefresh(false);
    setSuccess(null);
    setDialog(next);
  }

  function closeDialog(refresh = false) {
    if (mutation.current) return;
    setDialog(null);
    setProblem(null);
    setNeedsRefresh(false);
    if (refresh) reload();
  }

  function completeDialog(message: string) {
    setDialog(null);
    setSuccess(message);
    setProblem(null);
    setNeedsRefresh(false);
    reload();
  }

  async function submitDialogMutation(selection?: GradingSelection) {
    if (
      !dialog ||
      dialog.kind === "promotion" ||
      mutation.current ||
      needsRefresh
    )
      return;
    if (dialog.kind === "grading" && !selection) return;

    mutation.current = true;
    setBusy(true);
    setProblem(null);

    try {
      if (dialog.kind === "role") {
        const changed = await changeAdminUserRole(
          token,
          dialog.user.id,
          dialog.role,
        );
        if (mounted.current) {
          completeDialog(
            `${changed.user.fullName} is now a ${changed.user.role === "contributor" ? "Contributor" : "Learner"}.`,
          );
        }
      } else if (selection) {
        const changed = await updateGradingPermissions(
          token,
          dialog.user.id,
          {
            ...selection,
            expected_permissions: {
              grade_short_answers: dialog.user.grade_short_answers,
              grade_essays: dialog.user.grade_essays,
            },
          },
        );
        if (mounted.current) {
          completeDialog(
            `${changed.user.fullName}'s grading permissions were saved.`,
          );
        }
      }
    } catch (error) {
      if (!mounted.current) return;
      if (error instanceof ApiError && error.status === 401) {
        handleError(error);
        setNeedsRefresh(true);
        setProblem(error.message);
      } else if (
        error instanceof ApiError &&
        [403, 404, 409].includes(error.status)
      ) {
        setProblem(
          `${error.message} Close this dialog to refresh the current account.`,
        );
        setNeedsRefresh(true);
      } else if (!(error instanceof ApiError) || error.status >= 500) {
        setProblem(
          "We could not confirm the change. Close this dialog to refresh the account before trying again.",
        );
        setNeedsRefresh(true);
      } else {
        setProblem(error.message);
      }
    } finally {
      mutation.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  return {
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
  };
}
