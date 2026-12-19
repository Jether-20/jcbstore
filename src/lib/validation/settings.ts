import { z } from "zod";
import { parsePercentToBps } from "@/server/domain/money";

/** US-33 limits, in basis points. The settings_rate_limits check enforces the same in the database. */
export const MAX_PLATFORM_FEE_BPS = 5000;
export const MAX_COMMISSION_BPS = 5000;
/** Platform fee + highest commission: a merchant earning must never go below zero. */
export const MAX_FEE_PLUS_COMMISSION_BPS = 10_000;

export const RATE_FIELDS = ["platformFee", "defaultCommission", "minCommission", "maxCommission"] as const;
export type RateField = (typeof RATE_FIELDS)[number];

const LABELS: Record<RateField, string> = {
  platformFee: "platform fee",
  defaultCommission: "default commission",
  minCommission: "minimum commission",
  maxCommission: "maximum commission",
};

const pct = (bps: number) => `${bps / 100}%`;

const rate = (field: RateField, maxBps: number) =>
  z.string().transform((value, ctx) => {
    const result = parsePercentToBps(value, `Enter the ${LABELS[field]}.`);
    if ("error" in result) {
      ctx.addIssue({ code: "custom", message: result.error });
      return z.NEVER;
    }
    if (result.bps > maxBps) {
      ctx.addIssue({ code: "custom", message: `Choose from 0% to ${pct(maxBps)}.` });
      return z.NEVER;
    }
    return result.bps;
  });

/**
 * Admin rate settings (US-33, FR-ADM-05, BR-12). Percent fields with up to 2 decimals.
 * `updatedAt` is the version the admin saw, so a concurrent change is never overwritten.
 */
export const ratesSchema = z
  .object({
    platformFee: rate("platformFee", MAX_PLATFORM_FEE_BPS),
    defaultCommission: rate("defaultCommission", MAX_COMMISSION_BPS),
    minCommission: rate("minCommission", MAX_COMMISSION_BPS),
    maxCommission: rate("maxCommission", MAX_COMMISSION_BPS),
    updatedAt: z.iso.datetime(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.minCommission > v.defaultCommission)
      ctx.addIssue({
        code: "custom",
        path: ["minCommission"],
        message: "The minimum must be at or below the default commission.",
      });
    if (v.defaultCommission > v.maxCommission)
      ctx.addIssue({
        code: "custom",
        path: ["maxCommission"],
        message: "The maximum must be at or above the default commission.",
      });
    if (v.platformFee + v.maxCommission > MAX_FEE_PLUS_COMMISSION_BPS)
      ctx.addIssue({
        code: "custom",
        path: ["maxCommission"],
        message: "The platform fee plus the maximum commission must be at most 100%.",
      });
  });

export type RatesInput = z.infer<typeof ratesSchema>;
