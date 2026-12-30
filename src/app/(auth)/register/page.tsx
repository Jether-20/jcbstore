import type { Metadata } from "next";
import Link from "next/link";
import { safeNextPath } from "@/lib/validation/redirect";
import { redirect } from "next/navigation";
import { getVerifiedUser } from "@/server/auth/session";
import { RegisterForm } from "./RegisterForm";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Create account" };

export default async function RegisterPage(props: PageProps<"/register">) {
  const { next } = await props.searchParams;
  const nextPath = safeNextPath(next);

  // /register is for logged-out users only (docs/04-system-design.md section 6).
  // Checked against the database like the route guards: a revoked session still in the 5-minute
  // cookie cache must not bounce between this page and a protected one.
  if (await getVerifiedUser()) redirect(nextPath);

  return (
    <Card className="mx-auto max-w-sm">
      <CardHeader>
        <CardTitle className="text-xl">
          <h1>Create account</h1>
        </CardTitle>
        <CardDescription>Just your email and a password. You can edit your name later.</CardDescription>
      </CardHeader>
      <CardContent>
        <RegisterForm next={nextPath} />
      </CardContent>
      <CardFooter className="justify-center border-t p-4 text-muted-foreground">
        Already have an account?&nbsp;
        <Link href={`/login?next=${encodeURIComponent(nextPath)}`} className="font-medium text-foreground underline">
          Log in
        </Link>
      </CardFooter>
    </Card>
  );
}
