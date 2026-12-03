import { chromium } from "playwright";

const BASE = process.env.QA_BASE_URL || "http://localhost:3000";
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const errors = [];
page.on("pageerror", (error) => errors.push(String(error)));
page.on("console", (message) => {
  if (message.type() === "error") errors.push(message.text());
});

const result = {};

// 1. Home -> Load starter template -> Paste BOM -> Workspace
await page.goto(BASE + "/", { waitUntil: "networkidle" });
await page.getByRole("button", { name: /Plant monitor/i }).click();
await page.getByRole("button", { name: "Build bench sheet" }).click();
await page.waitForURL(/\/b\/b_[A-Za-z0-9_-]+/, { timeout: 30000 });
await page.locator("table.bench-table tbody tr").first().waitFor({ timeout: 20000 });
const workspaceUrl = page.url();
const viewId = workspaceUrl.split("/b/")[1].split("/")[0];
result.workspaceUrl = workspaceUrl;
result.viewId = viewId;
result.workspaceTitle = await page.locator(".workspace-titlebar h1").innerText();
result.storedEditToken = await page.evaluate(
  (id) => Boolean(localStorage.getItem(`engi-mart:edit:${id}`)),
  viewId
);
result.workspaceRows = await page.locator("table.bench-table tbody tr").count();
result.workspaceMatched = await page.locator(".bench-mapped").innerText();
result.cheapestTotal = await page.locator(".summary-range").innerText();
result.compatibilityCount = await page.locator(".compat-item").count();
await page.screenshot({ path: "qa/screenshots/integration-workspace-desktop.png" });

// 2. Edit BOM + add part row
await page.getByRole("button", { name: /Edit BOM/i }).click();
await page.getByRole("button", { name: /Add part/i }).click();
const rowInputs = page.locator(".edit-rows-list .edit-row .edit-row-main input[type='text']");
await rowInputs.last().fill("1x esp32");
await page.getByRole("button", { name: /Save & re-solve/i }).click();
await page.locator("table.bench-table tbody tr").first().waitFor({ timeout: 20000 });
await page.waitForTimeout(400);
result.rowsAfterAdd = await page.locator("table.bench-table tbody tr").count();

// 3. Plans + Leaflet Map
await page.goto(`${BASE}/b/${viewId}/plans`, { waitUntil: "networkidle" });
result.planCards = await page.locator(".plan-card").count();
result.planNames = await page.locator(".plan-card .plan-name").allInnerTexts();
result.planMapRendered = (await page.locator(".sp-map-canvas").count()) > 0;
await page.screenshot({ path: "qa/screenshots/integration-plans-desktop.png" });

// 4. Run sheet (Fastest & Cheapest + localStorage persistence + Feedback)
await page.goto(`${BASE}/b/${viewId}/run?plan=fastest`, { waitUntil: "networkidle" });
result.fastestCoverage = await page.locator(".run-sub").innerText();
result.fastestStops = await page.locator(".run-stop").count();
await page.screenshot({ path: "qa/screenshots/integration-run-fastest-desktop.png" });

await page.goto(`${BASE}/b/${viewId}/run?plan=cheapest`, { waitUntil: "networkidle" });
result.runStops = await page.locator(".run-stop").count();
result.runChecks = await page.locator(".run-check").count();
await page.locator(".run-check").first().check();
await page.reload({ waitUntil: "networkidle" });
result.persistedFirstCheck = await page.locator(".run-check").first().isChecked();
await page.screenshot({ path: "qa/screenshots/integration-run-desktop.png" });

// 5. New routes: /catalog, /stores, /login, /register
await page.goto(`${BASE}/catalog`, { waitUntil: "networkidle" });
result.catalogCards = await page.locator(".catalog-card, article").count();
await page.goto(`${BASE}/stores`, { waitUntil: "networkidle" });
result.storesMapPresent = (await page.locator(".sp-map-canvas").count()) > 0;
await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
result.loginHeading = await page.locator("h1").innerText();
await page.goto(`${BASE}/register`, { waitUntil: "networkidle" });
result.registerHeading = await page.locator("h1").innerText();

// 6. Mobile overflow check (390px and 320px)
for (const width of [390, 320]) {
  await page.setViewportSize({ width, height: 844 });
  for (const [name, path] of [
    ["home", "/"],
    ["workspace", `/b/${viewId}`],
    ["plans", `/b/${viewId}/plans`],
    ["run", `/b/${viewId}/run?plan=cheapest`],
    ["catalog", "/catalog"],
    ["stores", "/stores"],
    ["bins", "/bins"],
    ["login", "/login"],
  ]) {
    await page.goto(BASE + path, { waitUntil: "networkidle" });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    result[`overflow_${width}_${name}`] = overflow;
  }
}

// 7. Idea mode (Vertex AI or fallback)
await page.setViewportSize({ width: 1440, height: 900 });
await page.goto(BASE + "/", { waitUntil: "networkidle" });
await page.getByRole("tab", { name: "Describe idea" }).click();
await page
  .locator("#panel-idea textarea")
  .fill("Balcony plant watering rig with ESP32 and soil sensor");
await page.getByRole("button", { name: "Draft BOM with AI" }).click();
await page.waitForURL(/\/b\/b_[A-Za-z0-9_-]+/, { timeout: 30000 });
await page.locator("table.bench-table tbody tr").first().waitFor({ timeout: 20000 });
result.ideaWorkspaceUrl = page.url();
result.ideaTitle = await page.locator(".workspace-titlebar h1").innerText();
result.ideaRows = await page.locator("table.bench-table tbody tr").count();

result.errors = errors;

console.log(JSON.stringify(result, null, 2));
await browser.close();
if (errors.length > 0) process.exit(1);
