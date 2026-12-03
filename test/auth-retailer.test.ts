import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "../src/db";
import { appUser, componentFamily, componentVariant, shop } from "../src/db/schema";
import { SESSION_COOKIE_NAME } from "../src/lib/auth";
import { POST as registerPost } from "../src/app/api/auth/register/route";
import { POST as loginPost } from "../src/app/api/auth/login/route";
import { POST as logoutPost } from "../src/app/api/auth/logout/route";
import { GET as meGet } from "../src/app/api/auth/me/route";
import { POST as forgotPost } from "../src/app/api/auth/forgot-password/route";
import { POST as resetPost } from "../src/app/api/auth/reset-password/route";
import { POST as sessionsPost } from "../src/app/api/sessions/route";
import { PATCH as sessionsPatch } from "../src/app/api/sessions/[viewId]/route";
import { GET as binsGet } from "../src/app/api/bins/route";
import { POST as addBinItemPost } from "../src/app/api/bins/add-item/route";
import { POST as claimBinPost } from "../src/app/api/bins/claim/route";
import { PATCH as binPatch, DELETE as binDelete } from "../src/app/api/bins/[viewId]/route";
import { GET as retailerShopGet, POST as retailerShopPost, PATCH as retailerShopPatch } from "../src/app/api/retailer/shop/route";
import { POST as retailerListingPost } from "../src/app/api/retailer/listings/route";
import { POST as retailerVariantPost } from "../src/app/api/retailer/variants/route";
import { GET as catalogGet } from "../src/app/api/catalog/route";
import { GET as storesGet } from "../src/app/api/stores/route";

function extractCookie(res: Response): string {
  const raw = res.headers.get("set-cookie") ?? "";
  const match = raw.match(new RegExp(`${SESSION_COOKIE_NAME}=([^;]+)`));
  return match ? match[1] : "";
}

function withCookie(
  url: string,
  cookie: string,
  init?: { method?: string; body?: string; headers?: HeadersInit }
): NextRequest {
  const headers = new Headers(init?.headers);
  if (cookie) {
    headers.set("cookie", `${SESSION_COOKIE_NAME}=${cookie}`);
  }
  return new NextRequest(url, { ...init, headers });
}

describe("Phase 5-7: Auth, Saved Bins, Retailer Portal, Catalog & Stores", () => {
  it("supports full student auth lifecycle, password reset, and saved BOM bin ownership", async () => {
    const email = `student_${Date.now()}@rvce.edu.in`;
    const password = "password123";
    const newPassword = "newpassword456";

    try {
      // 1. Register student
      const regRes = await registerPost(
        new NextRequest("http://localhost:3000/api/auth/register", {
          method: "POST",
          body: JSON.stringify({ name: "Asha Student", email, password, role: "student" }),
        })
      );
      expect(regRes.status).toBe(201);
      let cookie = extractCookie(regRes);
      expect(cookie.length).toBeGreaterThan(10);

      // 2. Duplicate registration returns 409
      const dupRes = await registerPost(
        new NextRequest("http://localhost:3000/api/auth/register", {
          method: "POST",
          body: JSON.stringify({ name: "Asha", email, password }),
        })
      );
      expect(dupRes.status).toBe(409);

      // 3. Verify /api/auth/me
      const meRes = await meGet(withCookie("http://localhost:3000/api/auth/me", cookie));
      const meData = await meRes.json();
      expect(meData.user.email).toBe(email);
      expect(meData.user.role).toBe("student");

      // 4. Logout & invalid login
      await logoutPost(withCookie("http://localhost:3000/api/auth/logout", cookie, { method: "POST" }));
      const badLogin = await loginPost(
        new NextRequest("http://localhost:3000/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ email, password: "wrong" }),
        })
      );
      expect(badLogin.status).toBe(401);

      // 5. Forgot password -> Reset password -> Login with new password
      const forgotRes = await forgotPost(
        new NextRequest("http://localhost:3000/api/auth/forgot-password", {
          method: "POST",
          body: JSON.stringify({ email }),
        })
      );
      expect(forgotRes.status).toBe(200);
      const forgotData = await forgotRes.json();
      expect(forgotData.devResetUrl).toBeTruthy();
      const resetToken = new URL(forgotData.devResetUrl).searchParams.get("token")!;

      const resetRes = await resetPost(
        new NextRequest("http://localhost:3000/api/auth/reset-password", {
          method: "POST",
          body: JSON.stringify({ token: resetToken, newPassword }),
        })
      );
      expect(resetRes.status).toBe(200);

      const loginRes = await loginPost(
        new NextRequest("http://localhost:3000/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ email, password: newPassword }),
        })
      );
      expect(loginRes.status).toBe(200);
      cookie = extractCookie(loginRes);

      // 6. Guest creates a BOM -> Student claims it -> Edits via account session without X-Edit-Token
      const guestSessionRes = await sessionsPost(
        new NextRequest("http://localhost:3000/api/sessions", {
          method: "POST",
          body: JSON.stringify({
            mode: "bom",
            title: "Guest Plant Build",
            rawText: "1x ESP32 DevKit",
          }),
        })
      );
      const guestSession = await guestSessionRes.json();

      const claimRes = await claimBinPost(
        withCookie("http://localhost:3000/api/bins/claim", cookie, {
          method: "POST",
          body: JSON.stringify({
            viewId: guestSession.viewId,
            editToken: guestSession.editToken,
            status: "shopping",
          }),
        })
      );
      expect(claimRes.status).toBe(200);

      // Edit session using auth cookie (no X-Edit-Token needed for claimed owner)
      const ownerPatch = await sessionsPatch(
        withCookie(`http://localhost:3000/api/sessions/${guestSession.viewId}`, cookie, {
          method: "PATCH",
          body: JSON.stringify({ title: "Asha Plant Build" }),
        }),
        { params: Promise.resolve({ viewId: guestSession.viewId }) }
      );
      expect(ownerPatch.status).toBe(200);

      const binsRes = await binsGet(withCookie("http://localhost:3000/api/bins", cookie));
      const binsData = await binsRes.json();
      expect(binsData.bins.some((b: { viewId: string }) => b.viewId === guestSession.viewId)).toBe(
        true
      );

      const statusPatch = await binPatch(
        withCookie(`http://localhost:3000/api/bins/${guestSession.viewId}`, cookie, {
          method: "PATCH",
          body: JSON.stringify({ status: "bought" }),
        }),
        { params: Promise.resolve({ viewId: guestSession.viewId }) }
      );
      expect(statusPatch.status).toBe(200);

      const delRes = await binDelete(
        withCookie(`http://localhost:3000/api/bins/${guestSession.viewId}`, cookie, {
          method: "DELETE",
        }),
        { params: Promise.resolve({ viewId: guestSession.viewId }) }
      );
      expect(delRes.status).toBe(200);

      // 7. /api/bins/add-item creates a new bin and increments quantity on repeat add
      const catRes = await catalogGet(
        new NextRequest("http://localhost:3000/api/catalog?q=esp32")
      );
      const catData = await catRes.json();
      const firstVariantId = catData.items[0].id as string;

      const addNewRes = await addBinItemPost(
        withCookie("http://localhost:3000/api/bins/add-item", cookie, {
          method: "POST",
          body: JSON.stringify({ variantId: firstVariantId, qty: 1 }),
        })
      );
      expect(addNewRes.status).toBe(201);
      const addNewData = await addNewRes.json();
      expect(addNewData.createdNewBin).toBe(true);

      const addIncRes = await addBinItemPost(
        withCookie("http://localhost:3000/api/bins/add-item", cookie, {
          method: "POST",
          body: JSON.stringify({
            viewId: addNewData.viewId,
            variantId: firstVariantId,
            qty: 2,
          }),
        })
      );
      expect(addIncRes.status).toBe(200);
      const addIncData = await addIncRes.json();
      expect(addIncData.createdNewBin).toBe(false);

      await binDelete(
        withCookie(`http://localhost:3000/api/bins/${addNewData.viewId}`, cookie, {
          method: "DELETE",
        }),
        { params: Promise.resolve({ viewId: addNewData.viewId }) }
      );

      // 8. Repeat identical signed-in session creation reuses existing draft instead of duplicating in /api/bins
      const dupPayload = {
        mode: "bom",
        title: "Repeat Plant BOM",
        rawText: "1x ESP32-WROOM-32 (30-pin)\n2x 220 Ohm Resistor",
      };
      const firstSubmit = await sessionsPost(
        withCookie("http://localhost:3000/api/sessions", cookie, {
          method: "POST",
          body: JSON.stringify(dupPayload),
        })
      );
      expect(firstSubmit.status).toBe(201);
      const firstData = await firstSubmit.json();

      const secondSubmit = await sessionsPost(
        withCookie("http://localhost:3000/api/sessions", cookie, {
          method: "POST",
          body: JSON.stringify(dupPayload),
        })
      );
      expect(secondSubmit.status).toBe(201);
      const secondData = await secondSubmit.json();
      expect(secondData.viewId).toBe(firstData.viewId);
      expect(secondData.reused).toBe(true);

      const dedupBinsRes = await binsGet(withCookie("http://localhost:3000/api/bins", cookie));
      const dedupBinsData = await dedupBinsRes.json();
      const matchingRepeatBins = dedupBinsData.bins.filter(
        (b: { title: string }) => b.title === "Repeat Plant BOM"
      );
      expect(matchingRepeatBins.length).toBe(1);

      await binDelete(
        withCookie(`http://localhost:3000/api/bins/${firstData.viewId}`, cookie, {
          method: "DELETE",
        }),
        { params: Promise.resolve({ viewId: firstData.viewId }) }
      );
    } finally {
      await db.delete(appUser).where(eq(appUser.email, email));
    }
  });

  it("supports retailer onboarding, inventory updates, new variant creation, catalog & stores APIs", async () => {
    const email = `retailer_${Date.now()}@sproad.in`;
    let createdShopId: string | null = null;
    let createdVariantId: string | null = null;
    let createdFamilyId: string | null = null;

    try {
      const regRes = await registerPost(
        new NextRequest("http://localhost:3000/api/auth/register", {
          method: "POST",
          body: JSON.stringify({
            name: "Ramesh Store",
            email,
            password: "retailerpass123",
            role: "retailer",
          }),
        })
      );
      expect(regRes.status).toBe(201);
      const cookie = extractCookie(regRes);

      // Register a new SP Road store
      const createShopRes = await retailerShopPost(
        withCookie("http://localhost:3000/api/retailer/shop", cookie, {
          method: "POST",
          body: JSON.stringify({
            name: `SP Test Electronics ${Date.now()}`,
            building: "Silver Tool Complex",
            floor: "Ground floor",
            stallNo: "#99",
            phone: "+91 98000 00001",
            lat: 12.9635,
            lng: 77.5815,
            categoryFocus: ["sensors", "esp32"],
          }),
        })
      );
      expect(createShopRes.status).toBe(201);
      const shopData = await createShopRes.json();
      createdShopId = shopData.shop.id;
      expect(shopData.shop.stallNo).toBe("#99");

      // Update store coordinates
      const patchShopRes = await retailerShopPatch(
        withCookie("http://localhost:3000/api/retailer/shop", cookie, {
          method: "PATCH",
          body: JSON.stringify({ stallNo: "#99A" }),
        })
      );
      expect(patchShopRes.status).toBe(200);

      // Pick an existing variant from /api/catalog and list it at the store
      const catRes = await catalogGet(
        new NextRequest("http://localhost:3000/api/catalog?q=esp32")
      );
      expect(catRes.status).toBe(200);
      const catData = await catRes.json();
      expect(catData.count).toBeGreaterThan(0);
      const espVariantId = catData.items[0].id as string;

      const listRes = await retailerListingPost(
        withCookie("http://localhost:3000/api/retailer/listings", cookie, {
          method: "POST",
          body: JSON.stringify({
            variantId: espVariantId,
            priceRupees: 235,
            stockStatus: "in_stock",
            quantity: 12,
          }),
        })
      );
      expect(listRes.status).toBe(200);
      const listData = await listRes.json();
      expect(listData.listing.pricePaisa).toBe(23500);
      expect(listData.listing.source).toBe("shop_portal");

      // Add a brand new variant via retailer portal
      const newVarRes = await retailerVariantPost(
        withCookie("http://localhost:3000/api/retailer/variants", cookie, {
          method: "POST",
          body: JSON.stringify({
            newFamilyName: `Test LoRa Family ${Date.now()}`,
            category: "microcontroller",
            displayName: "SX1278 LoRa Transceiver 433MHz",
            package: "module",
            packSize: 1,
            unitLabel: "piece",
            priceRupees: 310,
            stockStatus: "in_stock",
          }),
        })
      );
      expect(newVarRes.status).toBe(201);
      const newVarData = await newVarRes.json();
      createdVariantId = newVarData.variant.id;
      createdFamilyId = newVarData.variant.familyId;

      // Verify /api/stores exposes lat/lng and listing counts
      const storesRes = await storesGet();
      expect(storesRes.status).toBe(200);
      const storesData = await storesRes.json();
      expect(storesData.count).toBeGreaterThanOrEqual(10);
      const foundStore = storesData.stores.find((s: { id: string }) => s.id === createdShopId);
      expect(foundStore).toBeDefined();
      expect(foundStore.lat).toBeCloseTo(12.9635, 3);

      // Verify /api/retailer/shop GET includes both listings
      const getPortalRes = await retailerShopGet(
        withCookie("http://localhost:3000/api/retailer/shop", cookie)
      );
      const portalData = await getPortalRes.json();
      expect(portalData.inventory).toHaveLength(2);
    } finally {
      if (createdVariantId) {
        await db.delete(componentVariant).where(eq(componentVariant.id, createdVariantId));
      }
      if (createdFamilyId) {
        await db.delete(componentFamily).where(eq(componentFamily.id, createdFamilyId));
      }
      if (createdShopId) {
        await db.delete(shop).where(eq(shop.id, createdShopId));
      }
      await db.delete(appUser).where(eq(appUser.email, email));
    }
  });
});
