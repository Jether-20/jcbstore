import { redirect } from "next/navigation";
import { requireAffiliate } from "@/server/auth/session";

// /affiliate itself has no page: approved affiliates go to their dashboard, others are sent away by the guard.
export default async function AffiliateIndexPage() {
  await requireAffiliate();
  redirect("/affiliate/dashboard");
}
