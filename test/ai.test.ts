import { describe, it, expect } from "vitest";
import {
  MockAiProvider,
  VertexGeminiAiProvider,
  cleanupBomWithFallback,
  parseIdeaWithFallback,
  parseVertexBomResponse,
  parseVertexDisambiguationResponse,
  shouldRunAiBomCleanup,
  type VertexGenerateClient,
} from "../src/lib/ai";

describe("AI Provider (Phase 4 fixture tests)", () => {
  it("validates structured Vertex BOM JSON fixture with Zod", async () => {
    const fixtureJson = JSON.stringify({
      items: [
        {
          rawText: "ESP32 DevKit (30-pin)",
          qty: 1,
          role: "Controller",
          candidateSlug: "esp32-wroom-32-30pin",
        },
        {
          rawText: "DHT22 Temperature & Humidity Sensor",
          qty: 1,
          role: "Climate sensing",
          candidateSlug: "sensor-dht22-am2302",
          optional: false,
        },
      ],
    });

    const parsed = parseVertexBomResponse(fixtureJson);
    expect(parsed).toHaveLength(2);
    expect(parsed[0].candidateSlug).toBe("esp32-wroom-32-30pin");

    const capturedSystems: string[] = [];
    const capturedContentsList: string[] = [];
    const fakeClient: VertexGenerateClient = {
      models: {
        async generateContent(params) {
          capturedSystems.push(String(params.config?.systemInstruction ?? ""));
          capturedContentsList.push(params.contents);
          return {
            text: fixtureJson,
            usageMetadata: {
              promptTokenCount: 2500,
              cachedContentTokenCount: 2000,
              thoughtsTokenCount: 120,
              candidatesTokenCount: 380,
              totalTokenCount: 3000,
            },
          };
        },
      },
    };

    const provider = new VertexGeminiAiProvider({ client: fakeClient, model: "gemini-3.5-flash-lite" });
    const withMeta = await parseIdeaWithFallback(
      "Greenhouse monitor",
      [
        {
          slug: "sensor-dht22-am2302",
          name: "DHT22 Sensor",
          category: "sensor",
          packSize: 1,
          unitLabel: "piece",
          inStockShopCount: 0,
        },
        {
          slug: "esp32-wroom-32-30pin",
          name: "ESP32 DevKit",
          category: "microcontroller",
          packSize: 1,
          unitLabel: "piece",
          inStockShopCount: 4,
        },
      ],
      provider,
      { targetBoard: "ESP32 DevKit", budgetRupees: 1500 }
    );
    const items = withMeta.items;
    expect(items).toHaveLength(2);
    expect(items[1].rawText).toContain("DHT22");
    expect(withMeta.usage).toEqual({
      inputTokens: 2500,
      cachedTokens: 2000,
      cacheHitPercent: 80,
      reasoningTokens: 120,
      outputTokens: 380,
      totalTokens: 3000,
    });

    // Second request with flipped catalog input order and changed stock counts must emit a byte-identical systemInstruction for cache hits
    await provider.parseIdeaToBom(
      "Plant watering node",
      [
        {
          slug: "esp32-wroom-32-30pin",
          name: "ESP32 DevKit",
          category: "microcontroller",
          packSize: 1,
          unitLabel: "piece",
          inStockShopCount: 1,
        },
        {
          slug: "sensor-dht22-am2302",
          name: "DHT22 Sensor",
          category: "sensor",
          packSize: 1,
          unitLabel: "piece",
          inStockShopCount: 3,
        },
      ],
      { budgetRupees: 900 }
    );

    expect(capturedSystems[0]).toBe(capturedSystems[1]);
    expect(capturedSystems[0]).toContain("NEVER include non-electronic mechanical fabrication");
    expect(capturedContentsList[0]).toContain("Preferred target board: ESP32 DevKit");
    expect(capturedContentsList[0]).toContain("Target budget: ₹1500");
    expect(capturedContentsList[0]).toContain("out-of-stock slugs (sensor-dht22-am2302)");
    expect(capturedContentsList[1]).not.toContain("out-of-stock slugs");
  });

  it("rejects ungrounded candidate IDs during disambiguation", () => {
    const validIds = new Set(["var-30pin", "var-38pin"]);
    const validResp = parseVertexDisambiguationResponse(
      JSON.stringify({ matchedId: "var-30pin" }),
      validIds
    );
    expect(validResp.matchedId).toBe("var-30pin");

    const hallucinatedResp = parseVertexDisambiguationResponse(
      JSON.stringify({
        matchedId: "hallucinated-id-999",
        clarificationQuestion: "Which pinout?",
      }),
      validIds
    );
    expect(hallucinatedResp.matchedId).toBeNull();
    expect(hallucinatedResp.clarificationQuestion).toBe("Which pinout?");
  });

  it("falls back to MockAiProvider when Vertex client fails or times out", async () => {
    const failingClient: VertexGenerateClient = {
      models: {
        async generateContent() {
          throw new Error("Simulated Vertex network outage");
        },
      },
    };

    const provider = new VertexGeminiAiProvider({ client: failingClient, timeoutMs: 500 });
    const result = await parseIdeaWithFallback("Automated plant watering on ESP32", [], provider);

    expect(result.provider).toBe("mock");
    expect(result.fallbackReason).toContain("Simulated Vertex network outage");
    expect(result.items.length).toBeGreaterThan(0);
    expect(result.items[0].candidateSlug).toBe("esp32-wroom-32-30pin");
  });

  it("MockAiProvider stays deterministic with no network or credentials", async () => {
    const mock = new MockAiProvider();
    const items = await mock.parseIdeaToBom("Line follower robot");
    expect(items.some((i) => i.candidateSlug === "l298n-motor-driver")).toBe(true);
  });

  it("triggers AI BOM cleanup only when messy prose/unparseable text yields zero clean matches", async () => {
    expect(
      shouldRunAiBomCleanup("1x esp32\n1x SX1278 LoRa Radio", [
        { rawText: "1x esp32", matchedVariantId: null, matchMethod: "ambiguous" },
        { rawText: "1x SX1278 LoRa Radio", matchedVariantId: null, matchMethod: null },
      ])
    ).toBe(false);

    expect(
      shouldRunAiBomCleanup("hey pls get me two esp32 30-pin and capacitive soil sensor", [
        {
          rawText: "hey pls get me two esp32 30-pin and capacitive soil sensor",
          matchedVariantId: "var-partial",
          matchMethod: "alias",
        },
      ])
    ).toBe(true);

    expect(
      shouldRunAiBomCleanup("1x Male to Female Jumper Wires 20cm (pack of 40)", [
        {
          rawText: "1x Male to Female Jumper Wires 20cm (pack of 40)",
          matchedVariantId: "var-mf",
          matchMethod: "alias",
        },
      ])
    ).toBe(false);

    const cleanupJson = JSON.stringify({
      items: [
        { rawText: "ESP32 DevKit (WROOM-32 30-pin)", qty: 2, candidateSlug: "esp32-wroom-32-30pin" },
        { rawText: "Capacitive Soil Moisture Sensor v1.2", qty: 1, candidateSlug: "soil-sensor-capacitive-v12" },
      ],
    });
    const fakeClient: VertexGenerateClient = {
      models: {
        async generateContent() {
          return {
            text: cleanupJson,
            usageMetadata: {
              promptTokenCount: 2200,
              cachedContentTokenCount: 1100,
              candidatesTokenCount: 140,
              totalTokenCount: 2340,
            },
          };
        },
      },
    };
    const provider = new VertexGeminiAiProvider({ client: fakeClient });
    const cleaned = await cleanupBomWithFallback(
      "bro pls get two esp32 30-pin and capacitive soil sensor",
      [],
      provider
    );
    expect(cleaned.provider).toBe("vertex");
    expect(cleaned.items).toHaveLength(2);
    expect(cleaned.items[0].qty).toBe(2);
    expect(cleaned.usage?.cacheHitPercent).toBe(50);
  });
});
