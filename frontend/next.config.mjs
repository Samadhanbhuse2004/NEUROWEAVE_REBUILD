import path from "node:path";
import { fileURLToPath } from "node:url";

const projectDir = path.dirname(fileURLToPath(import.meta.url));
const isGitHubPages = process.env.GITHUB_PAGES === "true";
const internalApiUrl = process.env.INTERNAL_API_URL?.trim().replace(/\/+$/, "");

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  outputFileTracingRoot: path.resolve(projectDir, ".."),

  ...(isGitHubPages
    ? {
        output: "export",
        trailingSlash: true,
        basePath: "/NEUROWEAVE_REBUILD",
        images: { unoptimized: true },
      }
    : internalApiUrl
      ? {
          // Keep browser API calls same-origin so the session cookie is first-party.
          async rewrites() {
            // Auth has a small dedicated Route Handler that safely forwards the
            // upstream Origin; remaining API routes proxy directly for large uploads.
            return {
              afterFiles: [
                {
                  source: "/api/v1/:path*",
                  destination: `${internalApiUrl}/:path*`,
                },
              ],
            };
          },
        }
      : {}),
};

export default nextConfig;
