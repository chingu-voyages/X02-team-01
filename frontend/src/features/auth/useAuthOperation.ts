"use client";

import { useLayoutEffect, useMemo, useRef } from "react";

/** Locks authentication submissions and invalidates work when its scope ends. */
export function useAuthOperation(token: string | null, ready: boolean) {
  const current = useRef<AbortController | null>(null);

  useLayoutEffect(() => {
    return () => {
      current.current?.abort();
    };
  }, [token, ready]);

  return useMemo(() => ({
    begin() {
      if (!ready || current.current) return null;
      const request = new AbortController();
      current.current = request;
      return request;
    },
    isCurrent(request: AbortController) {
      return current.current === request && !request.signal.aborted;
    },
    isLocked() {
      return current.current !== null;
    },
    finish(request: AbortController) {
      if (current.current !== request) return false;
      current.current = null;
      return true;
    },
  }), [ready]);
}
