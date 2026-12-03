import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { bomSession } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { updateBinSchema } from "@/lib/validation";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ viewId: string }> }
) {
  try {
    const user = await getCurrentUser(req);
    if (!user) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    const { viewId } = await params;
    const body = await req.json();
    const parsed = updateBinSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid bin update payload", details: parsed.error.issues },
        { status: 400 }
      );
    }

    const session = await db.query.bomSession.findFirst({
      where: eq(bomSession.publicToken, viewId),
    });

    if (!session) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }
    if (session.userId !== user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const updates: Partial<typeof bomSession.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (parsed.data.title !== undefined) updates.title = parsed.data.title;
    if (parsed.data.status !== undefined) updates.status = parsed.data.status;
    if (parsed.data.isSaved !== undefined) updates.isSaved = parsed.data.isSaved;

    const [updated] = await db
      .update(bomSession)
      .set(updates)
      .where(eq(bomSession.id, session.id))
      .returning({
        viewId: bomSession.publicToken,
        title: bomSession.title,
        status: bomSession.status,
        isSaved: bomSession.isSaved,
        updatedAt: bomSession.updatedAt,
      });

    return NextResponse.json({ success: true, bin: updated });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Failed to update bin", message },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ viewId: string }> }
) {
  try {
    const user = await getCurrentUser(req);
    if (!user) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    const { viewId } = await params;
    const session = await db.query.bomSession.findFirst({
      where: eq(bomSession.publicToken, viewId),
    });

    if (!session) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }
    if (session.userId !== user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await db.delete(bomSession).where(eq(bomSession.id, session.id));
    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Failed to delete bin", message },
      { status: 500 }
    );
  }
}
