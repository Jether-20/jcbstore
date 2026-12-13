import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    // Product images (US-08): seeded files in /public, local uploads in development, and our
    // Vercel Blob store. Nothing else is optimized.
    localPatterns: [
      { pathname: "/images/**", search: "" },
      { pathname: "/uploads/products/**", search: "" },
    ],
    remotePatterns: [
      { protocol: "https", hostname: "*.public.blob.vercel-storage.com", pathname: "/products/**", search: "" },
    ],
  },
  experimental: {
    serverActions: {
      // One product image per request, at most 4 MB (US-08). Vercel's request limit is 4.5 MB.
      bodySizeLimit: "5mb",
    },
  },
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
