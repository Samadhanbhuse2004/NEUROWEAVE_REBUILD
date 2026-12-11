const isGitHubPages = process.env.GITHUB_PAGES === "true";

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  ...(isGitHubPages
    ? {
        output: "export",
        trailingSlash: true,
        basePath: "/NEUROWEAVE_REBUILD",
        images: { unoptimized: true },
      }
    : {}),
};

export default nextConfig;
