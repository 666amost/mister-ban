import { z } from "zod";

const optionalNonEmptyString = z.preprocess(
  (value) =>
    typeof value === "string" && value.trim().length === 0 ? undefined : value,
  z.string().trim().min(1).optional(),
);

export const inventoryListQuerySchema = z.object({
  q: optionalNonEmptyString,
  limit: z.coerce.number().int().min(1).max(200).optional(),
  offset: z.coerce.number().int().min(0).optional(),
  category_filter: z.enum(["BAN", "SPAREPART", "CAIRAN", "BAN_DALAM", "OLI"]).optional(),
  low_stock_only: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
  temporary_stock_only: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
});

export const inventoryAdjustBodySchema = z
  .object({
    product_id: z.guid(),
    qty_delta: z.coerce.number().int(),
    unit_cost: z.coerce.number().int().min(0).optional(),
    reset_avg_cost: z.coerce.boolean().optional(),
    note: z.string().trim().max(200).optional(),
  })
  .refine((v) => v.qty_delta !== 0 || v.reset_avg_cost === true, {
    message: "qty_delta must not be 0 unless resetting avg cost",
  });

export const maxStockUpdateBodySchema = z.object({
  mode: z.enum(["default", "temporary"]).default("default"),
  items: z.array(
    z.object({
      product_id: z.guid(),
      max_stock: z.coerce.number().int().min(0).max(2147483647).nullable(),
    }),
  ).min(1).max(200),
});
