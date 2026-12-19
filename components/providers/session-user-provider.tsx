"use client";

import { createContext, use, useEffect, type ReactNode } from "react";
import type { SessionUser } from "@/types/auth.types";

const SessionUserContext = createContext<SessionUser | null>(null);

/** Refresh the 15m access token silently every 12 minutes while the tab is open. */
const REFRESH_INTERVAL_MS = 1000 * 60 * 12;

/** Provided once by the dashboard layout, from the session read on the server. */
export function SessionUserProvider({
  user,
  children,
}: {
  user: SessionUser;
  children: ReactNode;
}) {
  useEffect(() => {
    let cancelled = false;
    let lastRefresh = Date.now();

    const silentRefresh = async () => {
      if (cancelled) return;
      try {
        const res = await fetch("/api/v1/auth/refresh", {
          method: "POST",
          credentials: "same-origin",
        });
        if (res.ok) {
          lastRefresh = Date.now();
        }
      } catch {
        // Ignore transient network errors; next tick/visibility event will retry
      }
    };

    const interval = window.setInterval(silentRefresh, REFRESH_INTERVAL_MS);
    const onVisibility = () => {
      if (
        document.visibilityState === "visible" &&
        Date.now() - lastRefresh > REFRESH_INTERVAL_MS
      ) {
        void silentRefresh();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return <SessionUserContext value={user}>{children}</SessionUserContext>;
}

/**
 * The signed-in user, resolved on the server during rendering.
 * Replaces client-side fetches of /api/v1/auth/me inside the dashboard.
 */
export function useSessionUser(): SessionUser {
  const user = use(SessionUserContext);
  if (!user) {
    throw new Error("useSessionUser must be used inside the dashboard layout");
  }
  return user;
}
