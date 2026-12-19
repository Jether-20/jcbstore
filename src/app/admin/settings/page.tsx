import type { Metadata } from "next";
import { getSettings } from "@/lib/settings";
import { requireAdmin } from "@/server/auth/session";
import { bpsToInput } from "@/server/domain/money";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { RatesForm } from "./RatesForm";

export const metadata: Metadata = { title: "Settings" };

/** Platform fee and commission rates (US-33, FR-ADM-05). */
export default async function AdminSettingsPage() {
  await requireAdmin("/admin/settings");
  const settings = await getSettings();

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle className="text-xl">Rates</CardTitle>
          <CardDescription>
            New rates apply to orders paid after you save; past orders keep the rates locked when they were paid.
            Products with a commission outside a new range keep it until the merchant edits them.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <RatesForm
            saved={{
              platformFee: bpsToInput(settings.platformFeeBps),
              defaultCommission: bpsToInput(settings.defaultCommissionBps),
              minCommission: bpsToInput(settings.minCommissionBps),
              maxCommission: bpsToInput(settings.maxCommissionBps),
            }}
            updatedAt={settings.updatedAt.toISOString()}
          />
        </CardContent>
      </Card>
    </div>
  );
}
