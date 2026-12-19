import crypto from "crypto";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import type { SessionUser } from "@/types/auth.types";

export const SESSION_COOKIE_NAME = "emp_session";
export const REFRESH_COOKIE_NAME = "emp_refresh";

/** Short-lived access token (15 minutes). */
export const ACCESS_TOKEN_MAX_AGE = 60 * 15;
/** Refresh token lifetime: 7 days with rememberMe, 12 hours otherwise. */
export function getRefreshTokenMaxAge(rememberMe: boolean): number {
  return rememberMe ? 60 * 60 * 24 * 7 : 60 * 60 * 12;
}

export function generateRefreshToken(): { raw: string; hash: string } {
  const raw = crypto.randomBytes(48).toString("base64url");
  const hash = hashRefreshToken(raw);
  return { raw, hash };
}

export function hashRefreshToken(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

function getSecretKey(): Uint8Array {
  const secret =
    process.env.AUTH_SECRET || "dev-fallback-secret-change-in-production-32chars";
  return new TextEncoder().encode(secret);
}

export async function signSessionToken(user: SessionUser): Promise<string> {
  return new SignJWT({
    sub: user.id,
    role: user.roleCode,
    roleCode: user.roleCode,
    roleTitle: user.roleTitle,
    department: user.department,
    tier: user.tier,
    hierarchyLevel: user.hierarchyLevel,
    tenantId: user.tenantId,
    tokenVersion: user.tokenVersion,
    user,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime("15m")
    .sign(getSecretKey());
}

export async function verifySessionToken(
  token: string
): Promise<SessionUser | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    if (!payload.user) return null;
    const user = payload.user as SessionUser;
    // Ensure top-level token role/department claims stay authoritative
    return {
      ...user,
      roleCode: (payload.roleCode as string) ?? user.roleCode,
      roleTitle: (payload.roleTitle as string) ?? user.roleTitle,
      department: (payload.department as SessionUser["department"]) ?? user.department,
      tier: (payload.tier as SessionUser["tier"]) ?? user.tier,
      hierarchyLevel:
        typeof payload.hierarchyLevel === "number"
          ? payload.hierarchyLevel
          : user.hierarchyLevel,
      tenantId: (payload.tenantId as string) ?? user.tenantId,
    };
  } catch {
    return null;
  }
}

export async function getSessionUser(): Promise<SessionUser | null> {
  // cookies() is deliberately outside any try/catch: during prerendering it
  // throws a control-flow signal that Next.js must receive to mark the read as
  // request-time. verifySessionToken already turns bad tokens into null.
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}
