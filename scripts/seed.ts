import { db } from "../src/db";
import {
  componentFamily,
  componentVariant,
  shop,
  shopListing,
  priceObservation,
  substitutionEdge,
} from "../src/db/schema";
import { sql } from "drizzle-orm";
import { calculateConfidence } from "../src/core/confidence";

async function main() {
  console.log("Seeding ENGI-MART Bengaluru pilot data...");

  // Clear existing catalog data
  await db.execute(sql`TRUNCATE TABLE substitution_edge, price_observation, shop_listing, component_variant, component_family, shop CASCADE;`);

  // 1. Seed 10 SP Road Central Shops + 19 Regional Bengaluru Corridor Shops
  const shopsData = [
    {
      name: "Om Electronics",
      clusterId: "sp-road",
      building: "Silver Tool Complex",
      floor: "1st floor",
      stallNo: "#14",
      phone: "+91 98450 12345",
      lat: "12.963520",
      lng: "77.581420",
      openingHours: { monSat: "10:30-20:00", sun: "Closed" },
      categoryFocus: ["microcontrollers", "dev boards", "passives"],
    },
    {
      name: "SP Road Robotics & Kits",
      clusterId: "sp-road",
      building: "Kaveri Plaza",
      floor: "Ground floor",
      stallNo: "#3",
      phone: "+91 94480 23456",
      lat: "12.963210",
      lng: "77.582150",
      openingHours: { monSat: "10:00-20:30", sun: "11:00-17:00" },
      categoryFocus: ["robotics", "sensors", "motors"],
    },
    {
      name: "Bangalore Circuit House",
      clusterId: "sp-road",
      building: "Anand Complex",
      floor: "2nd floor",
      stallNo: "#22",
      phone: "+91 98860 34567",
      lat: "12.963880",
      lng: "77.581950",
      openingHours: { monSat: "10:30-19:30", sun: "Closed" },
      categoryFocus: ["microcontrollers", "sensors", "displays"],
    },
    {
      name: "Mahaveer Electro Emporium",
      clusterId: "sp-road",
      building: "Main SP Road Lane",
      floor: "Ground floor",
      stallNo: "#88",
      phone: "+91 99000 45678",
      lat: "12.963390",
      lng: "77.580860",
      openingHours: { monSat: "10:00-20:00", sun: "Closed" },
      categoryFocus: ["passives", "tools", "relays", "power"],
    },
    {
      name: "Silicon Components Centre",
      clusterId: "sp-road",
      building: "Devatha Market",
      floor: "1st floor",
      stallNo: "#102",
      phone: null, // Adversarial: missing phone
      lat: "12.964120",
      lng: "77.581120",
      openingHours: { monSat: "11:00-19:30", sun: "Closed" },
      categoryFocus: ["semiconductors", "ics", "clones"],
    },
    {
      name: "Vishwa Electronics & Spares",
      clusterId: "sp-road",
      building: "Silver Tool Complex",
      floor: "2nd floor",
      stallNo: "#31",
      phone: "+91 94490 56789",
      lat: "12.963560",
      lng: "77.581490",
      openingHours: { monSat: "10:30-20:00", sun: "Closed" },
      categoryFocus: ["robotics", "batteries", "cables"],
    },
    {
      name: "National Radio & Transistors",
      clusterId: "sp-road",
      building: "City Market Cross",
      floor: "Ground floor",
      stallNo: "#5",
      phone: "+91 98440 67890",
      lat: "12.962890",
      lng: "77.579980",
      openingHours: { monSat: "10:00-20:00", sun: "Closed" },
      categoryFocus: ["vintage", "audio", "relays", "diodes"],
    },
    {
      name: "Balaji Components",
      clusterId: "sp-road",
      building: "SP Road Cross",
      floor: "3rd floor", // High floor penalty
      stallNo: "#41",
      phone: "+91 98455 78901",
      lat: "12.963740",
      lng: "77.582680",
      openingHours: { monSat: "11:00-19:30", sun: "Closed" },
      categoryFocus: ["sensors", "clones", "bargain"],
    },
    {
      name: "RoboTech Pioneer Hub",
      clusterId: "sp-road",
      building: "Kaveri Plaza",
      floor: "1st floor",
      stallNo: "#18",
      phone: "+91 97410 89012",
      lat: "12.963240",
      lng: "77.582210",
      openingHours: { monSat: "10:30-20:00", sun: "Closed" },
      categoryFocus: ["iot", "modules", "batteries"],
    },
    {
      name: "Sri Krishna Sensors & Modules",
      clusterId: "sp-road",
      building: "Main SP Road Lane",
      floor: "Ground floor",
      stallNo: "#12B",
      phone: "+91 99800 90123",
      lat: "12.963460",
      lng: "77.581760",
      openingHours: { monSat: "10:00-20:30", sun: "11:00-16:00" },
      categoryFocus: ["sensors", "displays", "modules"],
    },

    // South-West Corridor (Mysore Rd / RR Nagar / Kengeri / Banashankari / Vijayanagar — RVCE, PESU, RNSIT)
    {
      name: "Probots Electronics",
      clusterId: "south-west",
      building: "Sai Plaza, 13th Cross, Nagarbhavi Ring Rd, Malagala",
      floor: "1st floor",
      stallNo: "#28-33",
      phone: "+91 89298 39098",
      lat: "12.977900",
      lng: "77.516100",
      openingHours: { monSat: "09:30-19:00", sun: "Closed" },
      categoryFocus: ["robotics", "microcontrollers", "sensors", "iot", "motors"],
    },
    {
      name: "Tenet Technetronics",
      clusterId: "south-west",
      building: "7th 'A' Main Rd, Opp. BBMP Pool, Hampi Nagar, Vijayanagar",
      floor: "Ground floor",
      stallNo: "#2514/U",
      phone: "+91 80 2340 4924",
      lat: "12.960900",
      lng: "77.535800",
      openingHours: { monSat: "09:30-18:30", sun: "Closed" },
      categoryFocus: ["dev boards", "microcontrollers", "sensors", "robotics", "displays"],
    },
    {
      name: "Ankith Electronics",
      clusterId: "south-west",
      building: "29th Cross, 7th Main Rd, Industrial Layout, Banashankari Stage II",
      floor: "Ground floor",
      stallNo: "#44",
      phone: "+91 93437 51667",
      lat: "12.924900",
      lng: "77.566200",
      openingHours: { monSat: "10:00-19:00", sun: "Closed" },
      categoryFocus: ["passives", "power", "relays", "semiconductors", "cables"],
    },
    {
      name: "Elcab Engineers",
      clusterId: "south-west",
      building: "VR Cinema Complex, Kengeri Main Rd, Mallathahalli",
      floor: "Ground floor",
      stallNo: "#34/4",
      phone: "+91 80 2990 4554",
      lat: "12.960300",
      lng: "77.496700",
      openingHours: { monSat: "09:30-18:30", sun: "Closed" },
      categoryFocus: ["power", "relays", "passives", "batteries", "cables", "modules"],
    },
    {
      name: "Darshan Electronics",
      clusterId: "south-west",
      building: "BEML 3rd Stage, Opp. Raghavendra Temple, RR Nagar",
      floor: "Ground floor",
      stallNo: "#214",
      phone: null,
      lat: "12.919600",
      lng: "77.520200",
      openingHours: { monSat: "10:00-20:30", sun: "Closed" },
      categoryFocus: ["passives", "power", "sensors", "displays", "cables", "diodes"],
    },

    // South-East & EC Corridor (Jayanagar / BTM / Singasandra / Kasavanahalli — DSCE, IIIT-B, PES EC)
    {
      name: "Prakash Electronics",
      clusterId: "south-east",
      building: "8th E Main, Opp. Book Paradise, Jayanagar 4th Block",
      floor: "Ground floor",
      stallNo: null,
      phone: null,
      lat: "12.926570",
      lng: "77.583500",
      openingHours: { monSat: "10:00-20:30", sun: "Closed" },
      categoryFocus: ["passives", "power", "relays", "cables", "semiconductors"],
    },
    {
      name: "KiddyPi STEM & Robotics Lab",
      clusterId: "south-east",
      building: "MSR Complex, 39th Cross, 16th Main, 4th T Block, Jayanagar",
      floor: "Ground floor",
      stallNo: "#50/7",
      phone: "+91 95131 26915",
      lat: "12.925000",
      lng: "77.595000",
      openingHours: { monSat: "09:00-18:00", sun: "Closed" },
      categoryFocus: ["microcontrollers", "dev boards", "sensors", "robotics", "motors", "displays"],
    },
    {
      name: "Indus Technotronics",
      clusterId: "south-east",
      building: "8th Main, 14th Cross, NS Palya, BTM Layout 2nd Stage",
      floor: "Ground floor",
      stallNo: "#8",
      phone: "+91 80 2678 1591",
      lat: "12.910550",
      lng: "77.605990",
      openingHours: { monFri: "09:00-19:00", sat: "09:00-13:30", sun: "Closed" },
      categoryFocus: ["semiconductors", "ics", "passives", "power", "relays"],
    },
    {
      name: "Sharvi Electronics",
      clusterId: "south-east",
      building: "AECS Layout A Block, Singasandra (Near Electronic City)",
      floor: "Ground floor",
      stallNo: "#37/1",
      phone: "+91 98862 12536",
      lat: "12.886490",
      lng: "77.649320",
      openingHours: { monFri: "10:00-17:30", sat: "10:00-14:00", sun: "Closed" },
      categoryFocus: ["microcontrollers", "iot", "sensors", "motors", "robotics", "batteries", "displays"],
    },
    {
      name: "Nasare Electronics & Robotics",
      clusterId: "south-east",
      building: "P. Chandra Building, Amrita College Rd, Hosa Rd, Kasavanahalli",
      floor: "Ground floor",
      stallNo: "#74/2",
      phone: "+91 99459 50073",
      lat: "12.909330",
      lng: "77.677410",
      openingHours: { monSat: "10:00-19:00", sun: "Closed" },
      categoryFocus: ["robotics", "motors", "sensors", "microcontrollers", "power", "cables"],
    },

    // North Corridor (Mathikere / Yeshwanthpur / Sanjayanagar / Kalyan Nagar / Yelahanka — IISc, MSRIT, BMSCE/NMIT)
    {
      name: "Classic Electronics",
      clusterId: "north",
      building: "Aishwarya Complex, M.S. Ramaiah Rd, Gokula 1st Stage, Mathikere",
      floor: "Ground floor",
      stallNo: "#6",
      phone: "+91 80 2337 2187",
      lat: "13.028900",
      lng: "77.567400",
      openingHours: { monSat: "09:30-21:00", sun: "09:30-21:00" },
      categoryFocus: ["passives", "cables", "power", "sensors", "tools", "displays"],
    },
    {
      name: "G.M. Electricals",
      clusterId: "north",
      building: "5th Cross Rd, K.N. Extension, Pampa Nagar, Yeshwanthpur",
      floor: "Ground floor",
      stallNo: "#203/6",
      phone: "+91 80 2337 2684",
      lat: "13.031700",
      lng: "77.561800",
      openingHours: { monSat: "09:00-18:30", sun: "Closed" },
      categoryFocus: ["relays", "power", "cables", "passives", "batteries"],
    },
    {
      name: "Spark Electronics",
      clusterId: "north",
      building: "Co-Star Hub, 1st Cross, AECS Layout 1st Stage, Sanjayanagar",
      floor: "Ground floor",
      stallNo: "#164",
      phone: "+91 96202 01124",
      lat: "13.035300",
      lng: "77.577200",
      openingHours: { monSat: "09:30-18:30", sun: "Closed" },
      categoryFocus: ["microcontrollers", "dev boards", "sensors", "iot", "modules"],
    },
    {
      name: "Robocraze",
      clusterId: "north",
      building: "4th G Street, Chelekare, Kalyan Nagar",
      floor: "Ground floor",
      stallNo: "#912/10",
      phone: "+91 81230 57137",
      lat: "13.028000",
      lng: "77.639900",
      openingHours: { monFri: "09:30-18:00", sat: "09:30-14:00", sun: "Closed" },
      categoryFocus: ["robotics", "microcontrollers", "motors", "sensors", "batteries", "displays"],
    },
    {
      name: "Centum Electronics (Yelahanka)",
      clusterId: "north",
      building: "KHB Industrial Area, Yelahanka New Town",
      floor: "Ground floor",
      stallNo: "#44",
      phone: "+91 80 4143 6000",
      lat: "13.107800",
      lng: "77.578300",
      openingHours: { monFri: "09:00-18:00", sat: "Closed", sun: "Closed" },
      categoryFocus: ["semiconductors", "ics", "passives", "power", "modules"],
    },

    // East Corridor (Indiranagar / HAL LBS Nagar / Mahadevapura / Whitefield — CMRIT, MVJ, NHCE)
    {
      name: "SemiComponent",
      clusterId: "east",
      building: "6th Cross, 10th Main Rd, Indiranagar 2nd Stage",
      floor: "Ground floor",
      stallNo: "#799",
      phone: "+91 82003 38240",
      lat: "12.976000",
      lng: "77.638000",
      openingHours: { monFri: "10:00-19:00", sat: "09:00-15:00", sun: "Closed" },
      categoryFocus: ["semiconductors", "sensors", "iot", "microcontrollers", "passives", "tools"],
    },
    {
      name: "Campus Component (HAL)",
      clusterId: "east",
      building: "Mahaveer Sanctum, 7th Cross, LBS Nagar, HAL",
      floor: "4th floor",
      stallNo: "#411 B",
      phone: "+91 97674 44555",
      lat: "12.956900",
      lng: "77.662500",
      openingHours: { monFri: "09:30-18:30", sat: "09:30-14:00", sun: "Closed" },
      categoryFocus: ["microcontrollers", "dev boards", "sensors", "robotics", "motors", "displays", "batteries"],
    },
    {
      name: "Star Automations (Mahadevapura)",
      clusterId: "east",
      building: "Sparkling Nest Rd, Garudachar Palya, Mahadevapura",
      floor: "Ground floor",
      stallNo: "#40",
      phone: "+91 97866 22233",
      lat: "12.993800",
      lng: "77.701800",
      openingHours: { monSat: "09:00-18:00", sun: "Closed" },
      categoryFocus: ["relays", "power", "motors", "cables", "passives"],
    },
    {
      name: "RentAComponent",
      clusterId: "east",
      building: "Springseas Crosswinds, Hagadur Main Rd, Whitefield",
      floor: "Ground floor",
      stallNo: null,
      phone: "+91 93801 18834",
      lat: "12.965600",
      lng: "77.743400",
      openingHours: { monSat: "15:30-19:00", sun: "Closed" },
      categoryFocus: ["microcontrollers", "sensors", "robotics", "motors", "cables", "batteries", "displays"],
    },
  ];

  const insertedShops = await db.insert(shop).values(shopsData).returning();
  console.log(`Inserted ${insertedShops.length} shops.`);
  const shopMap = new Map(insertedShops.map((s) => [s.name, s.id]));

  // 2. Seed Families
  const familiesData = [
    { name: "ESP32 Dev Boards", category: "microcontroller", description: "Dual-core Wi-Fi & Bluetooth IoT boards", searchAliases: ["esp32", "wroom", "nodemcu-32", "esp-32", "esp32 devkit", "esp32 devkitc", "devkit"] },
    { name: "Arduino Boards", category: "microcontroller", description: "ATmega & CH340 based beginner development boards", searchAliases: ["arduino", "uno", "nano", "ch340"] },
    { name: "STM32 Dev Boards", category: "microcontroller", description: "ARM Cortex-M development boards", searchAliases: ["stm32", "blue pill", "black pill"] },
    { name: "ESP8266 Dev Boards", category: "microcontroller", description: "Low-cost single-core Wi-Fi boards", searchAliases: ["esp8266", "nodemcu", "d1 mini"] },
    { name: "Soil Moisture Sensors", category: "sensor", description: "Soil hydration sensing probes", searchAliases: ["soil sensor", "moisture sensor", "soil moisture", "capacitive soil", "capacitive soil moisture sensor", "soil moisture sensor"] },
    { name: "Ultrasonic Distance Sensors", category: "sensor", description: "Acoustic echo distance measurement modules", searchAliases: ["ultrasonic", "sonar", "hc-sr04"] },
    { name: "Temperature & Humidity Sensors", category: "sensor", description: "Environmental climate sensors", searchAliases: ["temp sensor", "dht11", "dht22", "bme280"] },
    { name: "Infrared Line Tracking Sensors", category: "sensor", description: "IR phototransistor reflective sensors", searchAliases: ["line sensor", "tcrt5000", "ir tracker"] },
    { name: "Relay Modules", category: "actuator", description: "Electromechanical relay switches for high-voltage switching", searchAliases: ["relay", "5v relay", "relay module", "switch", "5v relay module", "1-channel relay"] },
    { name: "Motor Driver Modules", category: "actuator", description: "H-Bridge motor control breakout boards", searchAliases: ["motor driver", "l298n", "l293d", "tb6612"] },
    { name: "BO Gear Motors", category: "actuator", description: "Battery operated yellow geared DC motors", searchAliases: ["bo motor", "gear motor", "robot motor", "yellow motor"] },
    { name: "Servo Motors", category: "actuator", description: "PWM positional servo motors", searchAliases: ["servo", "sg90", "mg996r", "micro servo"] },
    { name: "OLED & LCD Displays", category: "actuator", description: "Alphanumeric & graphical display modules", searchAliases: ["oled", "display", "lcd", "i2c display", "screen"] },
    { name: "Linear Voltage Regulators", category: "power", description: "LDO and linear fixed voltage regulators", searchAliases: ["regulator", "ams1117", "7805", "ldo"] },
    { name: "DC-DC Buck Converters", category: "power", description: "Step-down switching voltage regulators", searchAliases: ["buck converter", "step down", "lm2596"] },
    { name: "Lithium Battery Holders & Chargers", category: "power", description: "18650 cells, TP4056 chargers and holders", searchAliases: ["battery holder", "18650", "tp4056", "bms"] },
    { name: "Power Supplies & Adapters", category: "power", description: "AC-DC wall adapters and power supplies", searchAliases: ["adapter", "dc adapter", "power adapter", "power supply", "5v adapter", "5v 2a adapter", "5v 2a dc adapter"] },
    { name: "Water Pumps & Fluidics", category: "actuator", description: "Miniature submersible and diaphragm DC pumps", searchAliases: ["pump", "submersible pump", "water pump", "dc pump", "3-6v submersible pump", "submersible water pump"] },
    { name: "Tubing & Plumbing", category: "consumable", description: "Silicone and PVC fluid conduits and fittings", searchAliases: ["tubing", "pipe", "silicone tubing", "hose", "silicone tubing 6mm id", "6mm tubing"] },
    { name: "Resistor Kits & Packs", category: "passive", description: "Through-hole metal film resistors", searchAliases: ["resistor", "ohm", "resistor pack"] },
    { name: "Capacitor Assortment", category: "passive", description: "Electrolytic and ceramic capacitors", searchAliases: ["capacitor", "cap", "uf", "pf"] },
    { name: "LED Packs", category: "passive", description: "Standard 5mm through-hole LEDs", searchAliases: ["led", "leds", "light emitting diode"] },
    { name: "Breadboards & Jumpers", category: "consumable", description: "Solderless breadboards and DuPont wire ribbons", searchAliases: ["breadboard", "jumper wire", "jumpers", "dupont", "jumper wires male-male", "jumpers m-m", "jumper wires"] },
    { name: "Logic Level Shifters", category: "passive", description: "Bidirectional 3.3V to 5V logic level converters", searchAliases: ["level shifter", "logic level converter", "bss138", "txs0108e", "3.3v to 5v"] },
    { name: "Audio & Buzzers", category: "actuator", description: "Piezo buzzers and acoustic alert modules", searchAliases: ["buzzer", "piezo buzzer", "active buzzer", "piezo", "beeper"] },
    { name: "Motion & Presence Sensors", category: "sensor", description: "Passive infrared (PIR) motion detection modules", searchAliases: ["pir", "pir sensor", "motion sensor", "hc-sr501", "pir motion sensor"] },
    { name: "Potentiometers & Controls", category: "passive", description: "Rotary potentiometers and analog input knobs", searchAliases: ["potentiometer", "10k pot", "rotary pot", "knob"] },
  ];

  const insertedFamilies = await db.insert(componentFamily).values(familiesData).returning();
  console.log(`Inserted ${insertedFamilies.length} component families.`);
  const familyMap = new Map(insertedFamilies.map((f) => [f.name, f.id]));

  // 3. Seed 40 Variants
  const variantsData = [
    // ESP32 variants (ambiguity check)
    {
      familyId: familyMap.get("ESP32 Dev Boards")!,
      canonicalSlug: "esp32-wroom-32-30pin",
      displayName: "ESP32 DevKit (WROOM-32 30-pin)",
      mpn: "ESP32-D0WDQ6",
      manufacturer: "Espressif Systems",
      package: "module",
      specs: { logic_v: 3.3, supply_v: [3.0, 5.5], peak_current_ma: 240, regulator_max_ma: 500, pins: 30, interfaces: ["I2C", "SPI", "UART", "GPIO", "ADC"] },
      packSize: 1,
      unitLabel: "piece",
    },
    {
      familyId: familyMap.get("ESP32 Dev Boards")!,
      canonicalSlug: "esp32-devkitc-38pin",
      displayName: "ESP32 DevKitC (38-pin Expanded)",
      mpn: "ESP32-WROOM-32D-38",
      manufacturer: "Espressif Systems",
      package: "module",
      specs: { logic_v: 3.3, supply_v: [3.0, 5.5], peak_current_ma: 240, regulator_max_ma: 500, pins: 38, interfaces: ["I2C", "SPI", "UART", "GPIO", "ADC"] },
      packSize: 1,
      unitLabel: "piece",
    },
    {
      familyId: familyMap.get("ESP32 Dev Boards")!,
      canonicalSlug: "esp32-cam-ov2640",
      displayName: "ESP32-CAM with OV2640 Camera Module",
      mpn: "AI-THINKER-CAM",
      manufacturer: "Ai-Thinker",
      package: "module",
      specs: { logic_v: 3.3, supply_v: [4.5, 5.5], peak_current_ma: 310, interfaces: ["UART", "GPIO"] },
      packSize: 1,
      unitLabel: "piece",
    },

    // Arduino boards (Adversarial: Unbranded clone with NO formal MPN)
    {
      familyId: familyMap.get("Arduino Boards")!,
      canonicalSlug: "arduino-uno-r3-ch340",
      displayName: "Arduino Uno R3 (CH340G Clone)",
      mpn: null, // NO formal MPN!
      manufacturer: "Shenzhen Unbranded Clone",
      package: "DIP / module",
      specs: { logic_v: 5.0, supply_v: [7.0, 12.0], regulator_max_ma: 800, pins: 28, interfaces: ["I2C", "SPI", "UART", "GPIO", "ADC"] },
      packSize: 1,
      unitLabel: "piece",
    },
    {
      familyId: familyMap.get("Arduino Boards")!,
      canonicalSlug: "arduino-nano-v3-ch340",
      displayName: "Arduino Nano v3.0 (CH340G Clone)",
      mpn: null,
      manufacturer: "Shenzhen Unbranded Clone",
      package: "module",
      specs: { logic_v: 5.0, supply_v: [7.0, 12.0], regulator_max_ma: 500, pins: 30, interfaces: ["I2C", "SPI", "UART", "GPIO", "ADC"] },
      packSize: 1,
      unitLabel: "piece",
    },

    // STM32
    {
      familyId: familyMap.get("STM32 Dev Boards")!,
      canonicalSlug: "stm32-blue-pill-f103c8t6",
      displayName: "STM32 Blue Pill (STM32F103C8T6 Clone)",
      mpn: null,
      manufacturer: "Unbranded Clone",
      package: "module",
      specs: { logic_v: 3.3, supply_v: [3.0, 5.5], regulator_max_ma: 300, interfaces: ["I2C", "SPI", "UART", "GPIO", "ADC"] },
      packSize: 1,
      unitLabel: "piece",
    },

    // ESP8266
    {
      familyId: familyMap.get("ESP8266 Dev Boards")!,
      canonicalSlug: "nodemcu-esp8266-v3",
      displayName: "NodeMCU ESP8266 v3 (CH340)",
      mpn: "ESP-12E-MOD",
      manufacturer: "Ai-Thinker / Shenzhen Clone",
      package: "module",
      specs: { logic_v: 3.3, supply_v: [4.5, 9.0], regulator_max_ma: 500, interfaces: ["I2C", "SPI", "UART", "GPIO", "ADC"] },
      packSize: 1,
      unitLabel: "piece",
    },

    // Soil Moisture Sensors (Ambiguity: 3 variants)
    {
      familyId: familyMap.get("Soil Moisture Sensors")!,
      canonicalSlug: "soil-sensor-capacitive-v12",
      displayName: "Capacitive Soil Moisture Sensor v1.2",
      mpn: "CAP-SOIL-V1.2",
      manufacturer: "DIY More / Unbranded",
      package: "probe",
      specs: { logic_v: 3.3, supply_v: [3.3, 5.5], interfaces: ["ADC"] },
      packSize: 1,
      unitLabel: "piece",
    },
    {
      familyId: familyMap.get("Soil Moisture Sensors")!,
      canonicalSlug: "soil-sensor-resistive-fc28",
      displayName: "Resistive Soil Moisture Sensor FC-28",
      mpn: "FC-28",
      manufacturer: "Unbranded",
      package: "probe",
      specs: { logic_v: 5.0, supply_v: [3.3, 5.0], interfaces: ["ADC", "GPIO"] },
      packSize: 1,
      unitLabel: "piece",
    },
    {
      familyId: familyMap.get("Soil Moisture Sensors")!,
      canonicalSlug: "soil-sensor-capacitive-v20",
      displayName: "Capacitive Soil Moisture Sensor v2.0 (Waterproofed)",
      mpn: "CAP-SOIL-V2.0",
      manufacturer: "DFRobot Clone",
      package: "probe",
      specs: { logic_v: 3.3, supply_v: [3.3, 5.5], interfaces: ["ADC"] },
      packSize: 1,
      unitLabel: "piece",
    },

    // Ultrasonic
    {
      familyId: familyMap.get("Ultrasonic Distance Sensors")!,
      canonicalSlug: "ultrasonic-hcsr04",
      displayName: "HC-SR04 Ultrasonic Sensor Module",
      mpn: "HC-SR04",
      manufacturer: "ElecFreaks Clone",
      package: "module",
      specs: { logic_v: 5.0, supply_v: [4.5, 5.5], peak_current_ma: 15, interfaces: ["GPIO"] },
      packSize: 1,
      unitLabel: "piece",
    },
    {
      familyId: familyMap.get("Ultrasonic Distance Sensors")!,
      canonicalSlug: "ultrasonic-rcwl9610-3v3",
      displayName: "RCWL-9610 3.3V/5V Ultrasonic Sensor",
      mpn: "RCWL-9610",
      manufacturer: "RCWL",
      package: "module",
      specs: { logic_v: 3.3, supply_v: [3.0, 5.5], peak_current_ma: 5, interfaces: ["GPIO"] },
      packSize: 1,
      unitLabel: "piece",
    },

    // Environmental sensors
    {
      familyId: familyMap.get("Temperature & Humidity Sensors")!,
      canonicalSlug: "sensor-dht11",
      displayName: "DHT11 Temperature & Humidity Sensor",
      mpn: "DHT11",
      manufacturer: "Aosong",
      package: "module",
      specs: { logic_v: 3.3, supply_v: [3.3, 5.5], peak_current_ma: 2, interfaces: ["GPIO"] },
      packSize: 1,
      unitLabel: "piece",
    },
    {
      familyId: familyMap.get("Temperature & Humidity Sensors")!,
      canonicalSlug: "sensor-dht22-am2302",
      displayName: "DHT22 / AM2302 High-Accuracy Sensor",
      mpn: "AM2302",
      manufacturer: "Aosong",
      package: "module",
      specs: { logic_v: 3.3, supply_v: [3.3, 6.0], peak_current_ma: 2, interfaces: ["GPIO"] },
      packSize: 1,
      unitLabel: "piece",
    },
    {
      familyId: familyMap.get("Temperature & Humidity Sensors")!,
      canonicalSlug: "sensor-bme280-i2c",
      displayName: "BME280 Barometric Pressure & Temp/Humidity",
      mpn: "BME280",
      manufacturer: "Bosch Clone Module",
      package: "module",
      specs: { logic_v: 3.3, supply_v: [1.8, 3.6], peak_current_ma: 1, interfaces: ["I2C", "SPI"] },
      packSize: 1,
      unitLabel: "piece",
    },

    // Infrared Line Trackers
    {
      familyId: familyMap.get("Infrared Line Tracking Sensors")!,
      canonicalSlug: "sensor-tcrt5000-line",
      displayName: "TCRT5000 IR Line Tracking Module",
      mpn: "TCRT5000",
      manufacturer: "Vishay Clone",
      package: "module",
      specs: { logic_v: 3.3, supply_v: [3.3, 5.0], peak_current_ma: 10, interfaces: ["GPIO"] },
      packSize: 1,
      unitLabel: "piece",
    },

    // Relay Modules (Adversarial: 5V logic incompatible with 3.3V ESP32 without level shifter)
    {
      familyId: familyMap.get("Relay Modules")!,
      canonicalSlug: "relay-module-5v-1ch",
      displayName: "5V 1-Channel Relay Module (Optocoupler)",
      mpn: "SRD-05VDC-SL-C",
      manufacturer: "Songle Clone",
      package: "module",
      specs: { logic_v: 5.0, supply_v: [4.5, 5.5], peak_current_ma: 80, interfaces: ["GPIO"] },
      packSize: 1,
      unitLabel: "piece",
    },
    {
      familyId: familyMap.get("Relay Modules")!,
      canonicalSlug: "relay-module-5v-2ch",
      displayName: "5V 2-Channel Relay Module",
      mpn: "SRD-05VDC-2CH",
      manufacturer: "Songle Clone",
      package: "module",
      specs: { logic_v: 5.0, supply_v: [4.5, 5.5], peak_current_ma: 160, interfaces: ["GPIO"] },
      packSize: 1,
      unitLabel: "piece",
    },
    {
      familyId: familyMap.get("Relay Modules")!,
      canonicalSlug: "relay-module-3v3-1ch",
      displayName: "3.3V 1-Channel Relay Module (ESP32 Compatible)",
      mpn: "SRD-03VDC-SL-C",
      manufacturer: "Songle Clone",
      package: "module",
      specs: { logic_v: 3.3, supply_v: [3.0, 3.6], peak_current_ma: 60, interfaces: ["GPIO"] },
      packSize: 1,
      unitLabel: "piece",
    },
    {
      familyId: familyMap.get("Relay Modules")!,
      canonicalSlug: "relay-module-5v-4ch",
      displayName: "5V 4-Channel Relay Board",
      mpn: "SRD-05VDC-4CH",
      manufacturer: "Songle Clone",
      package: "module",
      specs: { logic_v: 5.0, supply_v: [4.5, 5.5], peak_current_ma: 320, interfaces: ["GPIO"] },
      packSize: 1,
      unitLabel: "piece",
    },

    // Motor Drivers
    {
      familyId: familyMap.get("Motor Driver Modules")!,
      canonicalSlug: "l298n-motor-driver",
      displayName: "L298N Dual H-Bridge Motor Driver Module",
      mpn: "L298N",
      manufacturer: "ST Clone Breakout",
      package: "module",
      specs: { logic_v: 5.0, supply_v: [5.0, 35.0], peak_current_ma: 2000, interfaces: ["GPIO"] },
      packSize: 1,
      unitLabel: "piece",
    },
    {
      familyId: familyMap.get("Motor Driver Modules")!,
      canonicalSlug: "l293d-motor-shield",
      displayName: "L293D Motor Drive Shield for Arduino",
      mpn: "L293D",
      manufacturer: "Unbranded Shield",
      package: "shield",
      specs: { logic_v: 5.0, supply_v: [4.5, 25.0], peak_current_ma: 1200, interfaces: ["GPIO"] },
      packSize: 1,
      unitLabel: "piece",
    },
    {
      familyId: familyMap.get("Motor Driver Modules")!,
      canonicalSlug: "tb6612fng-motor-driver",
      displayName: "TB6612FNG Dual Motor Driver (High Efficiency)",
      mpn: "TB6612FNG",
      manufacturer: "Toshiba Clone Breakout",
      package: "module",
      specs: { logic_v: 3.3, supply_v: [4.5, 13.5], peak_current_ma: 1200, interfaces: ["GPIO"] },
      packSize: 1,
      unitLabel: "piece",
    },

    // Motors
    {
      familyId: familyMap.get("BO Gear Motors")!,
      canonicalSlug: "bo-motor-300rpm",
      displayName: "Dual Shaft BO Motor 300RPM with Rubber Wheel",
      mpn: null,
      manufacturer: "Shenzhen Generic",
      package: "motor",
      specs: { supply_v: [3.0, 6.0], peak_current_ma: 400 },
      packSize: 1,
      unitLabel: "piece",
    },
    {
      familyId: familyMap.get("BO Gear Motors")!,
      canonicalSlug: "stepper-motor-28byj48",
      displayName: "28BYJ-48 Stepper Motor with ULN2003 Driver",
      mpn: "28BYJ-48",
      manufacturer: "Unbranded",
      package: "motor + board",
      specs: { logic_v: 5.0, supply_v: [5.0, 5.0], peak_current_ma: 300, interfaces: ["GPIO"] },
      packSize: 1,
      unitLabel: "set",
    },

    // Servos
    {
      familyId: familyMap.get("Servo Motors")!,
      canonicalSlug: "servo-sg90-micro",
      displayName: "TowerPro SG90 9g Micro Servo (Clone)",
      mpn: "SG90",
      manufacturer: "TowerPro Clone",
      package: "servo",
      specs: { logic_v: 5.0, supply_v: [4.8, 6.0], peak_current_ma: 650, interfaces: ["GPIO"] },
      packSize: 1,
      unitLabel: "piece",
    },
    {
      familyId: familyMap.get("Servo Motors")!,
      canonicalSlug: "servo-mg996r-metal",
      displayName: "MG996R High Torque Metal Gear Servo",
      mpn: "MG996R",
      manufacturer: "TowerPro Clone",
      package: "servo",
      specs: { logic_v: 5.0, supply_v: [4.8, 7.2], peak_current_ma: 1400, interfaces: ["GPIO"] },
      packSize: 1,
      unitLabel: "piece",
    },

    // Displays
    {
      familyId: familyMap.get("OLED & LCD Displays")!,
      canonicalSlug: "oled-096-i2c",
      displayName: "0.96 inch I2C OLED Display (128x64)",
      mpn: "SSD1306-096",
      manufacturer: "Solomon Systech Clone",
      package: "module",
      specs: { logic_v: 3.3, supply_v: [3.3, 5.0], interfaces: ["I2C"] },
      packSize: 1,
      unitLabel: "piece",
    },
    {
      familyId: familyMap.get("OLED & LCD Displays")!,
      canonicalSlug: "lcd-1602-i2c",
      displayName: "16x2 Character LCD with I2C Backpack",
      mpn: "HD44780-PCF8574",
      manufacturer: "Unbranded",
      package: "module",
      specs: { logic_v: 5.0, supply_v: [4.5, 5.5], interfaces: ["I2C"] },
      packSize: 1,
      unitLabel: "piece",
    },
    {
      familyId: familyMap.get("OLED & LCD Displays")!,
      canonicalSlug: "tft-18-spi-128x160",
      displayName: "1.8 inch Color TFT SPI Display (ST7735)",
      mpn: "ST7735-18",
      manufacturer: "Sitronix Clone",
      package: "module",
      specs: { logic_v: 3.3, supply_v: [3.3, 5.0], interfaces: ["SPI"] },
      packSize: 1,
      unitLabel: "piece",
    },

    // Regulators & Buck
    {
      familyId: familyMap.get("Linear Voltage Regulators")!,
      canonicalSlug: "regulator-ams1117-3v3",
      displayName: "AMS1117 3.3V Step-Down Power Breakout",
      mpn: "AMS1117-3.3",
      manufacturer: "Advanced Monolithic Systems Clone",
      package: "module",
      specs: { output_v: 3.3, regulator_max_ma: 800 },
      packSize: 1,
      unitLabel: "piece",
    },
    {
      familyId: familyMap.get("DC-DC Buck Converters")!,
      canonicalSlug: "buck-lm2596-dc-dc",
      displayName: "LM2596 Step-Down DC-DC Converter Module",
      mpn: "LM2596S",
      manufacturer: "TI Clone Module",
      package: "module",
      specs: { output_v: 5.0, regulator_max_ma: 3000 },
      packSize: 1,
      unitLabel: "piece",
    },

    // Power & Battery
    {
      familyId: familyMap.get("Lithium Battery Holders & Chargers")!,
      canonicalSlug: "battery-holder-18650-2s",
      displayName: "2x 18650 Battery Holder with On/Off Switch",
      mpn: null,
      manufacturer: "Generic",
      package: "holder",
      specs: { output_v: 7.4, regulator_max_ma: 4000 },
      packSize: 1,
      unitLabel: "piece",
    },
    {
      familyId: familyMap.get("Lithium Battery Holders & Chargers")!,
      canonicalSlug: "tp4056-charger-type-c",
      displayName: "TP4056 1A Li-Ion Battery Charger (Type-C)",
      mpn: "TP4056",
      manufacturer: "NanJing Top Power Clone",
      package: "module",
      specs: { output_v: 4.2, regulator_max_ma: 1000 },
      packSize: 1,
      unitLabel: "piece",
    },

    // Passives (with packSize > 1)
    {
      familyId: familyMap.get("Resistor Kits & Packs")!,
      canonicalSlug: "resistor-220-1-4w-20pk",
      displayName: "220 Ohm 1/4W Resistors (pack of 20)",
      mpn: null,
      manufacturer: "Generic Carbon Film",
      package: "axial",
      specs: { resistance_ohm: 220, power_w: 0.25 },
      packSize: 20, // Pack size 20
      unitLabel: "pack of 20",
    },
    {
      familyId: familyMap.get("Resistor Kits & Packs")!,
      canonicalSlug: "resistor-10k-1-4w-20pk",
      displayName: "10k Ohm 1/4W Resistors (pack of 20)",
      mpn: null,
      manufacturer: "Generic Carbon Film",
      package: "axial",
      specs: { resistance_ohm: 10000, power_w: 0.25 },
      packSize: 20,
      unitLabel: "pack of 20",
    },
    {
      familyId: familyMap.get("Capacitor Assortment")!,
      canonicalSlug: "capacitor-100uf-electrolytic-10pk",
      displayName: "100uF 25V Electrolytic Capacitors (pack of 10)",
      mpn: null,
      manufacturer: "Generic",
      package: "radial",
      specs: { capacitance_uf: 100, voltage_v: 25 },
      packSize: 10,
      unitLabel: "pack of 10",
    },
    {
      familyId: familyMap.get("LED Packs")!,
      canonicalSlug: "led-5mm-red-10pk",
      displayName: "5mm Red Diffused LEDs (pack of 10)",
      mpn: null,
      manufacturer: "Generic",
      package: "radial-5mm",
      specs: { color: "red", forward_v: 2.0, forward_ma: 20 },
      packSize: 10, // Pack size 10
      unitLabel: "pack of 10",
    },
    {
      familyId: familyMap.get("Breadboards & Jumpers")!,
      canonicalSlug: "jumper-wires-mf-40",
      displayName: "Male to Female Jumper Wires 20cm (pack of 40)",
      mpn: null,
      manufacturer: "Generic DuPont",
      package: "ribbon",
      specs: { pins: 40, length_cm: 20 },
      packSize: 40, // Pack size 40
      unitLabel: "pack of 40",
    },
    {
      familyId: familyMap.get("Breadboards & Jumpers")!,
      canonicalSlug: "jumper-wires-mm-40",
      displayName: "Male to Male Jumper Wires 20cm (pack of 40)",
      mpn: null,
      manufacturer: "Generic DuPont",
      package: "ribbon",
      specs: { pins: 40, length_cm: 20 },
      packSize: 40,
      unitLabel: "pack of 40",
    },
    {
      familyId: familyMap.get("Breadboards & Jumpers")!,
      canonicalSlug: "breadboard-830",
      displayName: "830-Point Solderless Breadboard (MB-102)",
      mpn: "MB-102",
      manufacturer: "Generic",
      package: "breadboard",
      specs: { tie_points: 830 },
      packSize: 1,
      unitLabel: "piece",
    },
    // Fluidics & Power for Canonical 7-line BOM
    {
      familyId: familyMap.get("Water Pumps & Fluidics")!,
      canonicalSlug: "pump-submersible-3-6v",
      displayName: "3-6V Mini Submersible Water Pump",
      mpn: "JT-DC3W",
      manufacturer: "Generic",
      package: "pump",
      specs: { supply_v: [3.0, 6.0], peak_current_ma: 200, package: "pump" },
      packSize: 1,
      unitLabel: "piece",
    },
    {
      familyId: familyMap.get("Tubing & Plumbing")!,
      canonicalSlug: "silicone-tubing-6mm-id",
      displayName: "Silicone Tubing 6mm ID (Food Grade)",
      mpn: null,
      manufacturer: "Generic",
      package: "tubing",
      specs: { inner_diameter_mm: 6, outer_diameter_mm: 8, package: "tubing" },
      packSize: 1,
      unitLabel: "metre",
    },
    {
      familyId: familyMap.get("Power Supplies & Adapters")!,
      canonicalSlug: "power-adapter-5v2a-dc",
      displayName: "5V 2A DC Power Adapter (5.5/2.1mm)",
      mpn: "WA-5V2A",
      manufacturer: "Generic",
      package: "adapter",
      specs: { output_v: 5.0, regulator_max_ma: 2000, package: "adapter" },
      packSize: 1,
      unitLabel: "piece",
    },
    {
      familyId: familyMap.get("Logic Level Shifters")!,
      canonicalSlug: "level-shifter-4ch-bss138",
      displayName: "4-Channel Bidirectional Logic Level Shifter (3.3V–5V)",
      mpn: "BSS138-4CH",
      manufacturer: "Generic",
      package: "module",
      specs: { interfaces: ["I2C", "GPIO"] },
      packSize: 1,
      unitLabel: "piece",
    },
    {
      familyId: familyMap.get("Power Supplies & Adapters")!,
      canonicalSlug: "power-adapter-9v1a-dc",
      displayName: "9V 1A DC Power Adapter (5.5/2.1mm Arduino Barrel)",
      mpn: "WA-9V1A",
      manufacturer: "Generic",
      package: "adapter",
      specs: { output_v: 9.0, regulator_max_ma: 1000, package: "adapter" },
      packSize: 1,
      unitLabel: "piece",
    },
    {
      familyId: familyMap.get("Audio & Buzzers")!,
      canonicalSlug: "buzzer-active-5v",
      displayName: "Active Piezo Buzzer Module (5V)",
      mpn: "KY-012-BZ",
      manufacturer: "Generic",
      package: "module",
      specs: { logic_v: 5.0, supply_v: [3.3, 5.5], peak_current_ma: 30, interfaces: ["GPIO"] },
      packSize: 1,
      unitLabel: "piece",
    },
    {
      familyId: familyMap.get("Motion & Presence Sensors")!,
      canonicalSlug: "sensor-pir-hcsr501",
      displayName: "HC-SR501 PIR Motion Sensor Module",
      mpn: "HC-SR501",
      manufacturer: "Generic",
      package: "module",
      specs: { logic_v: 3.3, supply_v: [4.5, 20.0], peak_current_ma: 65, interfaces: ["GPIO"] },
      packSize: 1,
      unitLabel: "piece",
    },
    {
      familyId: familyMap.get("Potentiometers & Controls")!,
      canonicalSlug: "potentiometer-10k-linear",
      displayName: "10k Ohm Linear Rotary Potentiometer (with Knob)",
      mpn: "WH148-10K",
      manufacturer: "Generic",
      package: "through-hole",
      specs: { resistance_ohm: 10000, interfaces: ["ADC"] },
      packSize: 1,
      unitLabel: "piece",
    },
  ];

  const insertedVariants = await db.insert(componentVariant).values(variantsData).returning();
  console.log(`Inserted ${insertedVariants.length} component variants.`);
  const variantMap = new Map(insertedVariants.map((v) => [v.canonicalSlug, v.id]));

  // 4. Substitution Edges
  const subEdgesData = [
    {
      fromVariantId: variantMap.get("esp32-wroom-32-30pin")!,
      toVariantId: variantMap.get("esp32-devkitc-38pin")!,
      relationType: "equivalent",
      specDelta: { note: "38-pin version has 8 extra GPIO break-outs; wider breadboard footprint." },
      note: "Fully compatible ESP32 board, slightly wider on standard breadboard.",
      confidence: "0.950",
    },
    {
      fromVariantId: variantMap.get("soil-sensor-capacitive-v12")!,
      toVariantId: variantMap.get("soil-sensor-capacitive-v20")!,
      relationType: "upgrade",
      specDelta: { note: "v2.0 adds conformal coating along probe edges for longer durability." },
      note: "Drop-in capacitive replacement with better moisture seal.",
      confidence: "0.980",
    },
    {
      fromVariantId: variantMap.get("soil-sensor-capacitive-v12")!,
      toVariantId: variantMap.get("soil-sensor-resistive-fc28")!,
      relationType: "downgrade",
      specDelta: { note: "Resistive probes corrode in wet soil within 2-4 weeks; outputs 5V logic." },
      note: "Cheaper emergency substitute, will corrode over extended lab projects.",
      confidence: "0.750",
    },
    {
      fromVariantId: variantMap.get("relay-module-5v-1ch")!,
      toVariantId: variantMap.get("relay-module-3v3-1ch")!,
      relationType: "equivalent",
      specDelta: { note: "Direct 3.3V coil trigger, safe for direct ESP32 GPIO connection." },
      note: "Directly compatible with 3.3V microcontrollers without level shifter.",
      confidence: "0.950",
    },
  ];
  await db.insert(substitutionEdge).values(subEdgesData);

  // 5. Seed ~100 Price Observations (Adversarial Data Included!)
  const now = new Date();
  const daysAgo = (d: number) => new Date(now.getTime() - d * 24 * 60 * 60 * 1000);

  const observationsToInsert: Array<{
    variantSlug: string;
    shopName: string;
    pricePaisa: number;
    stockStatus: "in_stock" | "low" | "out" | "unknown";
    quantity?: number | null;
    observedAt: Date;
    source: "audit" | "bill" | "student" | "shop_whatsapp" | "shop_portal" | "import";
    note?: string;
  }> = [];

  // Adversarial 1: ESP32 at Om Electronics -> STALE price (₹220, 52 days old audit)
  observationsToInsert.push({
    variantSlug: "esp32-wroom-32-30pin",
    shopName: "Om Electronics",
    pricePaisa: 22000,
    stockStatus: "in_stock",
    observedAt: daysAgo(52), // STALE (>45 days)
    source: "audit",
    note: "Audited 52 days ago; price may have risen.",
  });

  // Adversarial 2: ESP32 at SP Road Robotics -> FRESH price (₹310, today)
  observationsToInsert.push({
    variantSlug: "esp32-wroom-32-30pin",
    shopName: "SP Road Robotics & Kits",
    pricePaisa: 31000,
    stockStatus: "in_stock",
    observedAt: daysAgo(0.5),
    source: "audit",
    note: "Confirmed in person today.",
  });

  // Adversarial 3: ESP32 at Silicon Components -> OUT OF STOCK!
  observationsToInsert.push({
    variantSlug: "esp32-wroom-32-30pin",
    shopName: "Silicon Components Centre",
    pricePaisa: 24000,
    stockStatus: "out",
    observedAt: daysAgo(2),
    source: "shop_whatsapp",
    note: "Shopkeeper reported stockout until next Shenzhen consignment.",
  });

  // Adversarial 4: ESP32 at Bangalore Circuit House -> 2 reports with price variance
  observationsToInsert.push(
    {
      variantSlug: "esp32-wroom-32-30pin",
      shopName: "Bangalore Circuit House",
      pricePaisa: 26000,
      stockStatus: "in_stock",
      observedAt: daysAgo(3),
      source: "student",
      note: "Student bill photo.",
    },
    {
      variantSlug: "esp32-wroom-32-30pin",
      shopName: "Bangalore Circuit House",
      pricePaisa: 28000,
      stockStatus: "in_stock",
      observedAt: daysAgo(5),
      source: "bill",
    }
  );

  // Distribute prices across remaining variants and shops
  const allShops = insertedShops;
  const allVariants = insertedVariants;

  // Base prices in rupees for realistic SP Road rates
  const basePriceMap: Record<string, number> = {
    "esp32-wroom-32-30pin": 270,
    "esp32-devkitc-38pin": 290,
    "esp32-cam-ov2640": 480,
    "arduino-uno-r3-ch340": 380,
    "arduino-nano-v3-ch340": 210,
    "stm32-blue-pill-f103c8t6": 190,
    "nodemcu-esp8266-v3": 180,
    "soil-sensor-capacitive-v12": 85,
    "soil-sensor-resistive-fc28": 45,
    "soil-sensor-capacitive-v20": 130,
    "ultrasonic-hcsr04": 75,
    "ultrasonic-rcwl9610-3v3": 110,
    "sensor-dht11": 65,
    "sensor-dht22-am2302": 240,
    "sensor-bme280-i2c": 280,
    "sensor-tcrt5000-line": 35,
    "relay-module-5v-1ch": 55,
    "relay-module-5v-2ch": 95,
    "relay-module-3v3-1ch": 80,
    "relay-module-5v-4ch": 170,
    "l298n-motor-driver": 130,
    "l293d-motor-shield": 140,
    "tb6612fng-motor-driver": 160,
    "bo-motor-300rpm": 60,
    "stepper-motor-28byj48": 150,
    "servo-sg90-micro": 80,
    "servo-mg996r-metal": 340,
    "oled-096-i2c": 190,
    "lcd-1602-i2c": 160,
    "tft-18-spi-128x160": 320,
    "regulator-ams1117-3v3": 25,
    "buck-lm2596-dc-dc": 70,
    "battery-holder-18650-2s": 50,
    "tp4056-charger-type-c": 35,
    "resistor-220-1-4w-20pk": 25,
    "resistor-10k-1-4w-20pk": 25,
    "capacitor-100uf-electrolytic-10pk": 30,
    "led-5mm-red-10pk": 20,
    "jumper-wires-mf-40": 60,
    "jumper-wires-mm-40": 60,
    "breadboard-830": 110,
    "pump-submersible-3-6v": 160,
    "silicone-tubing-6mm-id": 45,
    "power-adapter-5v2a-dc": 135,
    "level-shifter-4ch-bss138": 35,
    "power-adapter-9v1a-dc": 150,
    "buzzer-active-5v": 25,
    "sensor-pir-hcsr501": 75,
    "potentiometer-10k-linear": 25,
  };

  // Populate full catalog coverage across SP Road + all 4 Bengaluru regional corridors
  const familyCategoryById = new Map(insertedFamilies.map((f) => [f.id, f.category]));

  function focusTagsForVariant(slug: string, familyId: string): string[] {
    if (slug.startsWith("relay-")) return ["relays", "power", "modules", "robotics", "iot", "passives"];
    if (slug.startsWith("oled-") || slug.startsWith("lcd-") || slug.startsWith("tft-")) {
      return ["displays", "modules", "microcontrollers", "robotics"];
    }
    if (slug.startsWith("silicone-tubing-")) return ["cables", "robotics", "motors", "passives", "modules"];
    if (slug.startsWith("pump-")) return ["robotics", "motors", "power", "modules"];
    if (slug.startsWith("level-shifter-")) return ["semiconductors", "ics", "passives", "microcontrollers", "modules"];

    const famCat = familyCategoryById.get(familyId) ?? "";
    switch (famCat) {
      case "microcontroller":
        return ["microcontrollers", "dev boards", "iot", "clones", "semiconductors", "ics", "robotics", "modules"];
      case "sensor":
        return ["sensors", "iot", "modules", "bargain", "robotics"];
      case "actuator":
        return ["robotics", "motors", "modules", "relays", "power"];
      case "power":
        return ["power", "batteries", "semiconductors", "passives", "tools", "cables"];
      case "passive":
        return ["passives", "semiconductors", "ics", "diodes", "tools", "clones"];
      case "consumable":
        return ["cables", "passives", "robotics", "microcontrollers", "tools", "modules"];
      default:
        return ["passives", "modules", "robotics"];
    }
  }

  function hashString(input: string): number {
    let h = 2166136261;
    for (let i = 0; i < input.length; i++) {
      h ^= input.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  const clusters = ["sp-road", "south-west", "south-east", "north", "east"] as const;
  const spRoadSources: Array<"audit" | "bill" | "student" | "shop_whatsapp"> = [
    "audit",
    "bill",
    "student",
    "shop_whatsapp",
  ];
  const regionalSources: Array<"audit" | "shop_portal" | "bill" | "student"> = [
    "audit",
    "shop_portal",
    "bill",
    "student",
  ];

  // Ensure Om Electronics stocks all 7 canonical items first so Fastest plan achieves full coverage
  const canonicalSlugs = [
    "esp32-wroom-32-30pin",
    "soil-sensor-capacitive-v12",
    "relay-module-5v-1ch",
    "pump-submersible-3-6v",
    "silicone-tubing-6mm-id",
    "jumper-wires-mm-40",
    "power-adapter-5v2a-dc",
  ];

  for (const cSlug of canonicalSlugs) {
    if (
      !observationsToInsert.some(
        (o) => o.variantSlug === cSlug && o.shopName === "Om Electronics"
      )
    ) {
      const baseP = basePriceMap[cSlug] || 100;
      observationsToInsert.push({
        variantSlug: cSlug,
        shopName: "Om Electronics",
        pricePaisa: baseP * 100,
        stockStatus: "in_stock",
        observedAt: daysAgo(3),
        source: "audit",
      });
    }
  }

  const hasObservation = (variantSlug: string, shopName: string) =>
    observationsToInsert.some(
      (o) => o.variantSlug === variantSlug && o.shopName === shopName
    );

  for (const v of allVariants) {
    const baseP = basePriceMap[v.canonicalSlug] || 100;
    const focusTags = new Set(focusTagsForVariant(v.canonicalSlug, v.familyId));

    for (const clusterId of clusters) {
      const clusterShops = allShops.filter((s) => s.clusterId === clusterId);
      // Score each shop in the cluster by focus overlap + deterministic tie-breaker
      const ranked = clusterShops
        .map((s) => {
          const overlap = (s.categoryFocus ?? []).filter((tag) => focusTags.has(tag)).length;
          const tie = hashString(`${clusterId}:${v.canonicalSlug}:${s.name}`);
          return { shop: s, overlap, tie };
        })
        .sort((a, b) => (b.overlap !== a.overlap ? b.overlap - a.overlap : a.tie - b.tie));

      // SP Road keeps deeper multi-stall coverage (4-5 stalls); each regional corridor stocks 2-3 shops per variant
      const targetCount =
        clusterId === "sp-road"
          ? Math.min(clusterShops.length, 4 + (hashString(v.canonicalSlug) % 2))
          : Math.min(clusterShops.length, 2 + (hashString(`${clusterId}:${v.canonicalSlug}`) % 2));

      let assignedInCluster = ranked.filter((r) => hasObservation(v.canonicalSlug, r.shop.name)).length;

      for (let i = 0; i < ranked.length && assignedInCluster < targetCount; i++) {
        const targetShop = ranked[i].shop;
        if (hasObservation(v.canonicalSlug, targetShop.name)) {
          continue;
        }

        const h = hashString(`${v.canonicalSlug}::${targetShop.name}`);
        // SP Road: -6% to +6% competitive baseline; Regional corridors: +0% to +18% convenience variance
        const variancePct =
          clusterId === "sp-road" ? (h % 13) - 6 : h % 19;
        const priceRupees = Math.max(5, Math.round(baseP * (1 + variancePct / 100)));
        const ageDays = 1 + (h % 14);
        // Ensure at least the first assigned non-adversarial shop in each cluster is in_stock
        const stockStatus: "in_stock" | "low" =
          assignedInCluster > 0 && h % 7 === 0 ? "low" : "in_stock";
        const source =
          clusterId === "sp-road"
            ? spRoadSources[h % spRoadSources.length]
            : regionalSources[h % regionalSources.length];

        observationsToInsert.push({
          variantSlug: v.canonicalSlug,
          shopName: targetShop.name,
          pricePaisa: priceRupees * 100,
          stockStatus,
          observedAt: daysAgo(ageDays),
          source,
        });

        // Add a secondary older price report for ~25% of listings to create realistic confidence variation
        if (h % 4 === 0) {
          const olderVariance = clusterId === "sp-road" ? ((h >> 3) % 11) - 5 : ((h >> 3) % 15);
          observationsToInsert.push({
            variantSlug: v.canonicalSlug,
            shopName: targetShop.name,
            pricePaisa: Math.max(5, Math.round(baseP * (1 + olderVariance / 100))) * 100,
            stockStatus: "in_stock",
            observedAt: daysAgo(ageDays + 5 + (h % 7)),
            source: "student",
          });
        }

        assignedInCluster++;
      }
    }
  }

  // Insert observations
  const dbObservations = observationsToInsert.map((o) => ({
    variantId: variantMap.get(o.variantSlug)!,
    shopId: shopMap.get(o.shopName)!,
    pricePaisa: o.pricePaisa,
    stockStatus: o.stockStatus,
    observedAt: o.observedAt,
    source: o.source,
    note: o.note,
  }));

  const insertedObs = await db.insert(priceObservation).values(dbObservations).returning();
  console.log(`Inserted ${insertedObs.length} price observations.`);

  // 6. Derive current shop listings from observations using calculateConfidence
  const listingsMap = new Map<string, typeof dbObservations>();
  for (const obs of dbObservations) {
    const key = `${obs.shopId}__${obs.variantId}`;
    if (!listingsMap.has(key)) {
      listingsMap.set(key, []);
    }
    listingsMap.get(key)!.push(obs);
  }

  const listingsToInsert: Array<typeof shopListing.$inferInsert> = [];

  for (const [key, obsGroup] of listingsMap.entries()) {
    const [shopId, variantId] = key.split("__");
    const variant = allVariants.find((v) => v.id === variantId)!;
    const shopItem = allShops.find((s) => s.id === shopId)!;

    // Latest observation determines stock and current price
    obsGroup.sort((a, b) => b.observedAt.getTime() - a.observedAt.getTime());
    const latest = obsGroup[0];

    const confResult = calculateConfidence(
      obsGroup.map((o) => ({
        pricePaisa: o.pricePaisa,
        stockStatus: o.stockStatus as any,
        observedAt: o.observedAt,
        source: o.source as any,
      })),
      now
    );

    listingsToInsert.push({
      shopId,
      variantId,
      shopItemName: `${variant.displayName} (${shopItem.name})`,
      pricePaisa: latest.pricePaisa,
      stockStatus: latest.stockStatus,
      lastVerifiedAt: latest.observedAt,
      source: latest.source,
      confidence: confResult.confidence.toString(),
      notes: confResult.isStale ? "STALE_DATA: Last audit > 45 days ago" : null,
    });
  }

  await db.insert(shopListing).values(listingsToInsert);
  console.log(`Derived & inserted ${listingsToInsert.length} active shop listings.`);

  // Verify zero unstocked catalog variants
  const stockedCountByVariant = new Map<string, number>();
  for (const listing of listingsToInsert) {
    if (listing.stockStatus === "in_stock" || listing.stockStatus === "low") {
      stockedCountByVariant.set(
        listing.variantId,
        (stockedCountByVariant.get(listing.variantId) ?? 0) + 1
      );
    }
  }
  const unstockedVariants = allVariants.filter(
    (v) => (stockedCountByVariant.get(v.id) ?? 0) === 0
  );
  if (unstockedVariants.length > 0) {
    throw new Error(
      `Seed invariant violated: ${unstockedVariants.length} variants have 0 in-stock/low listings (${unstockedVariants
        .map((v) => v.canonicalSlug)
        .join(", ")})`
    );
  }
  console.log(
    `Verified 100% catalog stock coverage: ${allVariants.length}/${allVariants.length} variants have in-stock/low listings (0 unstocked).`
  );
  console.log("Seeding completed successfully!");
  process.exit(0);
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
