"use client";

import { useLayoutEffect, useRef, useState } from "react";

/** Serializes import operations and ignores work after the workflow unmounts. */
export function useImportOperation() {
  const active = useRef(false);
  const locked = useRef(false);
  const [busy, setBusy] = useState(false);

  useLayoutEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  function begin(): boolean {
    if (!active.current || locked.current) return false;
    locked.current = true;
    setBusy(true);
    return true;
  }

  function finish() {
    locked.current = false;
    if (active.current) setBusy(false);
  }

  return {
    busy,
    begin,
    finish,
    isActive: () => active.current,
    isLocked: () => locked.current,
  };
}
