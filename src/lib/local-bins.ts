"use client";

export type LocalSessionEntry = {
  viewId: string;
  editToken: string;
};

const EDIT_KEY_PREFIX = "engi-mart:edit:";

/**
 * Lists valid local BOM session edit tokens stored in this browser's localStorage.
 * Never returns placeholder/demo IDs.
 */
export function listLocalEditEntries(): LocalSessionEntry[] {
  if (typeof window === "undefined") return [];
  const entries: LocalSessionEntry[] = [];
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (!key || !key.startsWith(EDIT_KEY_PREFIX)) continue;
      const viewId = key.slice(EDIT_KEY_PREFIX.length).trim();
      if (!viewId || viewId === "b_demo" || viewId === "demo") continue;
      const editToken = window.localStorage.getItem(key)?.trim() ?? "";
      if (editToken) {
        entries.push({ viewId, editToken });
      }
    }
  } catch {
    // Storage access can be blocked in restricted contexts.
  }
  return entries;
}

/**
 * Silently claims any unclaimed local BOM sessions into the currently signed-in account.
 * Removes stale 403/404 local tokens so future visits stay fast and clean.
 */
export async function claimLocalSessionsSilently(
  alreadyOwnedViewIds: Set<string>
): Promise<number> {
  const pending = listLocalEditEntries().filter(
    (entry) => !alreadyOwnedViewIds.has(entry.viewId)
  );
  if (pending.length === 0) return 0;

  let claimedCount = 0;
  await Promise.all(
    pending.slice(0, 12).map(async (entry) => {
      try {
        const res = await fetch("/api/bins/claim", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            viewId: entry.viewId,
            editToken: entry.editToken,
            status: "draft",
          }),
        });
        if (res.ok) {
          claimedCount += 1;
        } else if (res.status === 403 || res.status === 404) {
          try {
            window.localStorage.removeItem(`${EDIT_KEY_PREFIX}${entry.viewId}`);
          } catch {
            // ignore storage errors
          }
        }
      } catch {
        // Ignore transient network errors during background sync.
      }
    })
  );

  return claimedCount;
}
