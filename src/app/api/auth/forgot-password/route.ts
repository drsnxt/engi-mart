import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appUser, passwordResetToken } from "@/db/schema";
import { forgotPasswordSchema } from "@/lib/validation";
import {
  generateOpaqueToken,
  hashOpaqueToken,
  normalizeEmail,
} from "@/lib/auth";

const RESET_TTL_MS = 1000 * 60 * 30; // 30 minutes

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = forgotPasswordSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Enter a valid email address." },
        { status: 400 }
      );
    }

    const email = normalizeEmail(parsed.data.email);
    const user = await db.query.appUser.findFirst({
      where: eq(appUser.email, email),
    });

    let devResetUrl: string | undefined;

    if (user) {
      const token = generateOpaqueToken();
      const tokenHash = hashOpaqueToken(token);
      const expiresAt = new Date(Date.now() + RESET_TTL_MS);

      await db.insert(passwordResetToken).values({
        userId: user.id,
        tokenHash,
        expiresAt,
      });

      const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
      const resetPath = `/reset-password?token=${token}`;
      if (process.env.NODE_ENV !== "production") {
        devResetUrl = `${baseUrl}${resetPath}`;
        console.info(`[ENGI-MART local password reset] ${email} -> ${devResetUrl}`);
      }
    }

    return NextResponse.json({
      success: true,
      message:
        "If an account exists for that email, a password reset link has been generated.",
      ...(devResetUrl ? { devResetUrl } : {}),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Could not process password reset request", message },
      { status: 500 }
    );
  }
}
