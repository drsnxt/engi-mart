// Demo dataset for the ENGI-MART Bench Sheet UI.
// All shop names, prices, stock levels and observations are illustrative.
// They are NOT real quotes and must not be presented as live inventory.
//
// Everything the demo pages show is derived from `bomItems` and `planRuns`
// below. Change a price or a line item there and the bench sheet, plan cards,
// comparison table and run sheet all move together. `test/demo-data.test.ts`
// guards that invariant.

export type BomStatus = "matched" | "warning";

export type BomItem = {
  id: string;
  name: string;
  runLabel: string;
  variant: string;
  qty: number;
  spec: string;
  status: BomStatus;
  statusLabel: string;
  priceLow: number;
  priceHigh: number;
  confidence: number;
  reported: string;
  note?: string;
  warning?: {
    title: string;
    body: string;
    options: string[];
  };
};

export type RunItem = {
  id: string;
  name: string;
  qty: number;
  priceLow: number;
  priceHigh: number;
};

export type RunStop = {
  id: string;
  order: number;
  shop: string;
  building: string;
  floor: string;
  stall: string;
  phone: string;
  walking: string;
  minutes: number;
  note: string;
  items: RunItem[];
};

export type PlanKey = "fastest" | "cheapest";

export type PlanShop = {
  shop: string;
  area: string;
  floor: string;
  walking: string;
  items: string;
  subtotal: string;
};

export type Plan = {
  key: PlanKey;
  name: string;
  tagline: string;
  totalLow: number;
  totalHigh: number;
  shops: number;
  walkingMinutes: number;
  coverage: string;
  confidence: number;
  tradeoff: string;
  recommended: boolean;
  shopBreakdown: PlanShop[];
  missingItems: RunItem[];
  caveat?: string;
};

export const bomItems: BomItem[] = [
  {
    id: "esp32",
    name: "ESP32 DevKit",
    runLabel: "ESP32 DevKit · 30-pin",
    variant: "ESP32-WROOM-32 · 30-pin",
    qty: 1,
    spec: "3.3 V logic · Wi-Fi + BLE",
    status: "matched",
    statusLabel: "Matched",
    priceLow: 220,
    priceHigh: 250,
    confidence: 86,
    reported: "reported 3d ago · 2 reports",
  },
  {
    id: "soil",
    name: "Capacitive soil sensor",
    runLabel: "Capacitive soil sensor · v1.2",
    variant: "Analog · v1.2 · 3.3–5 V",
    qty: 1,
    spec: "Analog out · 3.3–5 V · 1.5 m lead",
    status: "matched",
    statusLabel: "Matched",
    priceLow: 180,
    priceHigh: 200,
    confidence: 74,
    reported: "reported 9d ago · 1 report",
    note: "Capacitive, not resistive. Verify the connector before paying.",
  },
  {
    id: "relay",
    name: "Relay module",
    runLabel: "5 V relay module · 1-channel",
    variant: "1-channel · 5 V coil",
    qty: 1,
    spec: "5 V coil · 10 A contacts",
    status: "warning",
    statusLabel: "Spec warning",
    priceLow: 90,
    priceHigh: 110,
    confidence: 81,
    reported: "reported 5d ago · 2 reports",
    warning: {
      title: "5 V coil, 3.3 V logic",
      body: "The relay coil wants 5 V and its input is commonly driven at 5 V. ESP32 GPIO is 3.3 V. Power the coil from 5 V and check the module's logic threshold before wiring it directly.",
      options: ["Add level shifter ₹40", "Use 3.3 V relay", "I'll handle it"],
    },
  },
  {
    id: "pump",
    name: "Submersible pump",
    runLabel: "Submersible pump · 3–6 V",
    variant: "3–6 V DC · 120 L/h",
    qty: 1,
    spec: "3–6 V DC · 120 L/h · 6 mm outlet",
    status: "matched",
    statusLabel: "Matched",
    priceLow: 150,
    priceHigh: 170,
    confidence: 68,
    reported: "reported 14d ago · 1 report",
  },
  {
    id: "tubing",
    name: "Silicone tubing",
    runLabel: "Silicone tubing · 6 mm ID",
    variant: "6 mm ID · food-safe",
    qty: 2,
    spec: "6 mm ID · food-safe · sold per metre",
    status: "matched",
    statusLabel: "Matched",
    priceLow: 40,
    priceHigh: 50,
    confidence: 61,
    reported: "reported 21d ago · 1 report",
    note: "Billed by running metre. Ask for 2 m, not two pieces.",
  },
  {
    id: "jumpers",
    name: "Jumper wires",
    runLabel: "Jumper wires · M–M 40 pack",
    variant: "20 cm · M–M · 40 pack",
    qty: 1,
    spec: "20 cm · male–male · 40 pieces",
    status: "matched",
    statusLabel: "Matched",
    priceLow: 40,
    priceHigh: 60,
    confidence: 90,
    reported: "reported 2d ago · 3 reports",
  },
  {
    id: "adapter",
    name: "5 V DC adapter",
    runLabel: "5 V 2 A DC adapter",
    variant: "2 A · 5.5/2.1 mm barrel",
    qty: 1,
    spec: "5 V · 2 A · centre-positive barrel",
    status: "matched",
    statusLabel: "Matched",
    priceLow: 120,
    priceHigh: 140,
    confidence: 77,
    reported: "reported 7d ago · 2 reports",
  },
];

const bomById = new Map(bomItems.map((item) => [item.id, item]));

// Build a run-sheet row from the canonical BOM row so prices and quantities
// cannot drift between the bench sheet and the run sheet.
function runItem(id: string): RunItem {
  const item = bomById.get(id);
  if (!item) throw new Error(`Unknown demo BOM id: ${id}`);
  return {
    id: item.id,
    name: item.runLabel,
    qty: item.qty,
    priceLow: item.priceLow,
    priceHigh: item.priceHigh,
  };
}

export const planRuns: Record<PlanKey, RunStop[]> = {
  fastest: [
    {
      id: "vinayaka",
      order: 1,
      shop: "Sri Vinayaka Electronics",
      building: "Silver Tool Complex",
      floor: "1st floor",
      stall: "#9",
      phone: "+918041239955",
      walking: "5 min from main entrance",
      minutes: 5,
      note: "One counter stocks the build except the soil sensor. Confirm the ESP32 is the 30-pin WROOM board and the relay is the 5 V coil version.",
      items: ["esp32", "relay", "pump", "tubing", "jumpers", "adapter"].map(runItem),
    },
  ],
  cheapest: [
    {
      id: "om",
      order: 1,
      shop: "Om Electronics",
      building: "Silver Tool Complex",
      floor: "1st floor",
      stall: "#14",
      phone: "+918041237788",
      walking: "4 min from main entrance",
      minutes: 4,
      note: "Ask at the counter. Confirm the ESP32 is the 30-pin WROOM board.",
      items: ["esp32", "relay", "jumpers", "adapter"].map(runItem),
    },
    {
      id: "sai",
      order: 2,
      shop: "Sai Sensors",
      building: "Golcha Market",
      floor: "ground floor",
      stall: "#7",
      phone: "+918041126644",
      walking: "8 min from Om Electronics",
      minutes: 8,
      note: "Carry the sensor lead. Some units ship with a 3-pin JST connector.",
      items: ["soil", "pump", "tubing"].map(runItem),
    },
  ],
};

export function stopTotal(stop: RunStop) {
  return {
    low: stop.items.reduce((sum, item) => sum + item.priceLow * item.qty, 0),
    high: stop.items.reduce((sum, item) => sum + item.priceHigh * item.qty, 0),
  };
}

export function planTotal(plan: PlanKey) {
  return planRuns[plan].reduce(
    (total, stop) => {
      const subtotal = stopTotal(stop);
      return { low: total.low + subtotal.low, high: total.high + subtotal.high };
    },
    { low: 0, high: 0 }
  );
}

function coveredIds(stops: RunStop[]) {
  return new Set(stops.flatMap((stop) => stop.items.map((item) => item.id)));
}

const planMeta: Record<
  PlanKey,
  Omit<Plan, "key" | "totalLow" | "totalHigh" | "shops" | "walkingMinutes" | "coverage" | "shopBreakdown" | "missingItems">
> = {
  fastest: {
    name: "Fastest",
    tagline: "One stop. Shortest walk.",
    confidence: 74,
    tradeoff: "7 minutes shorter, but one item missing",
    recommended: false,
    caveat:
      "The soil sensor is not stocked here. Add Sai Sensors as a second stop and the basket becomes ₹880–1,030 — the same complete list as Cheapest.",
  },
  cheapest: {
    name: "Cheapest",
    tagline: "Two stops. Full coverage.",
    confidence: 82,
    tradeoff: "Full list; ₹180–200 more than the incomplete basket",
    recommended: true,
  },
};

export const plans: Plan[] = (["fastest", "cheapest"] as const).map((key) => {
  const stops = planRuns[key];
  const total = planTotal(key);
  const covered = coveredIds(stops);
  return {
    ...planMeta[key],
    key,
    totalLow: total.low,
    totalHigh: total.high,
    shops: stops.length,
    walkingMinutes: stops.reduce((sum, stop) => sum + stop.minutes, 0),
    coverage: `${covered.size} / ${bomItems.length}`,
    shopBreakdown: stops.map((stop) => {
      const subtotal = stopTotal(stop);
      return {
        shop: stop.shop,
        area: stop.building,
        floor: `${stop.floor} · ${stop.stall}`,
        walking: `${stop.minutes} min`,
        items: `${stop.items.length} items · ${stop.items
          .map((item) => bomById.get(item.id)?.name ?? item.name)
          .join(", ")}`,
        subtotal: `${inr(subtotal.low)}–${inr(subtotal.high).replace("₹", "")}`,
      };
    }),
    missingItems: bomItems
      .filter((item) => !covered.has(item.id))
      .map((item) => runItem(item.id)),
  };
});

const recommendedPlan = plans.find((plan) => plan.recommended) ?? plans[0];

export const demoSession = {
  project: "Smart Plant Watering",
  viewId: "demo",
  budget: 1500,
  itemCount: bomItems.length,
  mappedCount: bomItems.length,
  stops: recommendedPlan.shops,
  walkingMinutes: recommendedPlan.walkingMinutes,
  confidence: recommendedPlan.confidence,
  estimateLow: recommendedPlan.totalLow,
  estimateHigh: recommendedPlan.totalHigh,
  updated: "2 min ago",
  mode: "Paste BOM",
  method: "Paste BOM",
  board: "ESP32 DevKit",
};

export const starterChips = [
  {
    id: "iot",
    label: "Sem-5 IoT node",
    detail: "ESP32 + DHT22 + OLED + relay",
    text: "1x ESP32\n1x DHT22\n1x 0.96in OLED\n1x 5V relay\n1x breadboard\njumper wires",
  },
  {
    id: "bot",
    label: "L298N line-follower",
    detail: "L298N + 2 motors + IR array",
    text: "1x L298N motor driver\n2x BO gear motors\n1x IR sensor array\n1x 7.4V battery pack\n1x switch\njumper wires",
  },
  {
    id: "plant",
    label: "Plant monitor",
    detail: "Capacitive sensor + pump + ESP32",
    text: "1x ESP32 DevKit\n1x capacitive soil sensor\n1x 5V relay\n1x 3-6V pump\n2m silicone tubing\n1x 5V 2A adapter",
  },
] as const;

export const ideaStarterChips = [
  {
    id: "idea-plant",
    label: "Auto plant waterer",
    detail: "ESP32 + soil sensor + relay pump + OLED",
    text: "Automated balcony plant watering system with ESP32, capacitive soil moisture sensor, mini water pump with silicone tubing, 3.3V relay control, 5V power supply, and a small OLED display.",
  },
  {
    id: "idea-linebot",
    label: "Line-following robot",
    detail: "Motors + IR line sensors + driver + battery",
    text: "Two-wheel line-following robot car with IR line tracking sensors, dual H-bridge motor driver, two BO gear motors with wheels, microcontroller, and rechargeable battery pack.",
  },
  {
    id: "idea-climate",
    label: "Climate & air alert",
    detail: "ESP32 + BME280 + OLED + buzzer",
    text: "Wi-Fi indoor room climate and pressure monitor on ESP32 using a BME280 sensor, 0.96 inch I2C OLED display, status LED, buzzer alert, and 5V power supply.",
  },
] as const;

export function inr(value: number) {
  return `₹${value.toLocaleString("en-IN")}`;
}

export function priceBand(low: number, high: number) {
  return `${inr(low)}–${inr(high).replace("₹", "")}`;
}
