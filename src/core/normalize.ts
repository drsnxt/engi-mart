export interface ParsedItem {
  rawText: string;
  cleanedText: string;
  qty: number;
  specHint?: string;
}

const WORD_QUANTITIES: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  pair: 2,
  couple: 2,
};

const HARDWARE_HYPHEN_FEATURE_RE =
  /^(?:pin|pins|wire|wires|ch|channel|channels|way|ways|cell|cells|v|volt|volts|w|watt|watts|a|amp|amps|bit|bits|core|axis|phase|layer|stage|digit|segment|dof|axis)\b/i;

const SINGLE_ITEM_MODIFIER_RE =
  /^(?:\d+(?:\.\d+)?\s*(?:mm|cm|m|inch|in|v|a|ma|w|ohm|r|k|uf|nf|pf|awg|gauge|rpm|hz|mhz|ghz|pin|pins|ch|id|od)\b|(?:male|female)[-\s]*(?:to[-\s]*)?(?:male|female)|m-m|m-f|f-f|pack\s+of\s+\d+|optional|spare|extra)/i;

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

function parseMarkdownTableRow(line: string): string | null {
  if (!line.includes("|")) return null;
  if (/^\|?[\s:-]+\|[\s|:-]*$/.test(line)) return ""; // separator line -> skip
  const cells = line
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim())
    .filter(Boolean);
  if (cells.length === 0) return "";
  if (
    cells.some((c) => /^(?:item|component|part|product|description|sl\.?\s*no\.?)$/i.test(c)) &&
    cells.some((c) => /^(?:qty|quantity|count|units?|notes?)$/i.test(c))
  ) {
    return ""; // header row -> skip
  }
  if (cells.length === 1) return cells[0];
  // Reassemble [qty?, item, notes?] cleanly
  const qtyIdx = cells.findIndex((c) => /^\d+(?:\.\d+)?\s*(?:x|pcs?|nos?|m)?$/i.test(c));
  const textCells = cells.filter((_, idx) => idx !== qtyIdx && !/^\d{1,2}$/.test(cells[idx]));
  if (textCells.length === 0) return cells.join(" ");
  if (qtyIdx >= 0) {
    const rawQty = cells[qtyIdx].trim();
    const formattedQty = /^\d+$/.test(rawQty) ? `${rawQty}x` : rawQty;
    return `${formattedQty} ${textCells[0]}`;
  }
  return textCells[0];
}

function splitCompoundBomLine(line: string): string[] {
  if (!/[,;]/.test(line)) return [line];
  const parts = line
    .split(/\s*[,;]\s*/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length < 2) return [line];

  const independentCount = parts.filter(
    (part) =>
      part.length >= 3 &&
      (!SINGLE_ITEM_MODIFIER_RE.test(part) ||
        /^(?:\d+\s*x\s+|\d+\s*(?:pcs|pc|nos|pieces|units|packs)\s+|(?:one|two|three|four|five|six|seven|eight|nine|ten)\s+)/i.test(
          part
        ))
  ).length;

  return independentCount >= 2 ? parts : [line];
}

export function parseBomLine(line: string): ParsedItem {
  let cleaned = normalizeText(line);
  let qty = 1;
  const specHints: string[] = [];

  // Extract all parenthetical notes: fold quantity parens "(x2)"/"(2 pcs)" into qty, keep tech hints "(38-pin)"
  const parenMatches = Array.from(cleaned.matchAll(/\(([^)]+)\)/g));
  if (parenMatches.length > 0) {
    for (const m of parenMatches) {
      const inner = m[1].trim();
      const parenQty = inner.match(
        /^(?:x\s*(\d+)|(\d+)\s*x|qty\s*[:=]?\s*(\d+)|(\d+)\s*(?:pcs?|nos?|pieces|units?))$/i
      );
      if (parenQty && qty === 1) {
        const parsedVal = Number.parseInt(
          parenQty[1] ?? parenQty[2] ?? parenQty[3] ?? parenQty[4] ?? "1",
          10
        );
        if (Number.isFinite(parsedVal) && parsedVal > 0) {
          qty = parsedVal;
          continue;
        }
      }
      specHints.push(inner);
    }
    cleaned = cleaned.replace(/\s*\([^)]+\)/g, "").replace(/\s+/g, " ").trim();
  }

  // Capture wire gauge as spec hint
  const awgMatch = cleaned.match(/\b(\d{1,2}\s*(?:awg|gauge|swg))\b/i);
  if (awgMatch) {
    specHints.push(awgMatch[1].toUpperCase());
  }

  // Strip noise separators left from copied lists (",", trailing dashes)
  cleaned = cleaned.replace(/[,;]+$/g, "").trim();

  // Pattern 1: Leading quantity or meter-length (supports "2x ...", "2xESP32", "2m ...", "4nos ...", "two esp32")
  const leadingQtyPatterns: Array<{ re: RegExp; isMeter?: boolean; isWord?: boolean; checkFeature?: boolean }> = [
    { re: /^(\d+)\s*x\s+(.+)$/i },
    { re: /^(\d+)x(?=[a-z])(.+)$/i },
    { re: /^(\d+(?:\.\d+)?)\s*(m|metres?|meters?)\s+(.+)$/i, isMeter: true },
    { re: /^(\d+)\s*(?:pcs|pc|nos|no\.?|pieces|items|units?|packs?)\s+(.+)$/i },
    { re: /^(?:qty|quantity)\s*[:=]?\s*(\d+)\s+(.+)$/i },
    { re: /^(\d+)\s+[-–]\s+(.+)$/i, checkFeature: true },
    { re: /^(?:a\s+)?(pair|couple)\s+of\s+(.+)$/i, isWord: true },
    { re: /^(one|two|three|four|five|six|seven|eight|nine|ten)\s+(.+)$/i, isWord: true },
  ];

  for (const { re, isMeter, isWord, checkFeature } of leadingQtyPatterns) {
    const match = cleaned.match(re);
    if (match) {
      if (checkFeature && HARDWARE_HYPHEN_FEATURE_RE.test(match[2])) {
        continue;
      }
      if (isMeter) {
        const len = Number.parseFloat(match[1]);
        qty = Number.isFinite(len) && len > 0 ? Math.max(1, Math.ceil(len)) : 1;
        specHints.push(`length: ${match[1]}m`);
        cleaned = match[3].trim();
      } else if (isWord) {
        qty = WORD_QUANTITIES[match[1].toLowerCase()] ?? 1;
        cleaned = match[2].trim();
      } else {
        qty = parseInt(match[1], 10);
        cleaned = match[2].trim();
      }
      break;
    }
  }

  // Pattern 2: Trailing quantity or meter-length: "... x 2", "... * 2", "... - 2", "... qty 2", "... 2 pcs", "... 3m"
  if (qty === 1) {
    const trailingQtyPatterns: Array<{ re: RegExp; isMeter?: boolean }> = [
      { re: /^(.+?)\s+[x*]\s*(\d+)$/i },
      { re: /^(.+?)\s+-\s*(\d+)$/i },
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
  const rawLines = input
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith("#") && !l.startsWith("//"));

  const lines: string[] = [];
  for (const rawLine of rawLines) {
    const tableRow = parseMarkdownTableRow(rawLine);
    if (tableRow !== null) {
      if (tableRow) lines.push(tableRow);
      continue;
    }
    lines.push(...splitCompoundBomLine(rawLine));
  }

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
