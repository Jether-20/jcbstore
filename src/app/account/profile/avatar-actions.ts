"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AVATAR_MAX_BYTES, isOwnAvatarUrl } from "@/lib/avatar";
import { requireUser } from "@/server/auth/session";
import { deleteAvatarImage, ImageError, processAvatarImage, storeAvatarImage } from "@/server/images/avatar-images";

// Profile picture (US-03b, FR-AUTH-09). The user id always comes from the session, and only a file in
// that user's own avatars/<userId>/ folder is ever deleted.

const PAGE = "/account/profile";

export type AvatarResult = { ok: true } | { error: string };

/**
 * Set the user's picture (a URL, or null to remove it) and return the one it replaced. The row is
 * locked while it is read and written, so two uploads at once cannot both "replace" the same old
 * picture and leave the other new one behind.
 */
async function swapImage(userId: string, image: string | null): Promise<string | null> {
  return prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ image: string | null }[]>`
      SELECT image FROM "user" WHERE id = ${userId}::uuid FOR UPDATE`;
    await tx.user.update({ where: { id: userId }, data: { image } });
    return rows[0]?.image ?? null;
  });
}

/** Delete the replaced picture, then refresh the session cookie so the header shows the change. */
async function finish(userId: string, old: string | null) {
  if (isOwnAvatarUrl(old, userId)) await deleteAvatarImage(old);
  // The header reads the 5-minute session cookie cache. Reading the session from the database
  // re-issues that cookie (nextCookies()) with the new picture; the form then refreshes the page.
  await auth.api
    .getSession({ headers: await headers(), query: { disableCookieCache: true } })
    .catch((err) => console.error("avatar: session refresh failed", err));
  revalidatePath("/", "layout");
}

export async function uploadAvatarAction(formData: FormData): Promise<AvatarResult> {
  const user = await requireUser(PAGE);
  const file = formData.get("image");
  if (!(file instanceof File)) return { error: "Choose an image to upload." };

  let url: string;
  try {
    // Size is checked before the bytes are read.
    if (file.size > AVATAR_MAX_BYTES) return { error: "Use an image of at most 2 MB." };
    url = await storeAvatarImage(user.id, await processAvatarImage(new Uint8Array(await file.arrayBuffer())));
  } catch (err) {
    if (err instanceof ImageError) return { error: err.message };
    console.error("uploadAvatarAction: upload failed", err);
    return { error: "Could not upload the picture. Please try again." };
  }

  let old: string | null;
  try {
    old = await swapImage(user.id, url);
  } catch (err) {
    console.error("uploadAvatarAction: save failed", err);
    await deleteAvatarImage(url); // not saved, so nothing points to it
    return { error: "Could not save the picture. Please try again." };
  }
  await finish(user.id, old);
  return { ok: true };
}

export async function removeAvatarAction(): Promise<AvatarResult> {
  const user = await requireUser(PAGE);
  let old: string | null;
  try {
    old = await swapImage(user.id, null);
  } catch (err) {
    console.error("removeAvatarAction failed", err);
    return { error: "Could not remove the picture. Please try again." };
  }
  await finish(user.id, old);
  return { ok: true };
}
