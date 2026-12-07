import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm } from "@/components/AuthForm";
import { loginAction } from "@/lib/actions";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage(props: PageProps<"/login">) {
  const { next } = await props.searchParams;
  const nextPath = typeof next === "string" ? next : "/";

  return (
    <div className="mx-auto max-w-sm space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">Log in</CardTitle>
          <CardDescription>Welcome back to JCBSTORE.</CardDescription>
        </CardHeader>
        <CardContent>
          <AuthForm action={loginAction} mode="login" next={nextPath} />
        </CardContent>
        <CardFooter className="justify-center border-t p-4 text-muted-foreground">
          New here?&nbsp;
          <Link href={`/register?next=${encodeURIComponent(nextPath)}`} className="font-medium text-foreground underline">
            Create an account
          </Link>
        </CardFooter>
      </Card>
      <div className="rounded-xl border border-dashed p-4 text-xs text-muted-foreground">
        <p className="mb-2 font-semibold text-foreground">Demo accounts</p>
        <ul className="space-y-1 font-mono">
          <li>admin@jcbstore.dev / admin1234</li>
          <li>affiliate@jcbstore.dev / demo1234</li>
          <li>customer@jcbstore.dev / demo1234</li>
        </ul>
      </div>
    </div>
  );
}
