import { NextRequest, NextResponse } from "next/server";
import { desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { bomItem, bomSession } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";

export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser(req);
    if (!user) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    const sessions = await db
      .select()
      .from(bomSession)
      .where(eq(bomSession.userId, user.id))
      .orderBy(desc(bomSession.updatedAt));

    const sessionIds = sessions.map((s) => s.id);
    const items =
      sessionIds.length > 0
        ? await db
            .select({
              id: bomItem.id,
              sessionId: bomItem.sessionId,
              rawText: bomItem.rawText,
              qty: bomItem.qty,
              matchedVariantId: bomItem.matchedVariantId,
            })
            .from(bomItem)
            .where(inArray(bomItem.sessionId, sessionIds))
        : [];

    const seenDraftSignatures = new Set<string>();
    const bins = sessions
      .map((s) => {
        const sItems = items.filter((i) => i.sessionId === s.id);
        const matchedCount = sItems.filter((i) => Boolean(i.matchedVariantId)).length;
        const itemSignature = sItems
          .map((i) => `${i.matchedVariantId ?? i.rawText.trim().toLowerCase()}:${i.qty}`)
          .sort()
          .join("|");
        return {
          id: s.id,
          viewId: s.publicToken,
          title: s.title,
          mode: s.mode,
          status: s.status,
          isSaved: s.isSaved,
          budgetPaisa: s.budgetPaisa,
          maxStops: s.maxStops,
          itemCount: sItems.length,
          matchedCount,
          createdAt: s.createdAt,
          updatedAt: s.updatedAt,
          _sig: `${s.status}:${s.mode}:${s.title.trim().toLowerCase()}:${s.budgetPaisa ?? ""}:${itemSignature}`,
        };
      })
      .filter((bin) => {
        if (bin.itemCount === 0) return false;
        if (bin.status === "draft") {
          if (seenDraftSignatures.has(bin._sig)) return false;
          seenDraftSignatures.add(bin._sig);
        }
        return true;
      })
      .map(({ _sig: _, ...bin }) => bin);

    return NextResponse.json({ bins });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Failed to load saved bins", message },
      { status: 500 }
    );
  }
}
