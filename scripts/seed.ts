/**
 * Seeds the admin account and the categories from docs/seed-data.md section 4.
 * Safe to re-run: everything is upserted.
 *
 * The old demo products had no merchant, so they were removed with the merchant_products migration
 * (US-08). US-09 seeds the full store from docs/seed-data.md: merchants, 45 products, accounts and
 * settings. Until then, approved merchants add products at /merchant/products.
 *
 * All demo accounts use the password in SEED_DEMO_PASSWORD (docs/seed-data.md section 1).
 *
 *   npm run db:seed
 */
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { slugify } from "@/server/domain/slug";

const ADMIN_EMAIL = "admin@jcbstore.test";

const CATEGORIES = [
  "Coffee",
  "Tea & Non-Coffee",
  "Cakes & Desserts",
  "Pastries & Bread",
  "Home & Living",
  "Fashion & Accessories",
  "Tech Accessories",
];

/** The demo password comes from the environment and is never hardcoded. */
function demoPassword(): string {
  const password = process.env.SEED_DEMO_PASSWORD ?? "";
  if (password.length < 8) {
    throw new Error("Set SEED_DEMO_PASSWORD (at least 8 characters) in .env.local before seeding.");
  }
  return password;
}

// `name` is required by Better Auth but is replaced by the user.create hook in src/lib/auth.ts,
// which derives first/last name from the email (FR-AUTH-02). US-09 sets seed names after creation.
async function createUser(name: string, email: string, password: string) {
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) return existing.id;
  const res = await auth.api.signUpEmail({ body: { name, email, password } });
  return res.user.id;
}

async function main() {
  const password = demoPassword();

  console.log("Making sure the admin account exists…");
  const adminId = await createUser("Admin Jcb", ADMIN_EMAIL, password);
  await prisma.user.update({ where: { id: adminId }, data: { role: "ADMIN" } });

  console.log("Seeding categories…");
  for (const name of CATEGORIES) {
    const slug = slugify(name);
    await prisma.category.upsert({ where: { slug }, update: {}, create: { name, slug } });
  }

  // The settings row is created by the merchant_products migration; make sure it exists.
  await prisma.setting.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });

  console.log(`Done. Admin login: ${ADMIN_EMAIL} (password: SEED_DEMO_PASSWORD).`);
}

main()
  .then(async () => {
    await prisma.$disconnect();
    process.exit(0);
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
