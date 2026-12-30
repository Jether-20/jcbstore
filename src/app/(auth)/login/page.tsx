import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { safeNextPath } from "@/lib/validation/redirect";
import { getVerifiedUser } from "@/server/auth/session";
import { LoginForm } from "./LoginForm";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage(props: PageProps<"/login">) {
  const { next } = await props.searchParams;
  const nextPath = safeNextPath(next);

  // /login is for logged-out users only (docs/04-system-design.md section 6).
  // Checked against the database like the route guards: a revoked session still in the 5-minute
  // cookie cache must not bounce between this page and a protected one.
  if (await getVerifiedUser()) redirect(nextPath);

  return (
    <Card className="mx-auto max-w-sm">
      <CardHeader>
        <CardTitle className="text-xl">
          <h1>Log in</h1>
        </CardTitle>
        <CardDescription>Welcome back to JCBSTORE.</CardDescription>
      </CardHeader>
      <CardContent>
        <LoginForm next={nextPath} />
      </CardContent>
      <CardFooter className="justify-center border-t p-4 text-muted-foreground">
        New here?&nbsp;
        <Link href={`/register?next=${encodeURIComponent(nextPath)}`} className="font-medium text-foreground underline">
          Create an account
        </Link>
      </CardFooter>
    </Card>
  );
}
