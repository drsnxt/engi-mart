import { NextRequest, NextResponse } from "next/server";
import { db } from "../../../../db";
import { bomSession, bomItem, matchOverride, unmatchedQuery } from "../../../../db/schema";
import { updateSessionSchema } from "../../../../lib/validation";
import { verifyEditToken } from "../../../../lib/tokens";
import { getCurrentUser } from "../../../../lib/auth";
import { getFullCatalog, getSessionWithItemsAndPrices, matchCatalogVariant } from "../../../../db/queries";
import { eq } from "drizzle-orm";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ viewId: string }> }
) {
  try {
    const { viewId } = await params;
    const result = await getSessionWithItemsAndPrices(viewId);

    if (!result) {
      return NextResponse.json(
        { error: "Session not found" },
        { status: 404 }
      );
    }

    return NextResponse.json(result);
  } catch (err: any) {
    return NextResponse.json(
      { error: "Failed to retrieve session", message: err?.message },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ viewId: string }> }
) {
  try {
    const { viewId } = await params;
    const editToken = req.headers.get("x-edit-token");
    const currentUser = await getCurrentUser(req);

    if (!editToken && !currentUser) {
      return NextResponse.json(
        { error: "Unauthorized: Missing X-Edit-Token header or login session" },
        { status: 401 }
      );
    }

    const session = await db.query.bomSession.findFirst({
      where: eq(bomSession.publicToken, viewId),
      with: {
        items: true,
      },
    });

    if (!session) {
      return NextResponse.json(
        { error: "Session not found" },
        { status: 404 }
      );
    }

    const isTokenOwner = editToken ? verifyEditToken(editToken, session.editTokenHash) : false;
    const isAccountOwner = Boolean(currentUser && session.userId === currentUser.id);

    if (!isTokenOwner && !isAccountOwner) {
      return NextResponse.json(
        { error: "Forbidden: Invalid edit token or account mismatch" },
        { status: 403 }
      );
    }

    const body = await req.json();
    const parsed = updateSessionSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid update payload", details: parsed.error.issues },
        { status: 400 }
      );
    }

    const { title, budgetPaisa, maxStops, walkingTolerance, items } = parsed.data;

    // Update session table fields
    const sessionUpdates: Partial<typeof bomSession.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (title !== undefined) sessionUpdates.title = title;
    if (budgetPaisa !== undefined) sessionUpdates.budgetPaisa = budgetPaisa;
    if (maxStops !== undefined) sessionUpdates.maxStops = maxStops;
    if (walkingTolerance !== undefined) sessionUpdates.walkingTolerance = walkingTolerance;

    await db
      .update(bomSession)
      .set(sessionUpdates)
      .where(eq(bomSession.id, session.id));

    // Update items if provided
    if (items) {
      const existingById = new Map(session.items.map((it) => [it.id, it]));
      const catalog = await getFullCatalog();
      const overridesToInsert: Array<typeof matchOverride.$inferInsert> = [];
      const unmatchedToInsert: Array<typeof unmatchedQuery.$inferInsert> = [];

      const nextItems: Array<typeof bomItem.$inferInsert> = items.map((it, idx) => {
        const prev = it.id ? existingById.get(it.id) : undefined;

        // Explicit variant selection from disambiguation picker or manual override
        if (it.matchedVariantId !== undefined) {
          const confirmed = it.userConfirmed ?? Boolean(it.matchedVariantId);
          if (
            it.matchedVariantId &&
            confirmed &&
            prev?.matchedVariantId !== it.matchedVariantId
          ) {
            overridesToInsert.push({
              sessionId: session.id,
              rawText: it.rawText,
              fromVariantId: prev?.matchedVariantId ?? null,
              toVariantId: it.matchedVariantId,
            });
          }

          return {
            sessionId: session.id,
            rawText: it.rawText,
            qty: it.qty,
            matchedVariantId: it.matchedVariantId,
            matchConfidence: it.matchedVariantId ? "1.000" : null,
            matchMethod: it.matchedVariantId
              ? prev?.matchedVariantId === it.matchedVariantId
                ? prev.matchMethod
                : "manual"
              : null,
            userConfirmed: confirmed,
            note: it.note ?? null,
            sortOrder: idx,
          };
        }

        // Preserve existing match when rawText is unchanged
        if (prev && prev.rawText.trim() === it.rawText.trim()) {
          return {
            sessionId: session.id,
            rawText: it.rawText,
            qty: it.qty,
            matchedVariantId: prev.matchedVariantId,
            matchConfidence: prev.matchConfidence,
            matchMethod: prev.matchMethod,
            userConfirmed: Boolean(prev.userConfirmed),
            note: it.note !== undefined ? it.note : prev.note,
            sortOrder: idx,
          };
        }

        // Re-run catalog matching for newly added or edited rawText rows
        const match = matchCatalogVariant(it.rawText, catalog);
        if (!match.variantId && match.method !== "ambiguous") {
          unmatchedToInsert.push({
            query: it.rawText,
            source: session.mode,
            sessionId: session.id,
          });
        }

        return {
          sessionId: session.id,
          rawText: it.rawText,
          qty: it.qty,
          matchedVariantId: match.variantId,
          matchConfidence: match.confidence ? match.confidence.toString() : null,
          matchMethod: match.method,
          userConfirmed: false,
          note: it.note ?? match.reason ?? null,
          sortOrder: idx,
        };
      });

      await db.delete(bomItem).where(eq(bomItem.sessionId, session.id));

      if (nextItems.length > 0) {
        await db.insert(bomItem).values(nextItems);
      }
      if (overridesToInsert.length > 0) {
        await db.insert(matchOverride).values(overridesToInsert).catch(() => {});
      }
      if (unmatchedToInsert.length > 0) {
        await db.insert(unmatchedQuery).values(unmatchedToInsert).catch(() => {});
      }
    }

    const updatedItems = await db.query.bomItem.findMany({
      where: eq(bomItem.sessionId, session.id),
      orderBy: (items, { asc }) => [asc(items.sortOrder)],
    });

    return NextResponse.json({
      success: true,
      viewId,
      session: {
        title: sessionUpdates.title ?? session.title,
        budgetPaisa: sessionUpdates.budgetPaisa !== undefined ? sessionUpdates.budgetPaisa : session.budgetPaisa,
        maxStops: sessionUpdates.maxStops ?? session.maxStops,
        walkingTolerance: sessionUpdates.walkingTolerance ?? session.walkingTolerance,
      },
      items: updatedItems,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: "Failed to update session", message: err?.message },
      { status: 500 }
    );
  }
}
