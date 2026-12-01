"use client";

import { useEffect, useRef, useState } from "react";

import { useAuth } from "@/features/auth/AuthProvider";
import { ApiError } from "@/shared/api/api-client";
import {
  getJournal,
  journalError,
  journalPageSize,
  removeJournalEntry,
} from "@/lib/journal";
import type { SavedQuestion, SavedQuestionPage } from "@/types/journal.types";

type Query = { offset: number; revision: number };

export type JournalResult =
  | { kind: "success"; page: SavedQuestionPage }
  | { kind: "error"; message: string; retryable: boolean };

type LoadState = Query & { result: JournalResult };

export type RemovalState = {
  id: string;
  pending: boolean;
  error: string | null;
};

export function useAnswerJournal(accessToken: string, initialOffset: number) {
  const { logout } = useAuth();
  const [query, setQuery] = useState<Query>({
    offset: initialOffset,
    revision: 0,
  });
  const [state, setState] = useState<LoadState | null>(null);
  const [removal, setRemoval] = useState<RemovalState | null>(null);
  const [notice, setNotice] = useState("");
  const headingRef = useRef<HTMLHeadingElement>(null);
  const mutation = useRef<AbortController | null>(null);

  const result =
    state?.offset === query.offset && state.revision === query.revision
      ? state.result
      : null;

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const page = await getJournal(
          accessToken,
          query.offset,
          controller.signal,
        );
        if (controller.signal.aborted) return;

        // Another tab may have removed the last item on this page.
        if (page.items.length === 0 && query.offset > 0) {
          const lastOffset =
            Math.floor(Math.max(0, page.total - 1) / journalPageSize) *
            journalPageSize;
          if (lastOffset < query.offset) {
            setQuery((current) => ({
              offset: lastOffset,
              revision: current.revision + 1,
            }));
            return;
          }
        }

        if (page.items.length === 0 && page.total > 0) {
          setState({
            ...query,
            result: {
              kind: "error",
              message:
                "Your journal changed while loading. Please refresh to see your saved questions.",
              retryable: true,
            },
          });
          return;
        }

        setState({ ...query, result: { kind: "success", page } });
      } catch (error: unknown) {
        if (controller.signal.aborted) return;
        setState({
          ...query,
          result: { kind: "error", ...journalError(error) },
        });
        if (error instanceof ApiError && error.status === 401) logout();
      }
    }

    void load();
    return () => controller.abort();
  }, [accessToken, query, logout]);

  useEffect(() => () => mutation.current?.abort(), []);

  function refresh(offset = query.offset) {
    if (mutation.current) return;
    setRemoval(null);
    setQuery((current) => ({ offset, revision: current.revision + 1 }));
  }

  async function remove(entry: SavedQuestion) {
    if (mutation.current) return;
    const controller = new AbortController();
    mutation.current = controller;
    setRemoval({ id: entry.id, pending: true, error: null });
    setNotice("");

    try {
      try {
        await removeJournalEntry(entry.id, accessToken, controller.signal);
      } catch (error: unknown) {
        // An entry already removed in another tab is already in the desired state.
        if (!(error instanceof ApiError && error.status === 404)) throw error;
      }
      if (controller.signal.aborted) return;

      setRemoval(null);
      setNotice(
        `Question ${entry.position} removed from your journal. Your exam and score are unchanged.`,
      );
      setQuery((current) => ({ ...current, revision: current.revision + 1 }));
      headingRef.current?.focus();
    } catch (error: unknown) {
      if (controller.signal.aborted) return;
      setRemoval({
        id: entry.id,
        pending: false,
        error:
          error instanceof ApiError && error.status === 401
            ? "Your session has expired. Please sign in again."
            : "We could not confirm removal. Retry removal or cancel and refresh your journal. Your exam and score are unchanged.",
      });
      if (error instanceof ApiError && error.status === 401) logout();
    } finally {
      if (mutation.current === controller) mutation.current = null;
    }
  }

  return {
    query,
    result,
    removal,
    notice,
    busy: removal?.pending === true,
    headingRef,
    refresh,
    remove,
    clearRemoval: () => setRemoval(null),
  };
}