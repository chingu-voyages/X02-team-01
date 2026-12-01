"use client";

import { useLayoutEffect, useMemo, useRef } from "react";

/** One in-flight operation per mounted administrative session. */
export function useAdminOperation() {
  const active = useRef(false);
  const locked = useRef(false);

  useLayoutEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  return useMemo(() => ({
    begin() {
      if (!active.current || locked.current) return false;
      locked.current = true;
      return true;
    },
    finish() {
      locked.current = false;
    },
    isActive: () => active.current,
    isLocked: () => locked.current,
  }), []);
}
