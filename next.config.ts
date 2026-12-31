import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Lets the dev server serve HMR and dev assets when opened from a phone/another
  // device on the LAN. Update this if your machine's local IP changes.
  allowedDevOrigins: ["127.0.0.1", "localhost", "192.168.1.16", "192.168.1.6"],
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
