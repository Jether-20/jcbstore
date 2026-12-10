import type { Metadata } from "next";
import Link from "next/link";
import { safeNextPath } from "@/lib/validation/redirect";
import { LoginForm } from "./LoginForm";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage(props: PageProps<"/login">) {
  const { next } = await props.searchParams;
  const nextPath = safeNextPath(next);

  return (
    <div className="mx-auto max-w-sm space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">Log in</CardTitle>
          <CardDescription>Welcome back to JCBSTORE.</CardDescription>
        </CardHeader>
        <CardContent>
          <LoginForm next={nextPath} />
        </CardContent>
        <CardFooter className="justify-center border-t p-4 text-muted-foreground">
          New here?&nbsp;
          <Link
            href={`/register?next=${encodeURIComponent(nextPath)}`}
            className="font-medium text-foreground underline"
          >
            Create an account
          </Link>
        </CardFooter>
      </Card>
    </div>
  );
}
