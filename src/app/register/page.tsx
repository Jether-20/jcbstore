import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm } from "@/components/AuthForm";
import { registerAction } from "@/lib/actions";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Create account" };

export default async function RegisterPage(props: PageProps<"/register">) {
  const { next } = await props.searchParams;
  const nextPath = typeof next === "string" ? next : "/";

  return (
    <Card className="mx-auto max-w-sm">
      <CardHeader>
        <CardTitle className="text-xl">Create account</CardTitle>
        <CardDescription>Shop, track orders and join the affiliate program.</CardDescription>
      </CardHeader>
      <CardContent>
        <AuthForm action={registerAction} mode="register" next={nextPath} />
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
