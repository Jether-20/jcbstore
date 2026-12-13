import { AdminNav } from "@/components/admin/AdminNav";

// Dashboard layout for /admin/* (docs/05). The nav holds no data; each page still calls
// requireAdmin() itself (docs/04 Authorization), so access never depends on this layout.
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div className="flex flex-col gap-6 md:flex-row md:gap-8">
      <AdminNav />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
