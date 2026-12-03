import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "../../../../../db";
import { bomSession, substitutionOverride } from "../../../../../db/schema";
import { substitutionOverrideSchema } from "../../../../../lib/validation";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ viewId: string }> }
) {
  try {
    const { viewId } = await params;
    const body = await req.json();
    const parsed = substitutionOverrideSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid substitution override payload", details: parsed.error.issues },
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
      .insert(substitutionOverride)
      .values({
        sessionId: session.id,
        recommendedVariantId: parsed.data.recommendedVariantId,
        chosenVariantId: parsed.data.chosenVariantId,
        reason: parsed.data.reason ?? null,
      })
      .returning();

    return NextResponse.json(
      { success: true, overrideId: inserted.id },
      { status: 201 }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Failed to record substitution override", message },
      { status: 500 }
    );
  }
}
