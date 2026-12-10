import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import type { Role } from "@/lib/db";

export type User = {
  id: string;
  email: string;
  name: string;
  firstName: string;
  lastName: string | null;
  role: Role;
};

/** The signed-in user (via Better Auth), or null. Memoised per request. */
export const getCurrentUser = cache(async (): Promise<User | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const { id, email, name, firstName, lastName, role } = session.user;
  return {
    id,
    email,
    name,
    firstName: firstName ?? name,
    lastName: lastName ?? null,
    role: role === "ADMIN" ? "ADMIN" : "CUSTOMER",
  };
});

export async function requireUser(next = "/"): Promise<User> {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);
  return user;
}

export async function requireAdmin(): Promise<User> {
  const user = await requireUser("/admin");
  if (user.role !== "ADMIN") redirect("/");
  return user;
}
