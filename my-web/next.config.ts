import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["mssql", "msnodesqlv8"],
  turbopack: {
    root: process.cwd(),
  },
};

export default nextConfig;
