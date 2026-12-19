import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import type { SessionUser } from "@/types/auth.types";

export const SESSION_COOKIE_NAME = "emp_session";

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
    .setExpirationTime("7d")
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
