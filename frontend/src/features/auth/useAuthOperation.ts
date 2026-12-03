"use client";

import { useLayoutEffect, useMemo } from "react";

/** A committed scope owns exactly one request and its synchronous lock. */
function createAuthOperationScope(identity: { token: string | null; ready: boolean }) {
  let active = false;
  let current: AbortController | null = null;

  return {
    activate() {
      active = true;
    },
    dispose() {
      // Detach first: abort listeners and delayed finally blocks must not
      // retain the old lock or release a replacement scope's request.
      active = false;
      const abandoned = current;
      current = null;
      abandoned?.abort();
    },
    begin() {
      if (!active || !identity.ready || current) return null;
      const request = new AbortController();
      current = request;
      return request;
    },
    isCurrent(request: AbortController) {
      return active && current === request && !request.signal.aborted;
    },
    isLocked() {
      return current !== null;
    },
    finish(request: AbortController) {
      if (!active || current !== request) return false;
      current = null;
      return true;
    },
  };
}

/** Locks authentication submissions and invalidates work when its scope ends. */
export function useAuthOperation(token: string | null, ready: boolean) {
  const scope = useMemo(
    () => createAuthOperationScope({ token, ready }),
    [token, ready],
  );

  useLayoutEffect(() => {
    scope.activate();
    return () => scope.dispose();
  }, [scope]);

  return scope;
}
