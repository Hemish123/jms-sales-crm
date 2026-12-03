import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Server-only packages that should not be bundled.
  serverExternalPackages: ["pdf-lib", "docxtemplater", "pizzip", "nodemailer", "postgres", "@azure/storage-blob"],
  experimental: {
    serverActions: { bodySizeLimit: "15mb" },
  },
};

export default nextConfig;
