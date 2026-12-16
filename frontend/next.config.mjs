import path from "node:path";
import { fileURLToPath } from "node:url";

const projectDir = path.dirname(fileURLToPath(import.meta.url));
const isGitHubPages = process.env.GITHUB_PAGES === "true";
// Keep streaming EEG rewrites on the same backend origin used by the
// /api/v1 route-handler proxy (auth, health and other API requests). If these
// origins differ, the browser can authenticate against one API while sending
// EEG uploads to another, producing misleading consent/session errors.
const configuredApiOrigin = (
  process.env.NEUROWEAVE_API_ORIGIN?.trim() ||
  process.env.INTERNAL_API_URL?.trim() ||
  "https://neuroweave-api-vive.onrender.com"
).replace(/\/+$/, "");
const internalApiUrl = configuredApiOrigin.replace(/\/api\/v1$/i, "") + "/api/v1";

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Retire legacy AI routes so saved links cannot expose stale assistant pages.
  async redirects() {
    return [
      { source: "/workspace", destination: "/workspaces", permanent: true },
      { source: "/workspace/:path*", destination: "/workspaces", permanent: true },
      { source: "/research-lab", destination: "/research", permanent: true },
      { source: "/research-lab/:path*", destination: "/research", permanent: true },
      { source: "/public-demo", destination: "/", permanent: false },
      { source: "/public-demo/:path*", destination: "/", permanent: false },
      { source: "/assistant", destination: "/guide", permanent: false },
      { source: "/assistant/:path*", destination: "/guide", permanent: false },
      { source: "/models", destination: "/guide", permanent: false },
      { source: "/models/:path*", destination: "/guide", permanent: false },
    ];
  },
  outputFileTracingRoot: path.resolve(projectDir, ".."),

  ...(isGitHubPages
    ? {
        output: "export",
        trailingSlash: true,
        basePath: "/NEUROWEAVE_REBUILD",
        images: { unoptimized: true },
      }
    : {
        // Keep larger multipart payloads out of Vercel Functions. These
        // requests stay same-origin in the browser but stream through the
        // platform rewrite directly to the FastAPI service.
        async rewrites() {
          return {
            afterFiles: [
              { source: "/api/v1/eeg/analyze", destination: `${internalApiUrl}/eeg/analyze` },
              { source: "/api/v1/uploads", destination: `${internalApiUrl}/uploads` },
              { source: "/api/v1/uploads/:path*", destination: `${internalApiUrl}/uploads/:path*` },
            ],
          };
        }
      }),
};

export default nextConfig;
