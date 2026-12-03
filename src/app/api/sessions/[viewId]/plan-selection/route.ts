import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "../../../../../db";
import { bomSession, planSelection } from "../../../../../db/schema";
import { planSelectionSchema } from "../../../../../lib/validation";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ viewId: string }> }
) {
  try {
    const { viewId } = await params;
    const body = await req.json();
    const parsed = planSelectionSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid plan selection payload", details: parsed.error.issues },
        { status: 400 }
      );
    }

    const session = await db.query.bomSession.findFirst({
      where: eq(bomSession.publicToken, viewId),
    });

    if (!session) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    const [inserted] = await db
      .insert(planSelection)
      .values({
        sessionId: session.id,
        planType: parsed.data.planType,
      })
      .returning();

    return NextResponse.json(
      { success: true, selectionId: inserted.id, planType: inserted.planType },
      { status: 201 }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Failed to record plan selection", message },
      { status: 500 }
    );
  }
}
