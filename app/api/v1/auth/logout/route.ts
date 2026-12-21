import { NextResponse, type NextRequest } from "next/server";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getRefreshTokenModel } from "@/models/RefreshToken";
import {
  REFRESH_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  hashRefreshToken,
} from "@/lib/auth/session";

export async function POST(req: NextRequest) {
  const rawRefresh = req.cookies.get(REFRESH_COOKIE_NAME)?.value;
  if (rawRefresh) {
    try {
      const conn = await getCoreConnection();
      const RefreshToken = getRefreshTokenModel(conn);
      await RefreshToken.updateOne(
        { tokenHash: hashRefreshToken(rawRefresh), revokedAt: null },
        { $set: { revokedAt: new Date() } }
      );
    } catch {
      // Always clear cookies even if DB revocation fails
    }
  }

  const res = NextResponse.json({ ok: true }, { status: 200 });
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
