"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { formFields } from "@/lib/validation/form-data";
import { productSchema, type ProductField, type ProductInput } from "@/lib/validation/product";
import { requireMerchant } from "@/server/auth/session";
import { nextFreeSlug, slugify } from "@/server/domain/slug";
import { IMAGE_MAX_BYTES } from "@/server/domain/image-type";
import {
  deleteProductImages,
  ImageError,
  processProductImage,
  storeProductImage,
} from "@/server/images/product-images";

// Merchant product actions (US-08). Every action starts with requireMerchant(), which reads the
// merchant's status from the database: only APPROVED merchants get past it, so a merchant suspended
// while a form is open is stopped on the next save. The merchant id always comes from the session;
// a product is only ever changed with `where: { id, merchantId }`, so another merchant's product id
// matches no row and gets the same "not found" as a product that does not exist.

const LIST = "/merchant/products";
const NOT_FOUND = "This product was not found.";
const SAVE_FAILED = "Could not save the product. Please try again.";
const FIELDS: ProductField[] = ["name", "description", "categoryId", "price", "stock", "commission", "imageUrls"];

export type ProductValues = Record<ProductField, string>;
export type ProductFormState =
  { fieldErrors?: Partial<Record<ProductField, string>>; formError?: string; values?: ProductValues } | undefined;

const prismaCode = (err: unknown) =>
  typeof err === "object" && err !== null && "code" in err ? (err as { code: unknown }).code : undefined;

/** Pages that show products: the store and the merchant's list. */
function revalidateProductPages() {
  revalidatePath("/", "layout");
}

type Parsed = { data: ProductInput } | { state: ProductFormState };

const formValues = (formData: FormData) =>
  Object.fromEntries(FIELDS.map((f) => [f, String(formData.get(f) ?? "")])) as ProductValues;

async function parseProduct(formData: FormData, merchantId: string, skip: string[] = []): Promise<Parsed> {
  const values = formValues(formData);
  const fields = formFields(formData);
  for (const key of skip) delete fields[key];

  const settings = await getSettings();
  const parsed = productSchema(settings, merchantId).safeParse(fields);
  if (!parsed.success) {
    const fieldErrors: Partial<Record<ProductField, string>> = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] as ProductField;
      // An unknown field (merchantId, slug, isActive…) only happens when the form was tampered with.
      if (issue.code === "unrecognized_keys" || !FIELDS.includes(field))
        return { state: { formError: SAVE_FAILED, values } };
      fieldErrors[field] ??= issue.message;
    }
    return { state: { fieldErrors, values } };
  }

  const category = await prisma.category.findUnique({ where: { id: parsed.data.categoryId }, select: { id: true } });
  if (!category) return { state: { fieldErrors: { categoryId: "Choose a category." }, values } };
  return { data: parsed.data };
}

const toData = (p: ProductInput) => ({
  name: p.name,
  description: p.description,
  categoryId: p.categoryId,
  priceCentavos: p.price,
  stock: p.stock,
  commissionRateBps: p.commission,
  imageUrls: p.imageUrls,
});

// ---------------------------------------------------------------- create

export async function createProductAction(_prev: ProductFormState, formData: FormData): Promise<ProductFormState> {
  const { merchant } = await requireMerchant(`${LIST}/new`);
  const parsed = await parseProduct(formData, merchant.id);
  if ("state" in parsed) return parsed.state;

  // The slug is set once from the name; a name another product already uses gets "-2", "-3"…
  const base = slugify(parsed.data.name);
  let created = false;
  for (let attempt = 0; attempt < 3 && !created; attempt++) {
    const taken = await prisma.product.findMany({
      where: { slug: { startsWith: base || "product" } },
      select: { slug: true },
    });
    try {
      await prisma.product.create({
        data: {
          ...toData(parsed.data),
          merchantId: merchant.id,
          slug: nextFreeSlug(
            base,
            taken.map((t) => t.slug),
          ),
        },
      });
      created = true;
    } catch (err) {
      // P2002: another product took the same slug at the same moment; pick again.
      if (prismaCode(err) !== "P2002") {
        console.error("createProductAction: save failed", err);
        break;
      }
    }
  }
  if (!created) return { formError: SAVE_FAILED, values: formValues(formData) };

  revalidateProductPages();
  redirect(`${LIST}?saved=created`);
}

// ---------------------------------------------------------------- edit

export async function updateProductAction(_prev: ProductFormState, formData: FormData): Promise<ProductFormState> {
  const id = z.uuid().safeParse(formData.get("id"));
  const { merchant } = await requireMerchant(LIST);
  if (!id.success) return { formError: NOT_FOUND };

  const parsed = await parseProduct(formData, merchant.id, ["id"]);
  if ("state" in parsed) return parsed.state;

  // Read the current images first, to delete the ones the merchant removed once the save worked.
  const before = await prisma.product.findFirst({
    where: { id: id.data, merchantId: merchant.id },
    select: { imageUrls: true },
  });
  if (!before) return { formError: NOT_FOUND };

  let count: number;
  try {
    ({ count } = await prisma.product.updateMany({
      where: { id: id.data, merchantId: merchant.id },
      data: toData(parsed.data),
    }));
  } catch (err) {
    console.error("updateProductAction: save failed", err);
    return { formError: SAVE_FAILED, values: formValues(formData) };
  }
  if (count === 0) return { formError: NOT_FOUND };

  await deleteProductImages(before.imageUrls.filter((url) => !parsed.data.imageUrls.includes(url)));
  revalidateProductPages();
  redirect(`${LIST}?saved=updated`);
}

// ---------------------------------------------------------------- activate / deactivate

export type ActiveState = { ok?: boolean; message?: string; error?: string } | undefined;

const ADMIN_LOCKED = "An admin deactivated this product. Only an admin can activate it again.";

const activeSchema = z.object({ id: z.uuid(), active: z.enum(["true", "false"]) }).strict();

/**
 * Deactivate hides a product from the store (it stays in the merchant's list and in past orders);
 * activate shows it again. Products are never deleted: order items keep pointing at them.
 */
export async function setProductActiveAction(_prev: ActiveState, formData: FormData): Promise<ActiveState> {
  const { merchant } = await requireMerchant(LIST);
  const parsed = activeSchema.safeParse(formFields(formData));
  if (!parsed.success) return { error: NOT_FOUND };
  const isActive = parsed.data.active === "true";

  // A product an admin deactivated stays hidden until an admin activates it (US-34).
  const { count } = await prisma.product.updateMany({
    where: { id: parsed.data.id, merchantId: merchant.id, adminDeactivatedAt: null },
    data: { isActive },
  });
  if (count === 0) {
    const locked = await prisma.product.count({
      where: { id: parsed.data.id, merchantId: merchant.id, adminDeactivatedAt: { not: null } },
    });
    return { error: locked ? ADMIN_LOCKED : NOT_FOUND };
  }

  revalidateProductPages();
  return {
    ok: true,
    message: isActive
      ? "Product activated. It shows in the store again."
      : "Product deactivated. It is hidden from the store.",
  };
}

// ---------------------------------------------------------------- image upload

export type UploadResult = { url: string } | { error: string };

/**
 * One image per call (Vercel's request limit is 4.5 MB). The file is checked by its bytes, decoded,
 * cropped and re-encoded as WebP before it is stored in this merchant's folder. The URL is only
 * attached to a product when the product form is saved.
 */
export async function uploadProductImageAction(formData: FormData): Promise<UploadResult> {
  const { merchant } = await requireMerchant(LIST);
  const file = formData.get("image");
  if (!(file instanceof File)) return { error: "Choose an image to upload." };
  try {
    // Size is checked before the bytes are read.
    if (file.size > IMAGE_MAX_BYTES) return { error: "Use an image of at most 4 MB." };
    const webp = await processProductImage(new Uint8Array(await file.arrayBuffer()));
    return { url: await storeProductImage(merchant.id, webp) };
  } catch (err) {
    if (err instanceof ImageError) return { error: err.message };
    console.error("uploadProductImageAction failed", err);
    return { error: "Could not upload the image. Please try again." };
  }
}
