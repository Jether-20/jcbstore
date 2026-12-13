import { z } from "zod";
import { cleanText, UNSAFE_TEXT } from "@/lib/validation/merchant";
import { parsePercentToBps, parsePesos } from "@/server/domain/money";

export const PRODUCT_NAME_MIN = 2;
export const PRODUCT_NAME_MAX = 80;
export const PRODUCT_DESCRIPTION_MIN = 20;
export const PRODUCT_DESCRIPTION_MAX = 2000;
export const STOCK_MAX = 99_999;
export const IMAGES_MIN = 1;
export const IMAGES_MAX = 5;

/** Trim, collapse runs of spaces, and use one Unicode form. */
const cleanLine = (value: string) => value.normalize("NFC").trim().replace(/\s+/g, " ");

// Seeded images in /public, uploaded images in our Blob store, or (local development without Blob)
// uploads in /public/uploads. Uploaded files must sit in this merchant's own folder.
const SEED_IMAGE = /^\/images\/products\/[a-z0-9-]+\/[a-z0-9-]+\.webp$/;
const LOCAL_UPLOAD = (merchantId: string) => new RegExp(`^/uploads/products/${merchantId}/[a-z0-9-]+\\.webp$`);
const BLOB_PATH = (merchantId: string) => new RegExp(`^/products/${merchantId}/[A-Za-z0-9-]+\\.webp$`);

/** True for an image URL this merchant may use on a product. */
export function isAllowedImageUrl(url: string, merchantId: string): boolean {
  if (SEED_IMAGE.test(url) || LOCAL_UPLOAD(merchantId).test(url)) return true;
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === "https:" &&
      parsed.hostname.endsWith(".public.blob.vercel-storage.com") &&
      parsed.search === "" &&
      BLOB_PATH(merchantId).test(parsed.pathname)
    );
  } catch {
    return false;
  }
}

export type CommissionLimits = { minCommissionBps: number; maxCommissionBps: number };

const percent = (bps: number) => `${bps / 100}%`;

/**
 * Product form (US-08). `imageUrls` arrives as a JSON array in one hidden field. The server sets
 * the merchant, slug and active flag; `.strict()` rejects any other field, so the form can never
 * send them. Limits come from the Setting row.
 */
export function productSchema({ minCommissionBps, maxCommissionBps }: CommissionLimits, merchantId: string) {
  return z
    .object({
      name: z
        .string()
        .transform(cleanLine)
        .pipe(
          z
            .string()
            .min(1, "Enter a product name.")
            .min(PRODUCT_NAME_MIN, `Use at least ${PRODUCT_NAME_MIN} characters.`)
            .max(PRODUCT_NAME_MAX, `Use at most ${PRODUCT_NAME_MAX} characters.`)
            .refine((v) => !UNSAFE_TEXT.test(v), "Do not use < or > in the name."),
        ),
      description: z
        .string()
        .transform(cleanText)
        .pipe(
          z
            .string()
            .min(1, "Describe the product.")
            .min(PRODUCT_DESCRIPTION_MIN, `Use at least ${PRODUCT_DESCRIPTION_MIN} characters.`)
            .max(PRODUCT_DESCRIPTION_MAX, `Use at most ${PRODUCT_DESCRIPTION_MAX} characters.`)
            .refine((v) => !UNSAFE_TEXT.test(v), "Do not use < or > in the description."),
        ),
      categoryId: z.uuid("Choose a category."),
      price: z.string().transform((value, ctx) => {
        const result = parsePesos(value);
        if ("error" in result) {
          ctx.addIssue({ code: "custom", message: result.error });
          return z.NEVER;
        }
        return result.centavos;
      }),
      stock: z.string().transform((value, ctx) => {
        const text = value.replace(/[,\s]/g, "");
        if (text === "") {
          ctx.addIssue({ code: "custom", message: "Enter the stock." });
          return z.NEVER;
        }
        if (!/^\d{1,5}$/.test(text) || Number(text) > STOCK_MAX) {
          ctx.addIssue({
            code: "custom",
            message: `Enter a whole number from 0 to ${STOCK_MAX.toLocaleString("en-PH")}.`,
          });
          return z.NEVER;
        }
        return Number(text);
      }),
      commission: z.string().transform((value, ctx) => {
        const result = parsePercentToBps(value);
        if ("error" in result) {
          ctx.addIssue({ code: "custom", message: result.error });
          return z.NEVER;
        }
        if (result.bps < minCommissionBps || result.bps > maxCommissionBps) {
          ctx.addIssue({
            code: "custom",
            message: `Choose from ${percent(minCommissionBps)} to ${percent(maxCommissionBps)}.`,
          });
          return z.NEVER;
        }
        return result.bps;
      }),
      imageUrls: z.string().transform((value, ctx) => {
        let urls: unknown;
        try {
          urls = JSON.parse(value || "[]");
        } catch {
          urls = null;
        }
        if (!Array.isArray(urls) || !urls.every((u) => typeof u === "string")) {
          ctx.addIssue({ code: "custom", message: "Could not read the images. Upload them again." });
          return z.NEVER;
        }
        const unique = [...new Set(urls as string[])];
        if (unique.length < IMAGES_MIN) {
          ctx.addIssue({ code: "custom", message: "Add at least one image." });
          return z.NEVER;
        }
        if (unique.length > IMAGES_MAX) {
          ctx.addIssue({ code: "custom", message: `Use at most ${IMAGES_MAX} images.` });
          return z.NEVER;
        }
        if (!unique.every((u) => isAllowedImageUrl(u, merchantId))) {
          ctx.addIssue({ code: "custom", message: "Use only images uploaded here." });
          return z.NEVER;
        }
        return unique;
      }),
    })
    .strict();
}

export type ProductInput = z.infer<ReturnType<typeof productSchema>>;
export type ProductField = "name" | "description" | "categoryId" | "price" | "stock" | "commission" | "imageUrls";
