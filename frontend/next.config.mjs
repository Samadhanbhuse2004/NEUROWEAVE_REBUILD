import path from "node:path";
import { fileURLToPath } from "node:url";

const projectDir = path.dirname(fileURLToPath(import.meta.url));
const isGitHubPages = process.env.GITHUB_PAGES === "true";
const internalApiUrl = (
  process.env.INTERNAL_API_URL?.trim() ||
  "https://neuroweave-api-vive.onrender.com/api/v1"
).replace(/\/+$/, "");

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
    : {
        // Auth uses its dedicated Route Handler. Other API endpoints are proxied
        // directly to Render so multipart uploads do not cross browser origins.
        async rewrites() {
          return {
            afterFiles: [
              {
                source: "/api/v1/:path*",
                destination: `${internalApiUrl}/:path*`,
              },
            ],
          };
        },
      }),
};

export default nextConfig;
