import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: [],
  experimental: {
    // Keep the SSE routes warm and never cache them.
    staleTimes: { dynamic: 0, static: 0 },
  },
};

export default nextConfig;
