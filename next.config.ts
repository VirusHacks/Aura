import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Self-contained server bundle for the Lambda deployment (infra/web).
  output: "standalone",
  // Set by cloud/scripts/deploy.sh when the site runs without CloudFront: hashed
  // build assets are then served from S3 instead of the web Lambda.
  assetPrefix: process.env.NEXT_ASSET_PREFIX || undefined,
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  // The 3D map moved from /simulation to /map; keep old links and bookmarks working.
  async redirects() {
    return [{ source: "/simulation", destination: "/map", permanent: true }];
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
