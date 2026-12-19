import { NextResponse, type NextRequest } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { randomUUID } from "crypto";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getUserModel } from "@/models/User";
import { getTenantModel } from "@/models/Tenant";
import { getAuditEventModel } from "@/models/AuditEvent";
import { getSuperAdminCredentialModel } from "@/models/SuperAdminCredential";
import { getRefreshTokenModel } from "@/models/RefreshToken";
import { ensureSeededUsers } from "@/lib/auth/seed";
import {
  ACCESS_TOKEN_MAX_AGE,
  REFRESH_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  generateRefreshToken,
  getRefreshTokenMaxAge,
  signSessionToken,
} from "@/lib/auth/session";
import type { SessionUser } from "@/types/auth.types";

const LoginSchema = z.object({
  email: z.string().min(2, "Please enter your email or username"),
  password: z.string().min(1, "Password is required"),
  rememberMe: z.boolean().optional(),
});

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

export async function POST(req: NextRequest) {
  const correlationId = randomUUID();

  try {
    const body = await req.json();
    const parsed = LoginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid credentials" },
        { status: 400 }
      );
    }

    const { email, password, rememberMe = true } = parsed.data;
    const identifier = email.toLowerCase().trim();

    await ensureSeededUsers();

    const conn = await getCoreConnection();
    const SuperAdminCredential = getSuperAdminCredentialModel(conn);
    const User = getUserModel(conn);
    const Tenant = getTenantModel(conn);
    const AuditEvent = getAuditEventModel(conn);

    // 1. Check dedicated superadmin_credentials collection first (username or email)
    const saDoc = await SuperAdminCredential.findOne({
      $or: [{ email: identifier }, { username: identifier }],
    });

    let sessionUser: SessionUser | null = null;

    if (saDoc) {
      if (!saDoc.isActive) {
        return NextResponse.json(
          { error: "SuperAdmin account is disabled" },
          { status: 401 }
        );
      }
      const isMatch = password === saDoc.password;
      if (!isMatch) {
        await AuditEvent.create({
          tenantId: saDoc.tenantId,
          actorId: saDoc._id,
          actorEmail: saDoc.email,
          action: "login",
          resourceType: "SuperAdminCredential",
          decision: "DENY",
          reason: "Invalid SuperAdmin password",
          correlationId,
          ip: req.headers.get("x-forwarded-for") ?? "",
        });
        return NextResponse.json(
          { error: "Invalid email/username or password" },
          { status: 401 }
        );
      }

      const tenant = await Tenant.findById(saDoc.tenantId);
      sessionUser = {
        id: String(saDoc._id),
        name: saDoc.name,
        email: saDoc.email,
        roleCode: "SUPERADMIN",
        roleTitle: saDoc.roleTitle,
        department: "PLATFORM",
        tier: "SUPERADMIN",
        hierarchyLevel: 0,
        tenantId: String(saDoc.tenantId),
        tenantName: tenant?.name ?? "Enterprise Workspace",
        allowedModules: ["executives", ...ALL_MODULES],
        tokenVersion: saDoc.tokenVersion,
      };
    } else {
      // 2. Standard hierarchy Users collection
      const userDoc = await User.findOne({ email: identifier });
      if (!userDoc || !userDoc.isActive) {
        return NextResponse.json(
          { error: "Invalid email/username or password" },
          { status: 401 }
        );
      }

      const isMatch = await bcrypt.compare(password, userDoc.passwordHash);
      if (!isMatch) {
        await AuditEvent.create({
          tenantId: userDoc.tenantId,
          actorId: userDoc._id,
          actorEmail: userDoc.email,
          action: "login",
          resourceType: "AuthSession",
          decision: "DENY",
          reason: "Invalid password",
          correlationId,
          ip: req.headers.get("x-forwarded-for") ?? "",
        });
        return NextResponse.json(
          { error: "Invalid email/username or password" },
          { status: 401 }
        );
      }

      const tenant = await Tenant.findById(userDoc.tenantId);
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

    const token = await signSessionToken(sessionUser);
    const refreshMaxAge = getRefreshTokenMaxAge(Boolean(rememberMe));
    const { raw: rawRefreshToken, hash: refreshTokenHash } = generateRefreshToken();

    const RefreshToken = getRefreshTokenModel(conn);
    await RefreshToken.create({
      tenantId: sessionUser.tenantId,
      userId: sessionUser.id,
      isSuperAdmin: sessionUser.roleCode === "SUPERADMIN",
      tokenHash: refreshTokenHash,
      tokenVersion: sessionUser.tokenVersion,
      rememberMe: Boolean(rememberMe),
      expiresAt: new Date(Date.now() + refreshMaxAge * 1000),
      userAgent: req.headers.get("user-agent") ?? "",
      ip: req.headers.get("x-forwarded-for") ?? "",
    });

    await AuditEvent.create({
      tenantId: sessionUser.tenantId,
      actorId: sessionUser.id,
      actorEmail: sessionUser.email,
      action: "login",
      resourceType: "AuthSession",
      decision: "ALLOW",
      reason: `Signed in as ${sessionUser.roleCode} (${sessionUser.department})`,
      correlationId,
      ip: req.headers.get("x-forwarded-for") ?? "",
    });

    const isHttps =
      req.nextUrl.protocol === "https:" ||
      req.headers.get("x-forwarded-proto") === "https";

    const res = NextResponse.json({ user: sessionUser }, { status: 200 });
    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttps,
      path: "/",
      maxAge: ACCESS_TOKEN_MAX_AGE,
    });
    res.cookies.set(REFRESH_COOKIE_NAME, rawRefreshToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttps,
      path: "/",
      maxAge: refreshMaxAge,
    });

    return res;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Authentication error";
    return NextResponse.json({ error: message, correlationId }, { status: 500 });
  }
}
