/**
 * Asks `pg` for full certificate checks by name. Neon's URLs use `sslmode=require`, which `pg` v8
 * already treats as `verify-full` but warns about on every cold start, because `pg` v9 will make
 * `require` weaker. Saying `verify-full` keeps today's behaviour and silences the warning.
 */
export function withVerifiedSsl(url: string | undefined): string | undefined {
  if (!url) return url;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return url;
  }
  const mode = parsed.searchParams.get("sslmode");
  if (mode === "prefer" || mode === "require" || mode === "verify-ca") {
    parsed.searchParams.set("sslmode", "verify-full");
  }
  return parsed.toString();
}
