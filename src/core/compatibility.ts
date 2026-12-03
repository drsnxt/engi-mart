import { CompatibilityViolation, ComponentSpecs } from "./types";

export type ComponentRole = "mcu" | "power" | "peripheral";

export interface ComponentWithSpecs {
  id: string;
  name: string;
  specs: ComponentSpecs;
  role?: ComponentRole;
}

function isLevelShifter(comp: ComponentWithSpecs): boolean {
  return (
    comp.specs.bridges_logic === true ||
    /level shifter|logic level converter|bss138|txs0108/i.test(comp.name) ||
    comp.id.includes("level-shifter")
  );
}

function isAdcOnlyPeripheral(comp: ComponentWithSpecs): boolean {
  const ifaces = comp.specs.interfaces;
  if (!ifaces || ifaces.length === 0) return false;
  return ifaces.every((iface) => iface.toUpperCase() === "ADC");
}

/**
 * Classifies a component into MCU, power supply/regulator, or peripheral load
 * using explicit family role first and structural specs fallback for unit tests.
 */
export function classifyComponentRole(comp: ComponentWithSpecs): ComponentRole {
  if (comp.role) return comp.role;
  if (comp.specs.output_v !== undefined) return "power";
  const ifaces = comp.specs.interfaces ?? [];
  const digitalBusCount = ["I2C", "SPI", "UART"].filter((b) => ifaces.includes(b)).length;
  if (
    comp.specs.pins !== undefined ||
    comp.specs.regulator_max_ma !== undefined ||
    digitalBusCount >= 2
  ) {
    return "mcu";
  }
  return "peripheral";
}

function getSupplyBounds(supplyV: [number, number] | number): [number, number] {
  if (Array.isArray(supplyV)) return supplyV;
  return [supplyV * 0.9, supplyV * 1.1];
}

export function checkLogicLevelCompatibility(
  compA: ComponentWithSpecs,
  compB: ComponentWithSpecs
): CompatibilityViolation | null {
  const logicA = compA.specs.logic_v;
  const logicB = compB.specs.logic_v;

  if (logicA === undefined || logicB === undefined) {
    return null;
  }

  const delta = Math.abs(logicA - logicB);
  if (delta <= 0.4) {
    return null;
  }

  // Check if analog-only ADC peripheral (0-3.3V analog sensor output reads safely on 5V ADC without digital shifter)
  if (
    (logicA === 5.0 && logicB === 3.3 && isAdcOnlyPeripheral(compB)) ||
    (logicB === 5.0 && logicA === 3.3 && isAdcOnlyPeripheral(compA))
  ) {
    return null;
  }

  // Check if 5V tolerant
  if (
    (logicA === 3.3 && logicB === 5.0 && compA.specs.input_5v_tolerant) ||
    (logicB === 3.3 && logicA === 5.0 && compB.specs.input_5v_tolerant)
  ) {
    return {
      rule: "LogicLevelRule",
      severity: "info",
      message: `${compA.name} (${logicA}V) and ${compB.name} (${logicB}V) have different logic levels, but input is 5V-tolerant.`,
      componentA: compA.name,
      componentB: compB.name,
    };
  }

  const severity = delta > 0.8 ? "error" : "warning";
  const remedy =
    delta > 0.8
      ? "Use a bidirectional logic level shifter (e.g. 4-channel TXS0108E / BSS138) or transistor buffer."
      : "Verify input threshold voltages (Vih / Vil) before direct connection.";

  return {
    rule: "LogicLevelRule",
    severity,
    message: `Logic level mismatch between ${compA.name} (${logicA}V) and ${compB.name} (${logicB}V). Direct connection may fail or cause damage.`,
    remedy,
    componentA: compA.name,
    componentB: compB.name,
  };
}

export function checkVoltageRange(
  source: ComponentWithSpecs,
  load: ComponentWithSpecs
): CompatibilityViolation | null {
  const outV = source.specs.output_v;
  const supplyV = load.specs.supply_v;

  if (outV === undefined || supplyV === undefined) {
    return null;
  }

  const [minV, maxV] = getSupplyBounds(supplyV);

  if (outV < minV || outV > maxV) {
    return {
      rule: "VoltageRangeRule",
      severity: "error",
      message: `${source.name} supplies ${outV}V, but ${load.name} requires ${minV}V–${maxV}V supply voltage.`,
      remedy: `Add a DC-DC buck/boost regulator or LDO (e.g. AMS1117 or LM2596) matching the required voltage.`,
      componentA: source.name,
      componentB: load.name,
    };
  }

  return null;
}

export function checkBusMatch(
  compA: ComponentWithSpecs,
  compB: ComponentWithSpecs
): CompatibilityViolation | null {
  const ifacesA = compA.specs.interfaces;
  const ifacesB = compB.specs.interfaces;

  if (!ifacesA || !ifacesB || ifacesA.length === 0 || ifacesB.length === 0) {
    return null;
  }

  const common = ifacesA.filter((i) => ifacesB.includes(i));
  if (common.length === 0) {
    return {
      rule: "BusMatchRule",
      severity: "warning",
      message: `No common communication interface between ${compA.name} (${ifacesA.join(", ")}) and ${compB.name} (${ifacesB.join(", ")}).`,
      remedy: "Confirm that both components can communicate over a shared protocol or GPIO bit-banging.",
      componentA: compA.name,
      componentB: compB.name,
    };
  }

  return null;
}

export function checkPowerBudget(
  source: ComponentWithSpecs,
  loads: ComponentWithSpecs[]
): CompatibilityViolation | null {
  const maxRegulatorMa = source.specs.regulator_max_ma;
  if (!maxRegulatorMa) {
    return null;
  }

  let totalPeakMa = 0;
  for (const load of loads) {
    totalPeakMa += load.specs.peak_current_ma || 0;
  }

  if (totalPeakMa > maxRegulatorMa) {
    const severity = totalPeakMa > maxRegulatorMa * 1.25 ? "error" : "warning";
    return {
      rule: "PowerBudgetRule",
      severity,
      message: `Combined peak load current (${totalPeakMa}mA) exceeds ${source.name}'s onboard regulator limit (${maxRegulatorMa}mA).`,
      remedy: "Provide external dedicated power supply for power-hungry peripherals (servos, relays, wireless modules).",
      componentA: source.name,
      componentB: `${loads.length} peripherals`,
    };
  }

  return null;
}

export function evaluateCompatibility(components: ComponentWithSpecs[]): CompatibilityViolation[] {
  const violations: CompatibilityViolation[] = [];
  const shifterPresent = components.some(isLevelShifter);

  const mcus = components.filter((c) => classifyComponentRole(c) === "mcu");
  const powerSources = components.filter((c) => classifyComponentRole(c) === "power");
  const peripherals = components.filter(
    (c) => classifyComponentRole(c) === "peripheral" && !isLevelShifter(c)
  );

  // 1. Signal logic level & bus interface checks: ONLY MCU <-> Peripheral (and MCU <-> MCU)
  if (mcus.length > 0) {
    for (let i = 0; i < mcus.length; i++) {
      for (let j = i + 1; j < mcus.length; j++) {
        const logicViolation = checkLogicLevelCompatibility(mcus[i], mcus[j]);
        if (logicViolation && !(shifterPresent && logicViolation.severity !== "info")) {
          violations.push(logicViolation);
        }
      }
      for (const peripheral of peripherals) {
        const logicViolation = checkLogicLevelCompatibility(mcus[i], peripheral);
        if (logicViolation && !(shifterPresent && logicViolation.severity !== "info")) {
          violations.push(logicViolation);
        }
        const busViolation = checkBusMatch(mcus[i], peripheral);
        if (busViolation) violations.push(busViolation);
      }
    }
  } else {
    // Fallback when no explicit MCU is in list (e.g., partial unit check): skip peripheral-peripheral pairs
    for (let i = 0; i < components.length; i++) {
      for (let j = i + 1; j < components.length; j++) {
        const a = components[i];
        const b = components[j];
        if (classifyComponentRole(a) === "power" || classifyComponentRole(b) === "power") continue;
        if (isLevelShifter(a) || isLevelShifter(b)) continue;
        // Skip unrelated peripheral pairs when neither acts as a controller
        if (classifyComponentRole(a) === "peripheral" && classifyComponentRole(b) === "peripheral") {
          continue;
        }
        const logicViolation = checkLogicLevelCompatibility(a, b);
        if (logicViolation && !(shifterPresent && logicViolation.severity !== "info")) {
          violations.push(logicViolation);
        }
      }
    }
  }

  // 2. Supply voltage compatibility: Power Sources (plus powered MCU onboard LDO rails for light peripherals) -> Loads
  if (powerSources.length > 0) {
    const mcuOnboardRails: ComponentWithSpecs[] = mcus
      .filter((mcu) => {
        if (!mcu.specs.regulator_max_ma || mcu.specs.logic_v === undefined) return false;
        if (mcu.specs.supply_v === undefined) return true;
        return powerSources.some((src) => checkVoltageRange(src, mcu) === null);
      })
      .map((mcu) => ({
        ...mcu,
        specs: { ...mcu.specs, output_v: mcu.specs.logic_v },
      }));

    const loads = components.filter(
      (c) => classifyComponentRole(c) !== "power" && c.specs.supply_v !== undefined
    );
    for (const load of loads) {
      const coveredByExternalSource = powerSources.some(
        (src) => checkVoltageRange(src, load) === null
      );
      const coveredByMcuRail =
        classifyComponentRole(load) === "peripheral" &&
        mcuOnboardRails.some(
          (rail) =>
            (load.specs.peak_current_ma ?? 0) <= (rail.specs.regulator_max_ma ?? 0) &&
            checkVoltageRange(rail, load) === null
        );
      if (!coveredByExternalSource && !coveredByMcuRail) {
        const violation = checkVoltageRange(powerSources[0], load);
        if (violation) violations.push(violation);
      }
    }
  }

  // 3. Power budget check: check peripheral draw vs external supplies first, then MCU onboard LDO if no adequate external supply exists
  const peripheralLoads = peripherals.filter((c) => (c.specs.peak_current_ma ?? 0) > 0);
  const allConsumerLoads = [...mcus, ...peripherals].filter((c) => (c.specs.peak_current_ma ?? 0) > 0);

  const externalSupplyMaxMa = powerSources.reduce(
    (max, src) => Math.max(max, src.specs.regulator_max_ma ?? 0),
    0
  );
  const totalSystemDrawMa = allConsumerLoads.reduce(
    (sum, load) => sum + (load.specs.peak_current_ma ?? 0),
    0
  );
  const totalPeripheralDrawMa = peripheralLoads.reduce(
    (sum, load) => sum + (load.specs.peak_current_ma ?? 0),
    0
  );

  if (externalSupplyMaxMa > 0) {
    const primarySupply = powerSources.find(
      (s) => (s.specs.regulator_max_ma ?? 0) === externalSupplyMaxMa
    );
    if (primarySupply && totalSystemDrawMa > externalSupplyMaxMa) {
      const supplyViolation = checkPowerBudget(primarySupply, allConsumerLoads);
      if (supplyViolation) violations.push(supplyViolation);
    }
  } else if (mcus.length > 0 && totalPeripheralDrawMa > 0) {
    for (const mcu of mcus) {
      if (mcu.specs.regulator_max_ma !== undefined) {
        const powerViolation = checkPowerBudget(mcu, peripheralLoads);
        if (powerViolation) violations.push(powerViolation);
      }
    }
  }

  return violations;
}
