import { performance } from "node:perf_hooks";
import { NextRequest } from "next/server";
import { inArray } from "drizzle-orm";
import { db } from "../src/db";
import { bomSession, unmatchedQuery } from "../src/db/schema";
import { POST as sessionsPost } from "../src/app/api/sessions/route";
import { GET as demandGet } from "../src/app/api/catalog/demand/route";
import { getWorkspace } from "../src/server/workspace";

if (!process.env.AI_PROVIDER || process.env.AI_PROVIDER === "mock") {
  process.env.AI_PROVIDER = "vertex";
}

const EVAL_CASES = [
  // 5 Easy
  {
    id: "E1",
    tier: "Easy",
    title: "LED Blinker Bench Circuit",
    idea: "Simple microcontroller LED blinker circuit using Arduino Nano with 5mm red LED, current-limiting resistor, breadboard, and jumper wires",
  },
  {
    id: "E2",
    tier: "Easy",
    title: "Ultrasonic Buzzer Distance Alert",
    idea: "Ultrasonic distance proximity alert with HC-SR04 sensor, Arduino Nano, piezo buzzer, breadboard, and jumper wires",
  },
  {
    id: "E3",
    tier: "Easy",
    title: "Adversarial Plant Tub Monitor",
    idea: "Simple capacitive soil dryness indicator put inside a plastic tub with soil and wooden lid, using an Arduino Nano, LED alert, and resistor",
    adversarial: true,
  },
  {
    id: "E4",
    tier: "Easy",
    title: "Micro Servo Sweep Tester",
    idea: "Micro servo pan-tilt sweep tester with SG90 servo motor, potentiometer knob, Arduino Uno, and jumper wires",
  },
  {
    id: "E5",
    tier: "Easy",
    title: "OLED Temp & Humidity Reader",
    idea: "DHT22 indoor temperature and humidity reader shown on a 0.96 inch I2C OLED display using an ESP32 DevKit",
  },

  // 5 Medium
  {
    id: "M1",
    tier: "Medium",
    title: "ESP32 Wi-Fi Plant Waterer",
    idea: "ESP32 Wi-Fi plant watering system with capacitive soil moisture sensor, 3-6V submersible pump, 6mm silicone tubing, 3.3V relay, and 5V 2A DC power adapter",
    budget: 1500,
    expectPower: true,
  },
  {
    id: "M2",
    tier: "Medium",
    title: "Arduino Line-Follower Robot",
    idea: "Arduino Uno 2-wheel line-follower robot using L298N motor driver, dual BO gear motors, IR line tracking sensors, and 2x 18650 battery holder",
    expectPower: true,
  },
  {
    id: "M3",
    tier: "Medium",
    title: "Ultrasonic Parking Sensor LCD",
    idea: "Ultrasonic garage parking sensor with HC-SR04 and 16x2 I2C LCD display on Arduino Uno powered by 5V 2A DC adapter",
    expectPower: true,
  },
  {
    id: "M4",
    tier: "Medium",
    title: "NodeMCU Automated Room Relay",
    idea: "NodeMCU ESP8266 automated room fan relay controller triggered by DHT11 temperature sensor using a 3.3V relay module and 5V 2A adapter",
    expectPower: true,
  },
  {
    id: "M5",
    tier: "Medium",
    title: "Portable STM32 Sensor Logger",
    idea: "Portable rechargeable Li-ion climate logger using STM32 Blue Pill, BME280 I2C sensor, OLED display, and TP4056 Type-C charger",
    expectPower: true,
  },

  // 5 Slightly Advanced
  {
    id: "A1",
    tier: "Advanced",
    title: "ESP32-CAM Motion Security Node",
    idea: "ESP32-CAM security camera with PIR motion sensor alert trigger, 5mm red status LED with resistor, and dedicated 5V 2A DC power adapter",
    expectPower: true,
  },
  {
    id: "A2",
    tier: "Advanced",
    title: "Closed-Loop Greenhouse Controller",
    idea: "Closed-loop greenhouse controller with ESP32 DevKit, 0.96 inch I2C OLED telemetry, DHT22, capacitive soil moisture sensor, 3.3V relay, submersible pump, silicone tubing, and external 5V 2A power adapter",
    budget: 2200,
    expectPower: true,
  },
  {
    id: "A3",
    tier: "Advanced",
    title: "4-Servo Mini Robotic Arm",
    idea: "4-servo mini robotic arm using four SG90 micro servos, Arduino Uno, LM2596 DC-DC buck converter, 2S 18650 battery holder, and breadboard interconnects",
    expectPower: true,
  },
  {
    id: "A4",
    tier: "Advanced",
    title: "Arduino Battery Rover",
    idea: "Arduino Uno autonomous battery rover with L298N motor driver, 2 BO gear motors, HC-SR04 ultrasonic obstacle sensor, TCRT5000 line sensor, 2x 18650 holder, and LM2596 buck converter",
    expectPower: true,
  },
  {
    id: "A5",
    tier: "Advanced",
    title: "Dual-Voltage ESP32 Bench Controller",
    idea: "Dual-voltage ESP32 DevKit bench controller intentionally driving a 5V 16x2 I2C LCD and a 5V 1-channel relay safely through a 4-channel bidirectional logic level shifter and 5V 2A DC adapter",
    expectPower: true,
  },
];

const NON_ELECTRONIC_PATTERN =
  /\b(plastic|tub|wooden|wood|lid|potting soil|garden soil|dirt|plant pot|flower pot|bucket|cardboard|acrylic|3d[- ]?printed|enclosure|hot glue|glue gun|screws?|nuts?|bolts?|zip[- ]?ties?|container|vase)\b/i;

function isSoilWordWithoutElectronics(rawText) {
  if (!/\bsoil\b/i.test(rawText)) return false;
  return !/(sensor|moisture|probe|capacitive|resistive|hygrometer)/i.test(rawText);
}

function classifySubsystemCoverage(items, evalCase) {
  const joined = items
    .map((i) => `${i.variant?.canonicalSlug ?? ""} ${i.rawText}`.toLowerCase())
    .join(" | ");

  const hasMcu =
    /(esp32|esp8266|nodemcu|arduino|uno|nano|stm32|blue-pill|microcontroller|mcu)/.test(joined);
  const hasIo =
    /(sensor|ultrasonic|hc-sr04|dht|bme280|soil|tcrt5000|pir|motion|servo|motor|pump|relay|oled|lcd|tft|led|buzzer|camera|ov2640|potentiometer)/.test(
      joined
    );
  const hasInterconnect =
    /(jumper|breadboard|resistor|level-shifter|level shifter|cable|tubing)/.test(joined);
  const hasPower =
    /(adapter|power|buck|lm2596|regulator|ams1117|18650|tp4056|battery|usb|supply)/.test(
      joined
    );

  const missingSubs = [];
  if (!hasMcu) missingSubs.push("MCU");
  if (!hasIo) missingSubs.push("I/O");
  if (!hasInterconnect) missingSubs.push("Interconnect");
  if (evalCase.expectPower && !hasPower) missingSubs.push("Power");

  return {
    complete: missingSubs.length === 0,
    missingSubs,
  };
}

async function main() {
  console.log("=== ENGI-MART 15-Idea Live Vertex AI Evaluation ===");
  console.log(
    `AI_PROVIDER=${process.env.AI_PROVIDER} | GEMINI_MODEL=${
      process.env.GEMINI_MODEL || "gemini-3.5-flash-lite"
    } | PROJECT=${process.env.GOOGLE_CLOUD_PROJECT || "(ADC default)"}`
  );

  const createdSessionIds = [];
  const results = [];

  try {
    for (const tc of EVAL_CASES) {
      const start = performance.now();
      const req = new NextRequest("http://localhost:3000/api/sessions", {
        method: "POST",
        body: JSON.stringify({
          mode: "idea",
          title: tc.title,
          idea: tc.idea,
          ...(tc.budget ? { budget: tc.budget } : {}),
        }),
      });

      const res = await sessionsPost(req);
      const latencyMs = Math.round(performance.now() - start);
      const data = await res.json();

      if (!res.ok) {
        throw new Error(`${tc.id} failed HTTP ${res.status}: ${JSON.stringify(data)}`);
      }

      const workspace = await getWorkspace(data.viewId);
      if (!workspace) {
        throw new Error(`${tc.id} workspace missing for viewId=${data.viewId}`);
      }
      createdSessionIds.push(workspace.session.id);

      const items = workspace.items;
      const matchedCount = items.filter((i) => Boolean(i.variant)).length;
      const unmatchedTexts = items
        .filter((i) => !i.variant)
        .map((i) => i.rawText);

      const scopeLeaks = items
        .map((i) => i.rawText)
        .filter(
          (text) =>
            NON_ELECTRONIC_PATTERN.test(text) || isSoilWordWithoutElectronics(text)
        );

      const errorWarnings = workspace.compatibilityWarnings.filter(
        (w) => w.severity === "error"
      );
      const compatErrors = errorWarnings.length;
      const compatWarnings = workspace.compatibilityWarnings.length;
      const coverage = classifySubsystemCoverage(items, tc);

      const provider = data.ai?.provider ?? "unknown";
      const fallbackReason = data.ai?.fallbackReason ?? null;

      const pass =
        provider === "vertex" &&
        coverage.complete &&
        compatErrors === 0 &&
        scopeLeaks.length === 0;

      results.push({
        id: tc.id,
        tier: tc.tier,
        latencyMs,
        provider,
        fallbackReason,
        totalItems: items.length,
        matchedCount,
        unmatchedCount: unmatchedTexts.length,
        unmatchedTexts,
        complete: coverage.complete,
        missingSubs: coverage.missingSubs,
        compatErrors,
        compatWarnings,
        errorMessages: errorWarnings.map((w) => `${w.rule}: ${w.message}`),
        scopeLeaks,
        pass,
      });

      console.log(
        `[${tc.id} | ${tc.tier}${tc.adversarial ? " | ADVERSARIAL" : ""}] ` +
          `${pass ? "PASS" : "FAIL"} | ${latencyMs}ms | provider=${provider} | ` +
          `items=${items.length} (${matchedCount} matched, ${unmatchedTexts.length} unmatched) | ` +
          `compatErr=${compatErrors} (totalWarn=${compatWarnings}) | ` +
          `complete=${coverage.complete}${
            coverage.missingSubs.length > 0
              ? ` missing=[${coverage.missingSubs.join(",")}]`
              : ""
          }` +
          (scopeLeaks.length > 0 ? ` | LEAKS=[${scopeLeaks.join("; ")}]` : "") +
          (unmatchedTexts.length > 0
            ? ` | unmatched=[${unmatchedTexts.join("; ")}]`
            : "") +
          (errorWarnings.length > 0
            ? ` | errors=[${errorWarnings.map((w) => `${w.rule}: ${w.message}`).join(" || ")}]`
            : "") +
          (fallbackReason ? ` | fallback=${fallbackReason}` : "")
      );
    }

    // Run a dedicated demand-probe idea containing uncatalogued essential sensors/radios
    // to verify Vertex -> unmatched_query -> GET /api/catalog/demand end-to-end
    const probeStart = performance.now();
    const probeRes = await sessionsPost(
      new NextRequest("http://localhost:3000/api/sessions", {
        method: "POST",
        body: JSON.stringify({
          mode: "idea",
          title: "LoRa GPS Field Tracker (Demand Probe)",
          idea: "Long-range LoRa GPS wildlife tracker using ESP32 DevKit, NEO-6M GPS module, SX1278 LoRa transceiver module, and 18650 battery power",
        }),
      })
    );
    const probeMs = Math.round(performance.now() - probeStart);
    const probeData = await probeRes.json();
    const probeWs = probeData?.viewId ? await getWorkspace(probeData.viewId) : null;
    if (probeWs) {
      createdSessionIds.push(probeWs.session.id);
    }
    const probeMatched = (probeWs?.items ?? []).map(
      (i) => `${i.rawText} => ${i.variant?.canonicalSlug ?? "UNMATCHED"}`
    );
    const probeUnmatched = (probeWs?.items ?? [])
      .filter((i) => !i.variant)
      .map((i) => i.rawText);
    console.log(
      `\n[DEMAND-PROBE] ${probeMs}ms | provider=${probeData?.ai?.provider} | items=${
        probeWs?.items.length ?? 0
      } | unmatched=[${probeUnmatched.join("; ")}]\n  probeItems: ${probeMatched.join(" | ")}`
    );

    // Allow fire-and-forget unmatched_query writes in POST /api/sessions to settle
    await new Promise((resolve) => setTimeout(resolve, 350));

    // Verify GET /api/catalog/demand surfaces unmatched electronic parts cleanly
    const demandRes = await demandGet(
      new NextRequest("http://localhost:3000/api/catalog/demand")
    );
    const demandData = await demandRes.json();

    console.log("\n=== GET /api/catalog/demand Snapshot (Before Cleanup) ===");
    console.log(
      `HTTP ${demandRes.status} | totalUnmatchedEvents=${demandData.totalUnmatchedEvents} | uniquePartsRequested=${demandData.uniquePartsRequested}`
    );
    for (const part of (demandData.topMissingParts ?? []).slice(0, 15)) {
      console.log(
        `  - "${part.normalizedQuery}" | count=${part.requestCount} (idea=${part.ideaCount}, bom=${part.bomCount}) | examples=${JSON.stringify(
          part.rawExamples
        )}`
      );
    }

    // Summary stats
    const strictPassCount = results.filter((r) => r.pass).length;
    const scopeAndCompletenessPassCount = results.filter(
      (r) => r.provider === "vertex" && r.complete && r.scopeLeaks.length === 0
    ).length;
    const vertexCount = results.filter((r) => r.provider === "vertex").length;
    const avgLatency = Math.round(
      results.reduce((sum, r) => sum + r.latencyMs, 0) / results.length
    );
    const firstLatency = results[0]?.latencyMs ?? 0;
    const subsequentAvg = Math.round(
      results.slice(1).reduce((sum, r) => sum + r.latencyMs, 0) /
        Math.max(1, results.length - 1)
    );
    const totalItems = results.reduce((sum, r) => sum + r.totalItems, 0);
    const totalMatched = results.reduce((sum, r) => sum + r.matchedCount, 0);

    console.log("\n=== Scorecard Summary ===");
    console.log(`Strict pass rate (Vertex + complete + 0 leaks + 0 compatErr): ${strictPassCount}/${results.length}`);
    console.log(`AI BOM quality pass rate (Vertex + complete + 0 leaks): ${scopeAndCompletenessPassCount}/${results.length}`);
    console.log(`Vertex live calls (no mock fallback): ${vertexCount}/${results.length}`);
    console.log(
      `Latency: first=${firstLatency}ms | runs 2-15 avg=${subsequentAvg}ms | overall avg=${avgLatency}ms`
    );
    console.log(
      `Catalog match rate across 15 ideas: ${totalMatched}/${totalItems} (${Math.round(
        (totalMatched / Math.max(1, totalItems)) * 100
      )}%)`
    );

    if (demandRes.status !== 200) {
      throw new Error(`Demand endpoint returned ${demandRes.status}`);
    }
  } finally {
    if (createdSessionIds.length > 0) {
      await db
        .delete(unmatchedQuery)
        .where(inArray(unmatchedQuery.sessionId, createdSessionIds));
      await db
        .delete(bomSession)
        .where(inArray(bomSession.id, createdSessionIds));
      console.log(
        `\nCleaned up ${createdSessionIds.length} synthetic evaluation sessions and their unmatched_query rows.`
      );
    }
  }
}

main()
  .then(() => {
    process.exit(process.exitCode ?? 0);
  })
  .catch((err) => {
    console.error("AI Eval failed:", err);
    process.exit(1);
  });
