import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { requireUser } from "@/server/auth/session";
import { ProfileForm } from "./ProfileForm";
import { AvatarForm } from "./AvatarForm";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Profile" };

// US-03 / US-03a / US-03b: picture, names and personal information. The email is shown but cannot be changed.
// Personal information is visible only to the user (and admins, NFR-SEC-08).
export default async function ProfilePage() {
  const user = await requireUser();
  const info = await prisma.user.findUniqueOrThrow({
    where: { id: user.id },
    select: { firstName: true, middleName: true, lastName: true, birthDate: true, maritalStatus: true },
  });

  return (
    <Card className="mx-auto max-w-md">
      <CardHeader>
        <CardTitle className="text-xl">
          <h1>Personal information</h1>
        </CardTitle>
        <CardDescription>Only you and JCBSTORE admins can see this.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <AvatarForm name={user.name} image={user.image} />
        <dl className="space-y-1">
          <dt className="text-sm font-medium">Email</dt>
          <dd className="text-muted-foreground">{user.email}</dd>
        </dl>
        <ProfileForm
          saved={{
            firstName: info.firstName,
            middleName: info.middleName ?? "",
            lastName: info.lastName ?? "",
            // Stored as a DATE; Prisma returns midnight UTC, so the ISO day is the stored day.
            birthDate: info.birthDate ? info.birthDate.toISOString().slice(0, 10) : "",
            maritalStatus: info.maritalStatus ?? "",
          }}
        />
      </CardContent>
    </Card>
  );
}
