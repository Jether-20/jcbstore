import { AdminNav } from "@/components/admin/AdminNav";
import { countPendingMerchants } from "@/lib/merchants";
import { countPendingAffiliates } from "@/lib/affiliates";
import { checkAdmin } from "@/server/auth/session";

// Dashboard layout for /admin/* (docs/05). Each page still calls requireAdmin() itself
// (docs/04 Authorization), so access never depends on this layout. The pending counts are
// read only for an admin, so nobody else ever receives it.
export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const { decision } = await checkAdmin();
  const [pendingMerchants, pendingAffiliates] =
    decision === "allow" ? await Promise.all([countPendingMerchants(), countPendingAffiliates()]) : [0, 0];
  return (
    <div className="flex flex-col gap-6 md:flex-row md:gap-8">
      <AdminNav pendingMerchants={pendingMerchants} pendingAffiliates={pendingAffiliates} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
