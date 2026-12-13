/**
 * The seed logic (US-09), separate from scripts/seed.ts so it can be unit-tested.
 *
 * Safety rules:
 * - Idempotent: everything is created only when missing; nothing that exists is changed, so a
 *   second run creates no duplicates and keeps any edits made during a demo.
 * - Only the merchant owner emails in seed-data.ts are ever read or created. Other accounts (your
 *   admin, real users) are never touched.
 * - An existing owner account is used only if SEED_DEMO_PASSWORD logs it in. Otherwise someone
 *   else registered that email, and the seed skips it and its store, so a stranger is never given
 *   an approved store.
 * - A store name or product slug already used by someone else is skipped, never taken over.
 */
import { verifyPassword } from "better-auth/crypto";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { CATEGORIES, MERCHANTS, SETTINGS, seedImageUrl, type SeedMerchant } from "./seed-data";

export type SeedReport = { created: string[]; existing: string[]; skipped: string[] };

export const newReport = (): SeedReport => ({ created: [], existing: [], skipped: [] });

const centavos = (pesos: number) => Math.round(pesos * 100);
const bps = (percent: number) => Math.round(percent * 100);

export async function seedSettings(report: SeedReport) {
  const found = await prisma.setting.findUnique({ where: { id: 1 }, select: { id: true } });
  if (found) return void report.existing.push("settings");
  await prisma.setting.create({
    data: {
      id: 1,
      platformFeeBps: bps(SETTINGS.platformFeePercent),
      defaultCommissionBps: bps(SETTINGS.defaultCommissionPercent),
      minCommissionBps: bps(SETTINGS.minCommissionPercent),
      maxCommissionBps: bps(SETTINGS.maxCommissionPercent),
      attributionDays: SETTINGS.attributionDays,
      returnWindowDays: SETTINGS.returnWindowDays,
      minPayoutCentavos: centavos(SETTINGS.minPayoutPesos),
    },
  });
  report.created.push("settings");
}

/** Category name → id, creating the missing ones. */
export async function seedCategories(report: SeedReport): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  for (const { name, slug } of CATEGORIES) {
    const found = await prisma.category.findUnique({ where: { slug }, select: { id: true } });
    if (found) {
      report.existing.push(`category ${name}`);
      ids.set(name, found.id);
      continue;
    }
    // A category with the same name (any case) but another slug is reused, not duplicated.
    const sameName = await prisma.category.findFirst({
      where: { name: { equals: name, mode: "insensitive" } },
      select: { id: true },
    });
    if (sameName) {
      report.existing.push(`category ${name}`);
      ids.set(name, sameName.id);
      continue;
    }
    const created = await prisma.category.create({ data: { name, slug }, select: { id: true } });
    report.created.push(`category ${name}`);
    ids.set(name, created.id);
  }
  return ids;
}

/** The owner's user id, or null when the email belongs to someone else. */
export async function seedOwner(owner: SeedMerchant["owner"], password: string, report: SeedReport) {
  const found = await prisma.user.findUnique({
    where: { email: owner.email },
    select: { id: true, accounts: { where: { providerId: "credential" }, select: { password: true } } },
  });
  if (found) {
    const hash = found.accounts[0]?.password;
    if (!hash || !(await verifyPassword({ hash, password }))) {
      report.skipped.push(`${owner.email}: the account exists but SEED_DEMO_PASSWORD does not log it in`);
      return null;
    }
    report.existing.push(`account ${owner.email}`);
    return found.id;
  }

  const name = `${owner.firstName} ${owner.lastName}`;
  const { user } = await auth.api.signUpEmail({ body: { name, email: owner.email, password } });
  // The sign-up hook guesses the name from the email; use the real one from seed-data.
  await prisma.user.update({
    where: { id: user.id },
    data: { firstName: owner.firstName, lastName: owner.lastName, name },
  });
  report.created.push(`account ${owner.email}`);
  return user.id;
}

/** The merchant profile and its products, in one transaction. */
export async function seedMerchant(
  merchant: SeedMerchant,
  userId: string,
  categoryIds: Map<string, string>,
  report: SeedReport,
) {
  await prisma.$transaction(async (tx) => {
    let profile = await tx.merchantProfile.findUnique({ where: { userId }, select: { id: true } });
    if (profile) {
      report.existing.push(`store ${merchant.storeName}`);
    } else {
      const taken = await tx.merchantProfile.findFirst({
        where: {
          OR: [{ storeName: { equals: merchant.storeName, mode: "insensitive" } }, { slug: merchant.slug }],
        },
        select: { id: true },
      });
      if (taken) {
        report.skipped.push(`store ${merchant.storeName}: the name is used by another merchant`);
        return;
      }
      profile = await tx.merchantProfile.create({
        data: {
          userId,
          storeName: merchant.storeName,
          slug: merchant.slug,
          description: merchant.description,
          contactNumber: merchant.phone,
          gcashNumber: merchant.phone,
          status: merchant.status,
          approvedAt: merchant.status === "APPROVED" ? new Date() : null,
        },
        select: { id: true },
      });
      report.created.push(`store ${merchant.storeName} (${merchant.status})`);
    }

    if (merchant.products.length === 0) return;
    const existing = await tx.product.findMany({
      where: { slug: { in: merchant.products.map((p) => p.slug) } },
      select: { slug: true, merchantId: true },
    });
    const owners = new Map(existing.map((p) => [p.slug, p.merchantId]));
    const missing = merchant.products.filter((p) => {
      const owner = owners.get(p.slug);
      if (owner === undefined) return true;
      if (owner === profile.id) report.existing.push(`product ${p.slug}`);
      else report.skipped.push(`product ${p.slug}: the slug is used by another merchant`);
      return false;
    });
    if (missing.length === 0) return;

    await tx.product.createMany({
      data: missing.map((p) => ({
        merchantId: profile.id,
        slug: p.slug,
        name: p.name,
        description: p.description,
        categoryId: categoryIds.get(p.category)!,
        priceCentavos: centavos(p.price),
        stock: p.stock,
        commissionRateBps: bps(p.commission),
        imageUrls: [seedImageUrl(merchant.slug, p.slug)],
      })),
    });
    for (const p of missing) report.created.push(`product ${p.slug}`);
  });
}

/** The whole seed. */
export async function runSeed(password: string): Promise<SeedReport> {
  const report = newReport();
  await seedSettings(report);
  const categoryIds = await seedCategories(report);
  for (const merchant of MERCHANTS) {
    const userId = await seedOwner(merchant.owner, password, report);
    if (userId) await seedMerchant(merchant, userId, categoryIds, report);
  }
  return report;
}
