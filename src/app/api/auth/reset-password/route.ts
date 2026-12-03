import { NextRequest, NextResponse } from "next/server";
import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db";
import { appUser, authSession, passwordResetToken } from "@/db/schema";
import { resetPasswordSchema } from "@/lib/validation";
import { hashOpaqueToken, hashPassword } from "@/lib/auth";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = resetPasswordSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid reset token or password (min 8 chars)." },
        { status: 400 }
      );
    }

    const tokenHash = hashOpaqueToken(parsed.data.token);
    const now = new Date();

    const record = await db.query.passwordResetToken.findFirst({
      where: and(
        eq(passwordResetToken.tokenHash, tokenHash),
        isNull(passwordResetToken.usedAt),
        gt(passwordResetToken.expiresAt, now)
      ),
    });

    if (!record) {
      return NextResponse.json(
        { error: "Reset token is invalid or expired." },
        { status: 400 }
      );
    }

    await db
      .update(appUser)
      .set({
        passwordHash: hashPassword(parsed.data.newPassword),
        updatedAt: now,
      })
      .where(eq(appUser.id, record.userId));

    await db
      .update(passwordResetToken)
      .set({ usedAt: now })
      .where(eq(passwordResetToken.id, record.id));

    // Revoke existing sessions for security
    await db.delete(authSession).where(eq(authSession.userId, record.userId));

    return NextResponse.json({
      success: true,
      message: "Password updated. You can now sign in with your new password.",
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Could not reset password", message },
      { status: 500 }
    );
  }
}
