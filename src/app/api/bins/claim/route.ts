import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { bomSession } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { verifyEditToken } from "@/lib/tokens";
import { claimBinSchema } from "@/lib/validation";

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser(req);
    if (!user) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    const body = await req.json();
    const parsed = claimBinSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid claim payload", details: parsed.error.issues },
        { status: 400 }
      );
    }

    const { viewId, status } = parsed.data;
    const token = parsed.data.editToken ?? req.headers.get("x-edit-token") ?? "";

    const session = await db.query.bomSession.findFirst({
      where: eq(bomSession.publicToken, viewId),
    });

    if (!session) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    const alreadyOwner = session.userId === user.id;
    const validEditToken = token ? verifyEditToken(token, session.editTokenHash) : false;

    if (!alreadyOwner && !validEditToken) {
      return NextResponse.json(
        { error: "Forbidden: valid edit token required to claim this bin" },
        { status: 403 }
      );
    }

    const [updated] = await db
      .update(bomSession)
      .set({
        userId: user.id,
        isSaved: true,
        ...(status ? { status } : {}),
        updatedAt: new Date(),
      })
      .where(eq(bomSession.id, session.id))
      .returning({
        viewId: bomSession.publicToken,
        title: bomSession.title,
        status: bomSession.status,
        isSaved: bomSession.isSaved,
        userId: bomSession.userId,
      });

    return NextResponse.json({ success: true, bin: updated });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Failed to claim bin", message },
      { status: 500 }
    );
  }
}
