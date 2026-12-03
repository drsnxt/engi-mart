import { z } from "zod";

export const createSessionSchema = z.object({
  mode: z.enum(["bom", "idea"]).default("bom"),
  rawText: z.string().optional(),
  idea: z.string().optional(),
  title: z.string().optional(),
  targetBoard: z.string().max(80).optional(),
  budgetPaisa: z.number().int().positive().optional(),
  budget: z.number().positive().optional(), // In rupees, convertible to paise
  maxStops: z.number().int().min(1).max(5).default(2),
  walkingTolerance: z.enum(["low", "normal", "high"]).default("normal"),
});

export const updateSessionItemSchema = z.object({
  id: z.string().optional(),
  rawText: z.string().min(1),
  qty: z.number().int().min(1).default(1),
  matchedVariantId: z.string().uuid().nullable().optional(),
  userConfirmed: z.boolean().optional(),
  note: z.string().nullable().optional(),
});

export const updateSessionSchema = z.object({
  title: z.string().optional(),
  budgetPaisa: z.number().int().nullable().optional(),
  maxStops: z.number().int().min(1).max(5).optional(),
  walkingTolerance: z.enum(["low", "normal", "high"]).optional(),
  items: z.array(updateSessionItemSchema).optional(),
});

export const feedbackSchema = z.object({
  bomItemId: z.string().uuid().nullable().optional(),
  shopId: z.string().uuid().nullable().optional(),
  found: z.boolean(),
  pricePaidPaisa: z.number().int().positive().optional(),
  priceSentiment: z.enum(["fair", "high", "cheap"]).optional(),
  note: z.string().optional(),
});

export const planSelectionSchema = z.object({
  planType: z.enum(["fastest", "cheapest", "custom"]),
});

export const substitutionOverrideSchema = z.object({
  recommendedVariantId: z.string().uuid(),
  chosenVariantId: z.string().uuid(),
  reason: z.string().max(300).optional(),
});

export const catalogSearchSchema = z.object({
  q: z.string().min(1),
  limit: z.coerce.number().int().min(1).max(50).default(8),
});

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(160),
  password: z.string().min(8).max(128),
  role: z.enum(["student", "retailer"]).default("student"),
});

export const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email(),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(16),
  newPassword: z.string().min(8).max(128),
});

export const claimBinSchema = z.object({
  viewId: z.string().min(3),
  editToken: z.string().optional(),
  status: z.enum(["draft", "shopping", "bought"]).optional(),
});

export const updateBinSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  status: z.enum(["draft", "shopping", "bought"]).optional(),
  isSaved: z.boolean().optional(),
});

export const addBinItemSchema = z.object({
  viewId: z.string().min(3).optional(),
  title: z.string().trim().min(1).max(120).optional(),
  variantId: z.string().uuid(),
  qty: z.number().int().min(1).max(1000).default(1),
});

export const retailerShopSchema = z.object({
  claimShopId: z.string().uuid().optional(),
  name: z.string().trim().min(2).max(120).optional(),
  building: z.string().trim().max(120).nullable().optional(),
  floor: z.string().trim().max(60).nullable().optional(),
  stallNo: z.string().trim().max(40).nullable().optional(),
  phone: z.string().trim().max(30).nullable().optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  categoryFocus: z.array(z.string().trim().min(1)).max(12).optional(),
  openingHours: z.record(z.string(), z.string()).optional(),
});

export const retailerListingSchema = z.object({
  variantId: z.string().uuid(),
  priceRupees: z.number().positive().max(100000),
  stockStatus: z.enum(["in_stock", "low", "out", "unknown"]),
  quantity: z.number().int().min(0).max(100000).nullable().optional(),
  notes: z.string().trim().max(300).nullable().optional(),
});

export const retailerNewVariantSchema = z.object({
  familyId: z.string().uuid().optional(),
  newFamilyName: z.string().trim().min(2).max(100).optional(),
  category: z
    .enum([
      "microcontroller",
      "sensor",
      "actuator",
      "power",
      "passive",
      "tool",
      "consumable",
    ])
    .default("sensor"),
  displayName: z.string().trim().min(2).max(140),
  mpn: z.string().trim().max(80).nullable().optional(),
  package: z.string().trim().min(1).max(60).default("module"),
  packSize: z.number().int().min(1).max(1000).default(1),
  unitLabel: z.string().trim().min(1).max(40).default("piece"),
  priceRupees: z.number().positive().max(100000),
  stockStatus: z.enum(["in_stock", "low", "out"]).default("in_stock"),
});
