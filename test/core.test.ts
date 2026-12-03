import { describe, it, expect } from "vitest";
import {
  calculateConfidence,
  parseBomLine,
  parseBomInput,
  calculatePackRounding,
  checkLogicLevelCompatibility,
  evaluateCompatibility,
  solveBasket,
  CatalogShop,
  ShopOffer,
  BomItemRequirement,
} from "../src/core";

describe("ENGI-MART Core Algorithms & Rules", () => {
  // Edge Case 1: Pack size rounding and normalization
  it("Edge Case 1: correctly normalizes BOM lines and applies pack size rounding", () => {
    const parsed = parseBomLine("4x 5mm Red LEDs (pack of 10)");
    expect(parsed.qty).toBe(4);
    expect(parsed.specHint).toBe("pack of 10");
    expect(parsed.cleanedText).toContain("5mm red leds");

    // Requested 4 LEDs, pack size 10 -> 1 billable pack, 10 pieces supplied
    const rounding = calculatePackRounding(4, 10);
    expect(rounding.billablePacks).toBe(1);
    expect(rounding.totalPiecesSupplied).toBe(10);

    // Requested 14 LEDs, pack size 10 -> 2 billable packs, 20 pieces supplied
    const rounding2 = calculatePackRounding(14, 10);
    expect(rounding2.billablePacks).toBe(2);
    expect(rounding2.totalPiecesSupplied).toBe(20);

    // Leading metre unit + en-dash normalization
    const tubing = parseBomLine("2m silicone tubing, 6mm ID");
    expect(tubing.qty).toBe(2);
    expect(tubing.specHint).toContain("length: 2m");
    const jumpers = parseBomLine("40x jumper wires, male–male");
    expect(jumpers.qty).toBe(40);
    expect(jumpers.cleanedText).toContain("male-male");

    // Bullets, checkboxes, missing qty, ohm shorthand, wire gauge & trailing lengths
    const messyList = parseBomInput([
      "- [ ] ESP32 DevKit (30-pin)",
      "2. 220R resistor",
      "• 22 AWG hookup wire, 3m",
      "1x 20cm jumper wires male-female",
    ].join("\n"));
    expect(messyList[0].qty).toBe(1);
    expect(messyList[0].cleanedText).toBe("esp32 devkit");
    expect(messyList[1].cleanedText).toBe("220 ohm resistor");
    expect(messyList[2].qty).toBe(3);
    expect(messyList[2].specHint).toContain("22 AWG");
    expect(messyList[2].specHint).toContain("length: 3m");
    expect(messyList[3].qty).toBe(1);

    // No-space qty, paren qty, hyphenated feature guard, word qty, Markdown tables, & comma-split lists
    const extendedMessy = parseBomInput([
      "2xESP32 DevKit",
      "Breadboard 830 Points (x2)",
      "2-pin JST connector",
      "two 16x2 LCD I2C",
      "| Component | Qty |",
      "| --- | --- |",
      "| HC-SR04 Ultrasonic | 3 |",
      "1x ESP32-WROOM-32, 1x DHT22, 2x 220R resistor",
    ].join("\n"));

    expect(extendedMessy.find((i) => i.cleanedText === "esp32 devkit")?.qty).toBe(2);
    expect(extendedMessy.find((i) => i.cleanedText === "breadboard 830 points")?.qty).toBe(2);
    expect(extendedMessy.find((i) => i.cleanedText.includes("2-pin jst"))?.qty).toBe(1);
    expect(extendedMessy.find((i) => i.cleanedText === "16x2 lcd i2c")?.qty).toBe(2);
    expect(extendedMessy.find((i) => i.cleanedText === "hc-sr04 ultrasonic")?.qty).toBe(3);
    expect(extendedMessy.find((i) => i.cleanedText === "dht22")?.qty).toBe(1);
    expect(extendedMessy.find((i) => i.cleanedText === "220 ohm resistor")?.qty).toBe(2);
  });

  // Edge Case 2: Price confidence formula and 45-day stale cap
  it("Edge Case 2: caps confidence <= 0.30 and flags stale when observation > 45 days", () => {
    const now = new Date();
    const staleDate = new Date(now.getTime() - 46 * 24 * 60 * 60 * 1000); // 46 days ago

    const staleResult = calculateConfidence(
      [
        {
          pricePaisa: 22000,
          stockStatus: "in_stock",
          source: "audit",
          observedAt: staleDate,
        },
      ],
      now
    );

    expect(staleResult.isStale).toBe(true);
    expect(staleResult.confidence).toBeLessThanOrEqual(0.3);
    expect(staleResult.priceBand.isLowConfidence).toBe(true);

    // Fresh audit (< 1 day) should have high confidence
    const freshDate = new Date(now.getTime() - 2 * 60 * 60 * 1000);
    const freshResult = calculateConfidence(
      [
        {
          pricePaisa: 22000,
          stockStatus: "in_stock",
          source: "audit",
          observedAt: freshDate,
        },
      ],
      now
    );

    expect(freshResult.isStale).toBe(false);
    expect(freshResult.confidence).toBeGreaterThan(0.7);
  });

  // Edge Case 3: 5V relay module paired with ESP32 triggers compatibility warning/error
  it("Edge Case 3: triggers compatibility warning for ESP32 (3.3V) with 5V Relay module", () => {
    const esp32 = {
      id: "esp32-var-1",
      name: "ESP32-WROOM-32 30-pin",
      specs: {
        logic_v: 3.3,
        supply_v: [3.0, 3.6] as [number, number],
        interfaces: ["I2C", "SPI", "UART", "GPIO"],
        regulator_max_ma: 500,
      },
    };

    const relay5v = {
      id: "relay-5v-1",
      name: "5V 1-Channel Relay Module",
      specs: {
        logic_v: 5.0,
        supply_v: [4.5, 5.5] as [number, number],
        peak_current_ma: 80,
      },
    };

    const violation = checkLogicLevelCompatibility(esp32, relay5v);
    expect(violation).not.toBeNull();
    expect(violation?.rule).toBe("LogicLevelRule");
    expect(violation?.severity).toBe("error");
    expect(violation?.message).toContain("Logic level mismatch");
    expect(violation?.remedy).toContain("level shifter");

    const fullEvaluation = evaluateCompatibility([esp32, relay5v]);
    expect(fullEvaluation.length).toBeGreaterThan(0);
    expect(fullEvaluation.some((v) => v.rule === "LogicLevelRule")).toBe(true);
  });

  it("Edge Case 3b: never flags peripheral-to-peripheral buses/power supplies and clears logic errors when level shifter is present", () => {
    const bom = [
      {
        id: "esp32-wroom-32-30pin",
        name: "ESP32 DevKit (WROOM-32 30-pin)",
        role: "mcu" as const,
        specs: {
          logic_v: 3.3,
          supply_v: [3.0, 5.5] as [number, number],
          peak_current_ma: 240,
          regulator_max_ma: 500,
          pins: 30,
          interfaces: ["I2C", "SPI", "UART", "GPIO", "ADC"],
        },
      },
      {
        id: "soil-sensor-capacitive-v20",
        name: "Capacitive Soil Moisture Sensor v2.0 (Waterproofed)",
        role: "peripheral" as const,
        specs: { logic_v: 3.3, supply_v: [3.3, 5.5] as [number, number], interfaces: ["ADC"] },
      },
      {
        id: "temp-dht22",
        name: "DHT22 / AM2302 High-Accuracy Sensor",
        role: "peripheral" as const,
        specs: { logic_v: 3.3, supply_v: [3.3, 6.0] as [number, number], peak_current_ma: 2, interfaces: ["GPIO"] },
      },
      {
        id: "relay-1ch-5v",
        name: "5V 1-Channel Relay Module (Optocoupler)",
        role: "peripheral" as const,
        specs: { logic_v: 5.0, supply_v: [4.5, 5.5] as [number, number], peak_current_ma: 80, interfaces: ["GPIO"] },
      },
      {
        id: "lcd-16x2-i2c",
        name: "16x2 Character LCD with I2C Backpack",
        role: "peripheral" as const,
        specs: { logic_v: 5.0, supply_v: [4.5, 5.5] as [number, number], interfaces: ["I2C"] },
      },
      {
        id: "buck-lm2596-dc-dc",
        name: "LM2596 Step-Down DC-DC Converter Module",
        role: "power" as const,
        specs: { output_v: 5.0, regulator_max_ma: 3000 },
      },
      {
        id: "power-adapter-5v2a-dc",
        name: "5V 2A DC Power Adapter (5.5/2.1mm)",
        role: "power" as const,
        specs: { output_v: 5.0, regulator_max_ma: 2000 },
      },
    ];

    const violations = evaluateCompatibility(bom);
    // Only the 2 real ESP32 <-> 5V logic mismatches remain; zero BusMatch/VoltageRange/PowerBudget false positives
    expect(violations.filter((v) => v.rule !== "LogicLevelRule")).toHaveLength(0);
    expect(violations.filter((v) => v.rule === "LogicLevelRule")).toHaveLength(2);

    // Adding a 4-Ch logic level shifter clears the LogicLevelRule errors
    const resolved = evaluateCompatibility([
      ...bom,
      {
        id: "level-shifter-4ch-bss138",
        name: "4-Channel Bidirectional Logic Level Shifter (3.3V–5V)",
        role: "peripheral" as const,
        specs: { interfaces: ["I2C", "GPIO"] },
      },
    ]);
    expect(resolved).toHaveLength(0);

    // Onboard MCU 3.3V LDO rail covers light 3.3V peripherals (like 3.3V relay) when MCU itself is validly powered
    const mcuRailClean = evaluateCompatibility([
      bom[0],
      {
        id: "relay-1ch-3v3",
        name: "3.3V 1-Channel Relay Module",
        role: "peripheral" as const,
        specs: { logic_v: 3.3, supply_v: [3.0, 3.6] as [number, number], peak_current_ma: 70, interfaces: ["GPIO"] },
      },
      bom[6],
    ]);
    expect(mcuRailClean).toHaveLength(0);
  });

  // Edge Case 4: Over-budget basket produces deterministic value cuts
  it("Edge Case 4: identifies over-budget condition and recommends value cuts", () => {
    const shops: CatalogShop[] = [
      { id: "shop-a", name: "Om Electronics", floor: "Ground floor" },
    ];

    const items: BomItemRequirement[] = [
      { id: "item-mcu", rawText: "ESP32 DevKit", qty: 1, variantId: "v-esp32" },
      {
        id: "item-oled",
        rawText: "0.96 OLED Display",
        qty: 1,
        variantId: "v-oled",
        optional: true,
      },
    ];

    const offers: ShopOffer[] = [
      {
        shopId: "shop-a",
        shopName: "Om Electronics",
        variantId: "v-esp32",
        variantSlug: "esp32-wroom-32",
        displayName: "ESP32-WROOM-32",
        isSubstitute: false,
        unitPricePaisa: 30000, // ₹300
        packSize: 1,
        packPricePaisa: 30000,
        stockStatus: "in_stock",
        confidence: 0.9,
        assumedStock: false,
      },
      {
        shopId: "shop-a",
        shopName: "Om Electronics",
        variantId: "v-oled",
        variantSlug: "oled-096-i2c",
        displayName: "0.96 inch I2C OLED",
        isSubstitute: false,
        unitPricePaisa: 25000, // ₹250
        packSize: 1,
        packPricePaisa: 25000,
        stockStatus: "in_stock",
        confidence: 0.9,
        assumedStock: false,
      },
    ];

    // Total cost = ₹550. Budget = ₹400
    const result = solveBasket(items, shops, offers, {
      budgetPaisa: 40000,
    });

    expect(result.fastest.estimatedTotalPaisa).toBe(55000);
    expect(result.fastest.warnings.some((w) => w.includes("exceeds budget"))).toBe(true);
    expect(result.fastest.valueCuts.length).toBe(1);
    expect(result.fastest.valueCuts[0].type).toBe("drop_optional");
    expect(result.fastest.valueCuts[0].savingsPaisa).toBe(25000);
  });

  // Edge Case 5: Coverage-first invariant and out-of-stock exclusion
  it("Edge Case 5: prioritizes maximum coverage over cost, and excludes out-of-stock offers", () => {
    const shops: CatalogShop[] = [
      { id: "shop-cheap", name: "Cheap Components", floor: "3rd floor" },
      { id: "shop-full", name: "Complete Electronics", floor: "Ground floor" },
    ];

    const items: BomItemRequirement[] = [
      { id: "item-1", rawText: "Arduino Uno", qty: 1, variantId: "v-uno" },
      { id: "item-2", rawText: "Jumper Wires", qty: 1, variantId: "v-jumpers" },
    ];

    const offers: ShopOffer[] = [
      // shop-cheap has Uno at low price (₹350), but Jumper Wires are OUT of stock
      {
        shopId: "shop-cheap",
        shopName: "Cheap Components",
        variantId: "v-uno",
        variantSlug: "arduino-uno-ch340",
        displayName: "Arduino Uno CH340",
        isSubstitute: false,
        unitPricePaisa: 35000,
        packSize: 1,
        packPricePaisa: 35000,
        stockStatus: "in_stock",
        confidence: 0.9,
        assumedStock: false,
      },
      {
        shopId: "shop-cheap",
        shopName: "Cheap Components",
        variantId: "v-jumpers",
        variantSlug: "jumper-wires-mm-40",
        displayName: "Jumper Wires 40pcs",
        isSubstitute: false,
        unitPricePaisa: 5000,
        packSize: 1,
        packPricePaisa: 5000,
        stockStatus: "out", // OUT OF STOCK
        confidence: 0.9,
        assumedStock: false,
      },
      // shop-full has both in stock, but Uno is ₹450 and Jumpers are ₹70
      {
        shopId: "shop-full",
        shopName: "Complete Electronics",
        variantId: "v-uno",
        variantSlug: "arduino-uno-ch340",
        displayName: "Arduino Uno CH340",
        isSubstitute: false,
        unitPricePaisa: 45000,
        packSize: 1,
        packPricePaisa: 45000,
        stockStatus: "in_stock",
        confidence: 0.9,
        assumedStock: false,
      },
      {
        shopId: "shop-full",
        shopName: "Complete Electronics",
        variantId: "v-jumpers",
        variantSlug: "jumper-wires-mm-40",
        displayName: "Jumper Wires 40pcs",
        isSubstitute: false,
        unitPricePaisa: 7000,
        packSize: 1,
        packPricePaisa: 7000,
        stockStatus: "in_stock",
        confidence: 0.9,
        assumedStock: false,
      },
    ];

    // For Fastest (1 shop), shop-full must win because it covers 2/2 items, even though shop-cheap is cheaper for item 1
    const result = solveBasket(items, shops, offers);
    expect(result.fastest.shopIds).toEqual(["shop-full"]);
    expect(result.fastest.coverageCount).toBe(2);
    expect(result.fastest.missingItems.length).toBe(0);
  });

  // Edge Case 6: Walking distance tie breaker
  it("Edge Case 6: breaks price and coverage ties using walking distance (ground floor beats 3rd floor)", () => {
    const shops: CatalogShop[] = [
      { id: "shop-3f", name: "High Floor Shop", floor: "3rd floor" },
      { id: "shop-gf", name: "Ground Floor Shop", floor: "Ground floor" },
    ];

    const items: BomItemRequirement[] = [
      { id: "item-relay", rawText: "5V Relay", qty: 1, variantId: "v-relay" },
    ];

    const offers: ShopOffer[] = [
      {
        shopId: "shop-3f",
        shopName: "High Floor Shop",
        variantId: "v-relay",
        variantSlug: "relay-5v",
        displayName: "5V Relay",
        isSubstitute: false,
        unitPricePaisa: 6000,
        packSize: 1,
        packPricePaisa: 6000,
        stockStatus: "in_stock",
        confidence: 0.9,
        assumedStock: false,
      },
      {
        shopId: "shop-gf",
        shopName: "Ground Floor Shop",
        variantId: "v-relay",
        variantSlug: "relay-5v",
        displayName: "5V Relay",
        isSubstitute: false,
        unitPricePaisa: 6000,
        packSize: 1,
        packPricePaisa: 6000,
        stockStatus: "in_stock",
        confidence: 0.9,
        assumedStock: false,
      },
    ];

    const result = solveBasket(items, shops, offers);
    expect(result.fastest.shopIds).toEqual(["shop-gf"]);
    expect(result.fastest.walkingMinutes).toBeLessThan(8);
  });

  it("scopes plans to preferredClusterId and ignores LogicLevelRule for ADC-only sensors", () => {
    const arduinoUno = {
      id: "arduino-uno-r3-ch340",
      name: "Arduino Uno R3 (CH340G Clone)",
      role: "mcu" as const,
      specs: { logic_v: 5.0, supply_v: [7.0, 12.0] as [number, number], regulator_max_ma: 800, interfaces: ["I2C", "SPI", "UART", "GPIO", "ADC"] },
    };
    const soilCap = {
      id: "soil-sensor-capacitive-v12",
      name: "Capacitive Soil Moisture Sensor v1.2",
      role: "peripheral" as const,
      specs: { logic_v: 3.3, supply_v: [3.3, 5.5] as [number, number], interfaces: ["ADC"] },
    };
    expect(checkLogicLevelCompatibility(arduinoUno, soilCap)).toBeNull();

    const shops: CatalogShop[] = [
      { id: "sw-shop", name: "SW Robotics", clusterId: "south-west", floor: "Ground floor", lat: 12.96, lng: 77.53 },
      { id: "east-shop", name: "East Robotics", clusterId: "east", floor: "Ground floor", lat: 12.97, lng: 77.74 },
    ];
    const items: BomItemRequirement[] = [
      { id: "item-1", rawText: "Uno", qty: 1, variantId: "v-uno" },
    ];
    const offers: ShopOffer[] = [
      {
        shopId: "sw-shop",
        shopName: "SW Robotics",
        variantId: "v-uno",
        variantSlug: "uno",
        displayName: "Uno",
        isSubstitute: false,
        unitPricePaisa: 41000,
        packSize: 1,
        packPricePaisa: 41000,
        stockStatus: "in_stock",
        confidence: 0.9,
        assumedStock: false,
      },
      {
        shopId: "east-shop",
        shopName: "East Robotics",
        variantId: "v-uno",
        variantSlug: "uno",
        displayName: "Uno",
        isSubstitute: false,
        unitPricePaisa: 38000,
        packSize: 1,
        packPricePaisa: 38000,
        stockStatus: "in_stock",
        confidence: 0.9,
        assumedStock: false,
      },
    ];

    const swResult = solveBasket(items, shops, offers, { preferredClusterId: "south-west" });
    expect(swResult.fastest.shopIds).toEqual(["sw-shop"]);
    expect(swResult.cheapest.shopIds).toEqual(["sw-shop"]);
  });

  it("emits over-budget warning plus drop_optional and substitute valueCuts when budget is exceeded", () => {
    const shops: CatalogShop[] = [
      { id: "shop-1", name: "Om Electronics", clusterId: "sp-road", floor: "Ground floor" },
    ];
    const items: BomItemRequirement[] = [
      {
        id: "bom-soil",
        rawText: "Capacitive Soil Moisture Sensor v1.2",
        qty: 1,
        variantId: "v-cap",
        allowedSubstituteIds: ["v-res"],
      },
      {
        id: "bom-oled",
        rawText: "0.96 inch OLED Display",
        qty: 1,
        variantId: "v-oled",
        optional: true,
      },
    ];
    const offers: ShopOffer[] = [
      {
        shopId: "shop-1",
        shopName: "Om Electronics",
        variantId: "v-cap",
        variantSlug: "soil-sensor-capacitive-v12",
        displayName: "Capacitive Soil Moisture Sensor v1.2",
        isSubstitute: false,
        unitPricePaisa: 9000,
        packSize: 1,
        packPricePaisa: 9000,
        stockStatus: "in_stock",
        confidence: 0.9,
        assumedStock: false,
      },
      {
        shopId: "shop-1",
        shopName: "Om Electronics",
        variantId: "v-res",
        variantSlug: "soil-sensor-resistive-fc28",
        displayName: "Resistive Soil Moisture Sensor FC-28",
        isSubstitute: true,
        unitPricePaisa: 4500,
        packSize: 1,
        packPricePaisa: 4500,
        stockStatus: "in_stock",
        confidence: 0.9,
        assumedStock: false,
      },
      {
        shopId: "shop-1",
        shopName: "Om Electronics",
        variantId: "v-oled",
        variantSlug: "oled-096-i2c",
        displayName: "0.96 inch I2C OLED Display",
        isSubstitute: false,
        unitPricePaisa: 19000,
        packSize: 1,
        packPricePaisa: 19000,
        stockStatus: "in_stock",
        confidence: 0.9,
        assumedStock: false,
      },
    ];

    const res = solveBasket(items, shops, offers, {
      budgetPaisa: 20000, // ₹200 budget vs ₹280 basket
      allowSubstitutes: false,
    });

    expect(res.cheapest.estimatedTotalPaisa).toBe(28000);
    expect(res.cheapest.warnings.some((w) => w.includes("exceeds budget"))).toBe(true);
    expect(res.cheapest.valueCuts.some((c) => c.type === "drop_optional" && c.savingsPaisa === 19000)).toBe(true);
    expect(res.cheapest.valueCuts.some((c) => c.type === "substitute" && c.savingsPaisa === 4500)).toBe(true);
  });
});
