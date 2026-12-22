import { NextResponse, type NextRequest } from "next/server";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getRefreshTokenModel } from "@/models/RefreshToken";
import { getUserModel } from "@/models/User";
import { getTenantModel } from "@/models/Tenant";
import { getSuperAdminCredentialModel } from "@/models/SuperAdminCredential";
import {
  ACCESS_TOKEN_MAX_AGE,
  REFRESH_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  generateRefreshToken,
  getRefreshTokenMaxAge,
  hashRefreshToken,
  signSessionToken,
} from "@/lib/auth/session";
import type { SessionUser } from "@/types/auth.types";

const ALL_MODULES = [
  "overview",
  "admin_setup",
  "org",
  "users",
  "policies",
  "audit",
  "leads",
  "deals",
  "tasks",
  "orders",
  "billing",
  "support",
  "hr",
  "procurement",
  "finance",
  "telemetry",
  "engineering",
  "legal",
  "portal",
  "contacts",
  "reports",
  "settings",
];

/** How long a just-rotated refresh token stays usable, for concurrent refreshes. */
const ROTATION_GRACE_MS = 30_000;

function clearAuthCookies(res: NextResponse) {
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  res.cookies.set(REFRESH_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return res;
}

export async function POST(req: NextRequest) {
  const rawRefresh = req.cookies.get(REFRESH_COOKIE_NAME)?.value;
  if (!rawRefresh) {
    return clearAuthCookies(
      NextResponse.json({ error: "Refresh token missing" }, { status: 401 })
    );
  }

  const conn = await getCoreConnection();
  const RefreshToken = getRefreshTokenModel(conn);
  const Tenant = getTenantModel(conn);

  const tokenHash = hashRefreshToken(rawRefresh);
  const stored = await RefreshToken.findOne({ tokenHash });

  if (!stored) {
    return clearAuthCookies(
      NextResponse.json({ error: "Invalid refresh token" }, { status: 401 })
    );
  }

  // A token rotated moments ago is still accepted: two refreshes sent with the
  // same cookie (two tabs, a reload mid-refresh, a dropped Set-Cookie) are a
  // normal race, not token theft, and must not log the user out.
  const inRotationGrace =
    Boolean(stored.revokedAt && stored.replacedByHash) &&
    Date.now() - (stored.revokedAt as Date).getTime() < ROTATION_GRACE_MS;

  // Reuse detection: if an already-revoked token is presented, revoke all sessions for this user.
  if (stored.revokedAt && !inRotationGrace) {
    await RefreshToken.updateMany(
      { userId: stored.userId, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
    return clearAuthCookies(
      NextResponse.json({ error: "Refresh token revoked" }, { status: 401 })
    );
  }

  if (stored.expiresAt.getTime() <= Date.now()) {
    await RefreshToken.updateOne({ _id: stored._id }, { $set: { revokedAt: new Date() } });
    return clearAuthCookies(
      NextResponse.json({ error: "Refresh token expired" }, { status: 401 })
    );
  }

  // Rebuild fresh SessionUser from live DB (reflects role/org/company changes immediately)
  let sessionUser: SessionUser | null = null;
  if (stored.isSuperAdmin) {
    const SuperAdminCredential = getSuperAdminCredentialModel(conn);
    const admin = await SuperAdminCredential.findById(stored.userId).lean();
    if (!admin || !admin.isActive || admin.tokenVersion !== stored.tokenVersion) {
      await RefreshToken.updateOne({ _id: stored._id }, { $set: { revokedAt: new Date() } });
      return clearAuthCookies(
        NextResponse.json({ error: "Account inactive or token invalidated" }, { status: 401 })
      );
    }
    const tenant = await Tenant.findById(admin.tenantId).lean();
    sessionUser = {
      id: String(admin._id),
      name: admin.name,
      email: admin.email,
      roleCode: "SUPERADMIN",
      roleTitle: admin.roleTitle || "Super Administrator",
      department: "PLATFORM",
      tier: "SUPERADMIN",
      hierarchyLevel: 0,
      tenantId: String(admin.tenantId),
      tenantName: tenant?.name ?? "Platform Workspace",
      allowedModules: ALL_MODULES,
      tokenVersion: admin.tokenVersion,
    };
  } else {
    const User = getUserModel(conn);
    const userDoc = await User.findById(stored.userId).lean();
    if (!userDoc || !userDoc.isActive || userDoc.tokenVersion !== stored.tokenVersion) {
      await RefreshToken.updateOne({ _id: stored._id }, { $set: { revokedAt: new Date() } });
      return clearAuthCookies(
        NextResponse.json({ error: "Account inactive or token invalidated" }, { status: 401 })
      );
    }
    const tenant = await Tenant.findById(userDoc.tenantId).lean();
    sessionUser = {
      id: String(userDoc._id),
      name: userDoc.name,
      email: userDoc.email,
      roleCode: userDoc.roleCode,
      roleTitle: userDoc.roleTitle,
      department: userDoc.department,
      tier: userDoc.tier,
      hierarchyLevel: userDoc.hierarchyLevel,
      tenantId: String(userDoc.tenantId),
      tenantName: tenant?.name ?? "Enterprise Workspace",
      orgUnitId: userDoc.orgUnitId ? String(userDoc.orgUnitId) : undefined,
      orgUnitName: userDoc.orgUnitName ?? undefined,
      companyId: userDoc.companyId ? String(userDoc.companyId) : undefined,
      companyName: userDoc.companyName ?? undefined,
      allowedModules:
        userDoc.roleCode === "SUPERADMIN" ||
        userDoc.roleCode === "DIRECTOR" ||
        userDoc.roleCode === "CEO"
          ? ALL_MODULES
          : userDoc.hierarchyLevel === 3
            ? Array.from(new Set(["admin_setup", ...(userDoc.allowedModules ?? [])]))
            : Array.from(userDoc.allowedModules ?? []),
      tokenVersion: userDoc.tokenVersion,
    };
  }

  // Rotate refresh token (revoke old, issue new)
  const { raw: nextRawRefresh, hash: nextRefreshHash } = generateRefreshToken();
  const refreshMaxAge = getRefreshTokenMaxAge(stored.rememberMe);
  const newAccessToken = await signSessionToken(sessionUser);

  // Keep the original revokedAt on a grace-window reuse so the window never extends.
  if (!stored.revokedAt) {
    await RefreshToken.updateOne(
      { _id: stored._id },
      { $set: { revokedAt: new Date(), replacedByHash: nextRefreshHash } }
    );
  }
  await RefreshToken.create({
    tenantId: sessionUser.tenantId,
    userId: sessionUser.id,
    isSuperAdmin: stored.isSuperAdmin,
    tokenHash: nextRefreshHash,
    tokenVersion: sessionUser.tokenVersion,
    rememberMe: stored.rememberMe,
    expiresAt: new Date(Date.now() + refreshMaxAge * 1000),
    userAgent: req.headers.get("user-agent") ?? "",
    ip: req.headers.get("x-forwarded-for") ?? "",
  });

  const isHttps =
    req.nextUrl.protocol === "https:" ||
    req.headers.get("x-forwarded-proto") === "https";

  const res = NextResponse.json({ ok: true, user: sessionUser }, { status: 200 });
  res.cookies.set(SESSION_COOKIE_NAME, newAccessToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: ACCESS_TOKEN_MAX_AGE,
  });
  res.cookies.set(REFRESH_COOKIE_NAME, nextRawRefresh, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: refreshMaxAge,
  });

  return res;
}
