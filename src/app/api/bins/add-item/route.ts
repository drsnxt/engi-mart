import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { bomItem, bomSession, componentVariant } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { generateEditToken, generateViewId, hashEditToken } from "@/lib/tokens";
import { addBinItemSchema } from "@/lib/validation";
import { verifyEditToken } from "@/lib/tokens";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = addBinItemSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid add-to-bin payload", details: parsed.error.issues },
        { status: 400 }
      );
    }

    const { viewId, title, variantId, qty } = parsed.data;
    const currentUser = await getCurrentUser(req);
    const editTokenHeader = req.headers.get("x-edit-token");

    const variant = await db.query.componentVariant.findFirst({
      where: eq(componentVariant.id, variantId),
    });
    if (!variant) {
      return NextResponse.json({ error: "Component variant not found" }, { status: 404 });
    }

    // If viewId is supplied, append/increment on that bin when authorized
    if (viewId) {
      const session = await db.query.bomSession.findFirst({
        where: eq(bomSession.publicToken, viewId),
        with: { items: true },
      });
      if (!session) {
        return NextResponse.json({ error: "Bin not found" }, { status: 404 });
      }
      const isAccountOwner = Boolean(currentUser && session.userId === currentUser.id);
      const isTokenOwner = editTokenHeader
        ? verifyEditToken(editTokenHeader, session.editTokenHash)
        : false;
      if (!isAccountOwner && !isTokenOwner) {
        return NextResponse.json(
          { error: "Forbidden: cannot modify this bin" },
          { status: 403 }
        );
      }

      const existingItem = session.items.find((it) => it.matchedVariantId === variant.id);
      if (existingItem) {
        await db
          .update(bomItem)
          .set({ qty: existingItem.qty + qty })
          .where(eq(bomItem.id, existingItem.id));
      } else {
        await db.insert(bomItem).values({
          sessionId: session.id,
          rawText: `${qty}x ${variant.displayName}`,
          qty,
          matchedVariantId: variant.id,
          matchConfidence: "1.000",
          matchMethod: "manual",
          userConfirmed: true,
          sortOrder: session.items.length,
        });
      }

      await db
        .update(bomSession)
        .set({ updatedAt: new Date() })
        .where(eq(bomSession.id, session.id));

      return NextResponse.json({
        success: true,
        viewId: session.publicToken,
        createdNewBin: false,
      });
    }

    // Otherwise create a fresh bin containing this item
    const newViewId = generateViewId();
    const newEditToken = generateEditToken();
    const [createdSession] = await db
      .insert(bomSession)
      .values({
        publicToken: newViewId,
        editTokenHash: hashEditToken(newEditToken),
        userId: currentUser?.id ?? null,
        isSaved: Boolean(currentUser),
        title: title || "Catalog Parts BOM",
        mode: "bom",
      })
      .returning();

    await db.insert(bomItem).values({
      sessionId: createdSession.id,
      rawText: `${qty}x ${variant.displayName}`,
      qty,
      matchedVariantId: variant.id,
      matchConfidence: "1.000",
      matchMethod: "manual",
      userConfirmed: true,
      sortOrder: 0,
    });

    return NextResponse.json(
      {
        success: true,
        viewId: newViewId,
        editToken: newEditToken,
        title: createdSession.title,
        createdNewBin: true,
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Failed to add item to bin", message },
      { status: 500 }
    );
  }
}
