"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { prisma } from "@/lib/db";
import { formFields } from "@/lib/validation/form-data";
import { createCategorySchema, renameCategorySchema } from "@/lib/validation/category";
import { slugify } from "@/server/domain/slug";
import { requireAdmin } from "@/server/auth/session";

export type CategoryState =
  | {
      /** Shown under the name field. */
      nameError?: string;
      /** Unexpected failure, shown above the button. */
      formError?: string;
      /** The typed name, so the form keeps it after an error. */
      name?: string;
      /** Set on success; a new value each save, so the form shows the toast again. */
      savedAt?: number;
    }
  | undefined;

const PAGE = "/admin/categories";
const DUPLICATE = "A category with this name already exists.";
const NOT_FOUND = "This category no longer exists. Refresh the page.";
const SAVE_FAILED = "Could not save the category. Please try again.";

/** Prisma error code, if the error is one. */
const prismaCode = (err: unknown) =>
  typeof err === "object" && err !== null && "code" in err ? (err as { code: unknown }).code : undefined;

type Parsed<T> = { ok: true; data: T } | { ok: false; state: CategoryState };

function parse<T>(schema: z.ZodType<T>, formData: FormData): Parsed<T> {
  const name = String(formData.get("name") ?? "");
  const parsed = schema.safeParse(formFields(formData));
  if (parsed.success) return { ok: true, data: parsed.data };
  // An unknown field or a bad id only happens when the form was tampered with.
  const issue = parsed.error.issues.find((i) => i.path[0] === "name" && i.code !== "unrecognized_keys");
  const other = parsed.error.issues.some((i) => i.path[0] !== "name");
  if (other) return { ok: false, state: { formError: SAVE_FAILED, name } };
  return { ok: false, state: { nameError: issue?.message ?? SAVE_FAILED, name } };
}

/** Save, mapping unique-index and missing-row errors to messages. */
async function save(name: string, write: () => Promise<unknown>, label: string): Promise<CategoryState> {
  try {
    await write();
  } catch (err) {
    const code = prismaCode(err);
    // P2002: the name (ignoring case) or the slug is already taken; the database decides, so two
    // admins saving the same name at the same time cannot both succeed.
    if (code === "P2002") return { nameError: DUPLICATE, name };
    if (code === "P2025") return { formError: NOT_FOUND, name };
    console.error(`${label}: save failed`, err);
    return { formError: SAVE_FAILED, name };
  }
  revalidatePath(PAGE);
  revalidatePath("/products");
  return { savedAt: Date.now() };
}

// ---------------------------------------------------------------- categories (US-05)

export async function createCategoryAction(_prev: CategoryState, formData: FormData): Promise<CategoryState> {
  // Admin check first, before reading any input (US-04: actions check permission too).
  await requireAdmin(PAGE);
  const parsed = parse(createCategorySchema, formData);
  if (!parsed.ok) return parsed.state;

  const { name } = parsed.data;
  return save(name, () => prisma.category.create({ data: { name, slug: slugify(name) } }), "createCategoryAction");
}

export async function renameCategoryAction(_prev: CategoryState, formData: FormData): Promise<CategoryState> {
  await requireAdmin(PAGE);
  const parsed = parse(renameCategorySchema, formData);
  if (!parsed.ok) return parsed.state;

  // The slug always follows the name, so old /products?category= links to a renamed category
  // show all products instead.
  const { id, name } = parsed.data;
  return save(
    name,
    () => prisma.category.update({ where: { id }, data: { name, slug: slugify(name) } }),
    "renameCategoryAction",
  );
}
