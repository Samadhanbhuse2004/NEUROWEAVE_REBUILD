const isGitHubPages = process.env.GITHUB_PAGES === "true";

const nextConfig = {
  output: "export",
  trailingSlash: true,
  ...(isGitHubPages
    ? { basePath: "/NEUROWEAVE_Complete_Kit-1" }
    : {}),
};

export default nextConfig;
