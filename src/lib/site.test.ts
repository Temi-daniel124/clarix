import { describe, expect, it } from "vitest";
import { isIndexable, siteUrl } from "./site";

describe("siteUrl", () => {
  it("uses NEXT_PUBLIC_SITE_URL on Production, without a trailing slash", () => {
    expect(
      siteUrl({
        VERCEL_ENV: "production",
        NEXT_PUBLIC_SITE_URL: "https://clarix.ng/",
        VERCEL_PROJECT_PRODUCTION_URL: "clarix.vercel.app",
      }),
    ).toBe("https://clarix.ng");
  });

  it("falls back to Vercel's production address when no site URL is set", () => {
    expect(siteUrl({ VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "clarix.vercel.app" })).toBe(
      "https://clarix.vercel.app",
    );
  });

  it("uses the Preview's own branch address, so its link preview finds its own card", () => {
    expect(
      siteUrl({
        VERCEL_ENV: "preview",
        NEXT_PUBLIC_SITE_URL: "https://clarix.ng",
        VERCEL_BRANCH_URL: "clarix-git-r2-x.vercel.app",
        VERCEL_URL: "clarix-abc123.vercel.app",
      }),
    ).toBe("https://clarix-git-r2-x.vercel.app");
    expect(siteUrl({ VERCEL_ENV: "preview", VERCEL_URL: "clarix-abc123.vercel.app" })).toBe(
      "https://clarix-abc123.vercel.app",
    );
  });

  it("uses the configured URL locally, else localhost", () => {
    expect(siteUrl({ NEXT_PUBLIC_SITE_URL: "http://localhost:3100" })).toBe("http://localhost:3100");
    expect(siteUrl({})).toBe("http://localhost:3000");
    expect(siteUrl({ NEXT_PUBLIC_SITE_URL: "   " })).toBe("http://localhost:3000");
  });
});

describe("isIndexable", () => {
  it("is true on Production only", () => {
    expect(isIndexable("production")).toBe(true);
    expect(isIndexable("preview")).toBe(false);
    expect(isIndexable("development")).toBe(false);
    expect(isIndexable(undefined)).toBe(false);
  });
});
