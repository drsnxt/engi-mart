import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { authSession } from "@/db/schema";
import {
  SESSION_COOKIE_NAME,
  clearSessionCookie,
  hashOpaqueToken,
} from "@/lib/auth";

export async function POST(req: NextRequest) {
  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (token) {
    await db
      .delete(authSession)
      .where(eq(authSession.tokenHash, hashOpaqueToken(token)))
      .catch(() => {});
  }

  const res = NextResponse.json({ success: true });
  clearSessionCookie(res);
  return res;
}
