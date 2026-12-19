"use client";

import { createContext, use, type ReactNode } from "react";
import type { SessionUser } from "@/types/auth.types";

const SessionUserContext = createContext<SessionUser | null>(null);

/** Provided once by the dashboard layout, from the session read on the server. */
export function SessionUserProvider({
  user,
  children,
}: {
  user: SessionUser;
  children: ReactNode;
}) {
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
