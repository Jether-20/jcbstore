import type { Metadata } from "next";
import { requireUser } from "@/server/auth/session";
import { ProfileForm } from "./ProfileForm";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Profile" };

// US-03: edit first and last name. The email is shown but cannot be changed.
export default async function ProfilePage() {
  const user = await requireUser();

  return (
    <Card className="mx-auto max-w-md">
      <CardHeader>
        <CardTitle className="text-xl">Profile</CardTitle>
        <CardDescription>Your name as shown on JCBSTORE.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <dl className="space-y-1">
          <dt className="text-sm font-medium">Email</dt>
          <dd className="text-muted-foreground">{user.email}</dd>
        </dl>
        <ProfileForm firstName={user.firstName} lastName={user.lastName ?? ""} />
      </CardContent>
    </Card>
  );
}
