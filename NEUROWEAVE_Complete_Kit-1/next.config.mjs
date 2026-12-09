/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "export",
  trailingSlash: true,
  basePath: "/NEUROWEAVE_Starter_Kit",
  assetPrefix: "/NEUROWEAVE_Starter_Kit/",
  images: { unoptimized: true },
};
export default nextConfig;
