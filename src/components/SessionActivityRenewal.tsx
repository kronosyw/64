"use client";

import { useSession } from "next-auth/react";
import { useEffect, useRef } from "react";

/** Throttle session refresh so bursts of input do not hammer /api/auth/session. */
const RENEW_THROTTLE_MS = 60_000;

export function SessionActivityRenewal() {
  const { status, update } = useSession();
  const lastRenew = useRef(0);

  useEffect(() => {
    if (status !== "authenticated") return;

    const onActivity = () => {
      const now = Date.now();
      if (now - lastRenew.current < RENEW_THROTTLE_MS) return;
      lastRenew.current = now;
      void update();
    };

    const events = ["mousedown", "keydown", "touchstart", "scroll"] as const;
    for (const type of events) {
      window.addEventListener(type, onActivity, { passive: true });
    }
    return () => {
      for (const type of events) {
        window.removeEventListener(type, onActivity);
      }
    };
  }, [status, update]);

  return null;
}