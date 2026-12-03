export interface ParsedItem {
  rawText: string;
  cleanedText: string;
  qty: number;
  specHint?: string;
}

export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/^[-*•\u2022]+\s+/, "") // leading bullet markers
    .replace(/^(?:\[\s*[x ]?\s*\]\s*)+/i, "") // markdown checkboxes [ ] / [x]
    .replace(/^\d+\s*[.)]\s+/, "") // numbered lists: "1. ..." / "2) ..."
    .replace(/[\u03A9\u2126]/g, "ohm") // Ω -> ohm
    .replace(/\b(\d+(?:\.\d+)?)\s*r\b/gi, "$1 ohm") // 220R -> 220 ohm
    .replace(/[\u00B5\u03BC]/g, "u") // µ -> u
    .replace(/[\u00D7]/g, "x") // × -> x
    .replace(/[\u2013\u2014]/g, "-") // en-dash / em-dash -> -
    .replace(/\s+/g, " ")
    .trim();
}

export function parseBomLine(line: string): ParsedItem {
  let cleaned = normalizeText(line);
  let qty = 1;
  const specHints: string[] = [];

  // Extract parenthetical note if present, e.g. "esp32 (38-pin)" or "(20cm M-F)"
  const parenMatch = cleaned.match(/\(([^)]+)\)/);
  if (parenMatch) {
    specHints.push(parenMatch[1].trim());
    cleaned = cleaned.replace(/\(([^)]+)\)/, "").trim();
  }

  // Capture wire gauge or linear sub-dimensions (e.g. "22 awg", "18 gauge", "20cm", "6mm id") cleanly as spec hints
  const awgMatch = cleaned.match(/\b(\d{1,2}\s*(?:awg|gauge|swg))\b/i);
  if (awgMatch) {
    specHints.push(awgMatch[1].toUpperCase());
  }

  // Strip noise separators left from copied lists (",", trailing dashes)
  cleaned = cleaned.replace(/[,;]+$/g, "").trim();

  // Pattern 1: Leading quantity or meter-length: "2x ...", "2 pcs ...", "2m ...", "2.5m ...", "qty 2 ..."
  const leadingQtyPatterns: Array<{ re: RegExp; isMeter?: boolean }> = [
    { re: /^(\d+)\s*x\s+(.+)$/i },
    { re: /^(\d+(?:\.\d+)?)\s*(m|metres?|meters?)\s+(.+)$/i, isMeter: true },
    { re: /^(\d+)\s*(?:pcs|pc|nos|no\.?|pieces|items|units?|packs?)\s+(.+)$/i },
    { re: /^(?:qty|quantity)\s*[:=]?\s*(\d+)\s+(.+)$/i },
    { re: /^(\d+)\s*[-–]\s*(.+)$/i },
  ];

  for (const { re, isMeter } of leadingQtyPatterns) {
    const match = cleaned.match(re);
    if (match) {
      if (isMeter) {
        const len = Number.parseFloat(match[1]);
        qty = Number.isFinite(len) && len > 0 ? Math.max(1, Math.ceil(len)) : 1;
        specHints.push(`length: ${match[1]}m`);
        cleaned = match[3].trim();
      } else {
        qty = parseInt(match[1], 10);
        cleaned = match[2].trim();
      }
      break;
    }
  }

  // Pattern 2: Trailing quantity or meter-length: "... x 2", "... qty 2", "... 2 pcs", "... 3m", "... (5 meters)"
  if (qty === 1) {
    const trailingQtyPatterns: Array<{ re: RegExp; isMeter?: boolean }> = [
      { re: /^(.+?)\s+x\s*(\d+)$/i },
      { re: /^(.+?)\s+(?:qty|quantity)\s*[:=]?\s*(\d+)$/i },
      { re: /^(.+?)\s+(\d+)\s*(?:pcs|pc|nos|pieces|items|units?)$/i },
      { re: /^(.+?)\s+x(\d+)$/i },
      { re: /^(.+?)[,\s]+(\d+(?:\.\d+)?)\s*(?:m|metres?|meters?)$/i, isMeter: true },
    ];

    for (const { re, isMeter } of trailingQtyPatterns) {
      const match = cleaned.match(re);
      if (match) {
        if (isMeter) {
          const len = Number.parseFloat(match[2]);
          qty = Number.isFinite(len) && len > 0 ? Math.max(1, Math.ceil(len)) : 1;
          specHints.push(`length: ${match[2]}m`);
        } else {
          qty = parseInt(match[2], 10);
        }
        cleaned = match[1].trim();
        break;
      }
    }
  }

  // Ensure positive qty
  if (isNaN(qty) || qty <= 0) {
    qty = 1;
  }

  const dedupedHints = Array.from(new Set(specHints.filter(Boolean)));
  const specHint = dedupedHints.length > 0 ? dedupedHints.join(" · ") : undefined;

  return {
    rawText: line.trim(),
    cleanedText: cleaned,
    qty,
    specHint,
  };
}

export function parseBomInput(input: string): ParsedItem[] {
  const lines = input
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith("#") && !l.startsWith("//"));

  const merged = new Map<string, ParsedItem>();

  for (const line of lines) {
    const parsed = parseBomLine(line);
    if (!parsed.cleanedText) continue;
    const key = parsed.cleanedText.toLowerCase();

    if (merged.has(key)) {
      const existing = merged.get(key)!;
      existing.qty += parsed.qty;
      if (parsed.specHint && !existing.specHint) {
        existing.specHint = parsed.specHint;
      }
    } else {
      merged.set(key, parsed);
    }
  }

  return Array.from(merged.values());
}

export function calculatePackRounding(requestedQty: number, packSize: number) {
  const safePackSize = packSize > 0 ? packSize : 1;
  const billablePacks = Math.ceil(requestedQty / safePackSize);
  return {
    requestedQty,
    packSize: safePackSize,
    billablePacks,
    totalPiecesSupplied: billablePacks * safePackSize,
  };
}

// Trigram similarity stub for pure TS match fallback
export function trigramSimilarity(str1: string, str2: string): number {
  const s1 = `  ${str1.toLowerCase()} `;
  const s2 = `  ${str2.toLowerCase()} `;

  const getTrigrams = (str: string) => {
    const set = new Set<string>();
    for (let i = 0; i < str.length - 2; i++) {
      set.add(str.slice(i, i + 3));
    }
    return set;
  };

  const t1 = getTrigrams(s1);
  const t2 = getTrigrams(s2);

  if (t1.size === 0 || t2.size === 0) return 0;

  let intersection = 0;
  for (const trigram of t1) {
    if (t2.has(trigram)) {
      intersection++;
    }
  }

  return (2 * intersection) / (t1.size + t2.size);
}
