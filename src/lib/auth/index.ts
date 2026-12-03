import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import type { NextRequest, NextResponse } from "next/server";
import { and, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { appUser, authSession } from "@/db/schema";

export const SESSION_COOKIE_NAME = "engi_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14; // 14 days

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: "student" | "retailer" | "admin";
};

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const keyBuf = Buffer.from(keyHex, "hex");
    const derivedBuf = scryptSync(password, salt, 64);
    if (keyBuf.length !== derivedBuf.length) return false;
    return timingSafeEqual(keyBuf, derivedBuf);
  } catch {
    return false;
  }
}

export function generateOpaqueToken(): string {
  return randomBytes(32).toString("hex");
}

export function hashOpaqueToken(token: string): string {
  const secret = process.env.AUTH_SECRET || "engi-mart-local-dev-secret";
  return createHash("sha256").update(`${secret}:${token}`).digest("hex");
}

export async function createUserSession(userId: string): Promise<{
  token: string;
  expiresAt: Date;
}> {
  const token = generateOpaqueToken();
  const tokenHash = hashOpaqueToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await db.insert(authSession).values({
    userId,
    tokenHash,
    expiresAt,
  });

  return { token, expiresAt };
}

export function attachSessionCookie(
  res: NextResponse,
  token: string,
  expiresAt: Date
): void {
  const isHttps =
    process.env.NODE_ENV === "production" &&
    Boolean(process.env.NEXT_PUBLIC_APP_URL?.startsWith("https://"));

  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
    secure: isHttps,
  });
}

export function clearSessionCookie(res: NextResponse): void {
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export async function getUserFromSessionToken(
  token: string | undefined | null
): Promise<AuthUser | null> {
  if (!token) return null;
  const tokenHash = hashOpaqueToken(token);
  const now = new Date();

  const rows = await db
    .select({
      id: appUser.id,
      name: appUser.name,
      email: appUser.email,
      role: appUser.role,
    })
    .from(authSession)
    .innerJoin(appUser, eq(authSession.userId, appUser.id))
    .where(and(eq(authSession.tokenHash, tokenHash), gt(authSession.expiresAt, now)))
    .limit(1);

  if (rows.length === 0) return null;
  const user = rows[0];
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: (user.role as AuthUser["role"]) || "student",
  };
}

export async function getCurrentUser(req?: NextRequest): Promise<AuthUser | null> {
  if (req) {
    const cookieToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;
    return getUserFromSessionToken(cookieToken);
  }
  try {
    const cookieStore = await cookies();
    const cookieToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    return getUserFromSessionToken(cookieToken);
  } catch {
    return null;
  }
}
