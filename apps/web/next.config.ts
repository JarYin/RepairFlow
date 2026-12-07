import path from "node:path";
import type { NextConfig } from "next";

// Without this, Next guesses the root from the lockfiles it finds, and files
// outside apps/web such as packages/contracts may fall outside what it traces.
const workspaceRoot = path.join(__dirname, "../..");

// On Vercel the root vercel.json routes /api/* to the api service, so API_ORIGIN
// is unset there and Next adds no rewrite. Anywhere else (next dev, Playwright,
// stack:up) Next proxies /api/* itself: to API_ORIGIN, or to localhost:4000 in dev.
function resolveApiOrigin(): string | undefined {
  const configured = process.env.API_ORIGIN;
  if (configured) return new URL(configured).origin;
  if (process.env.NODE_ENV === "development") return "http://localhost:4000";
  return undefined;
}

const nextConfig: NextConfig = {
  // cacheComponents stays off: the nonce Content-Security-Policy in src/proxy.ts needs
  // every page rendered per request, and the two do not work together (ADR-0004).
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
    ];
  },
  outputFileTracingRoot: workspaceRoot,
  turbopack: {
    root: workspaceRoot,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // Next reads this while building, so the target is fixed in the build output.
  async rewrites() {
    const apiOrigin = resolveApiOrigin();
    if (!apiOrigin) return [];
    return [
      {
        source: "/api/:path*",
        destination: `${apiOrigin}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
