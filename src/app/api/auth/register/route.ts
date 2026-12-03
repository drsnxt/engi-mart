import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appUser } from "@/db/schema";
import { registerSchema } from "@/lib/validation";
import {
  attachSessionCookie,
  createUserSession,
  hashPassword,
  normalizeEmail,
} from "@/lib/auth";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = registerSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid registration input", details: parsed.error.issues },
        { status: 400 }
      );
    }

    const email = normalizeEmail(parsed.data.email);
    const existing = await db.query.appUser.findFirst({
      where: eq(appUser.email, email),
    });

    if (existing) {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 }
      );
    }

    const [created] = await db
      .insert(appUser)
      .values({
        name: parsed.data.name,
        email,
        passwordHash: hashPassword(parsed.data.password),
        role: parsed.data.role,
      })
      .returning({
        id: appUser.id,
        name: appUser.name,
        email: appUser.email,
        role: appUser.role,
      });

    const { token, expiresAt } = await createUserSession(created.id);
    const res = NextResponse.json({ user: created }, { status: 201 });
    attachSessionCookie(res, token, expiresAt);
    return res;
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Registration failed", message },
      { status: 500 }
    );
  }
}
