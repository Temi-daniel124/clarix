/**
 * The site's own address and whether search engines may index it (D047, BUILD-PLAN 2.2).
 *
 * Every absolute URL Clarix writes (canonical links, the sitemap, robots.txt, the Open Graph card)
 * starts from `siteUrl()`, so the day a domain is bought only `NEXT_PUBLIC_SITE_URL` changes.
 *
 * - **Production:** `NEXT_PUBLIC_SITE_URL`, else the project's production address Vercel provides.
 * - **Preview:** the deployment's own branch address, so a link preview of a Preview URL fetches the
 *   card from that Preview and not from Production, which may not have it yet. Previews are never
 *   indexed, so they carry no canonical claim on the real site.
 * - **Local:** `NEXT_PUBLIC_SITE_URL`, else `http://localhost:3000`.
 */

type Env = Record<string, string | undefined>;

export function siteUrl(env: Env = process.env): string {
  const configured = clean(env.NEXT_PUBLIC_SITE_URL);

  if (env.VERCEL_ENV === "production") {
    return configured ?? https(env.VERCEL_PROJECT_PRODUCTION_URL) ?? "http://localhost:3000";
  }
  if (env.VERCEL_ENV === "preview") {
    return https(env.VERCEL_BRANCH_URL) ?? https(env.VERCEL_URL) ?? configured ?? "http://localhost:3000";
  }
  return configured ?? "http://localhost:3000";
}

/** Only Production is indexed. Previews and local servers say `noindex` and `Disallow: /` (D047). */
export function isIndexable(vercelEnv: string | undefined = process.env.VERCEL_ENV): boolean {
  return vercelEnv === "production";
}

/** The `robots` metadata for every signed-in area: never indexed, whatever the deployment. */
export const PRIVATE_ROBOTS = { index: false, follow: false } as const;

function clean(value: string | undefined): string | undefined {
  const trimmed = value?.trim().replace(/\/+$/, "");
  return trimmed ? trimmed : undefined;
}

function https(host: string | undefined): string | undefined {
  const value = clean(host);
  if (!value) return undefined;
  return /^https?:\/\//.test(value) ? value : `https://${value}`;
}

/** The pages anyone may read without signing in: the sitemap lists these and nothing else. */
export const PUBLIC_PATHS = ["/", "/signup", "/login", "/privacy"] as const;

/**
 * Every area behind sign-in, plus the Preview-only pages. robots.txt disallows them on Production
 * (D047); their layouts also say `noindex`, so a link from elsewhere cannot get one indexed.
 */
export const PRIVATE_PATHS = [
  "/dashboard",
  "/cooperatives",
  "/loans",
  "/profile",
  "/notifications",
  "/help",
  "/more",
  "/onboarding",
  "/admin",
  "/officer",
  "/platform",
  "/invite",
  "/verify",
  "/reset-password",
  "/offline",
  "/dev",
] as const;
