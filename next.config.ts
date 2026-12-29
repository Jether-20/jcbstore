import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Do not tell visitors what the site runs on (TS-09).
  poweredByHeader: false,
  // No other site may show these pages in a frame (TS-12b): clickjacking, and referral cookies set
  // from hidden frames. X-Frame-Options is for browsers without frame-ancestors.
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          // TS-09: browsers never guess a file's type, and other sites see only our domain, not the
          // page (order numbers are in URLs).
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
  images: {
    // Product images (US-08) and profile pictures (US-03b): seeded files in /public, local uploads
    // in development, and our Vercel Blob store. Nothing else is optimized.
    localPatterns: [
      { pathname: "/images/**", search: "" },
      { pathname: "/uploads/products/**", search: "" },
      { pathname: "/uploads/avatars/**", search: "" },
    ],
    remotePatterns: [
      { protocol: "https", hostname: "*.public.blob.vercel-storage.com", pathname: "/products/**", search: "" },
      { protocol: "https", hostname: "*.public.blob.vercel-storage.com", pathname: "/avatars/**", search: "" },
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
