"use client";

import { createContext, use, useEffect, type ReactNode } from "react";
import type { SessionUser } from "@/types/auth.types";

const SessionUserContext = createContext<SessionUser | null>(null);

/** Refresh the 15m access token every 10 minutes while the tab is open. */
const REFRESH_INTERVAL_MS = 1000 * 60 * 10;

// Shared across StrictMode double-mounts so we never trigger parallel refresh rotation.
let inFlightRefresh: Promise<boolean> | null = null;
let lastRefreshAt = 0;

async function silentRefresh(force = false): Promise<boolean> {
  if (!force && Date.now() - lastRefreshAt < 1000 * 30) {
    return true;
  }
  if (inFlightRefresh) return inFlightRefresh;

  inFlightRefresh = (async () => {
    try {
      const res = await fetch("/api/v1/auth/refresh", {
        method: "POST",
        credentials: "same-origin",
      });
      if (res.ok) {
        lastRefreshAt = Date.now();
        return true;
      }
      // Session is gone (no/invalid/expired refresh token): stop retrying and
      // send the user to login instead of leaving pages stuck on 401s.
      if (res.status === 401) {
        window.location.replace("/");
      }
      return false;
    } catch {
      return false;
    } finally {
      inFlightRefresh = null;
    }
  })();

  return inFlightRefresh;
}

export function useSessionKeepAlive() {
  useEffect(() => {
    // Refresh immediately on mount (if not refreshed in the last 30s) so HMR
    // reloads and navigations never restart the timer past the 15m access TTL.
    void silentRefresh();

    const interval = window.setInterval(() => {
      void silentRefresh(true);
    }, REFRESH_INTERVAL_MS);

    const onVisibility = () => {
      if (
        document.visibilityState === "visible" &&
        Date.now() - lastRefreshAt > REFRESH_INTERVAL_MS
      ) {
        void silentRefresh(true);
      }
    };
    const onFocus = () => {
      if (Date.now() - lastRefreshAt > REFRESH_INTERVAL_MS) {
        void silentRefresh(true);
      }
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
    };
  }, []);
}

/** Provided once by the dashboard layout, from the session read on the server. */
export function SessionUserProvider({
  user,
  children,
}: {
  user: SessionUser;
  children: ReactNode;
}) {
  useSessionKeepAlive();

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
