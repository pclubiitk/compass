import type { NextConfig } from "next";
import withPWA from "next-pwa";
const SEARCH_URL = process.env.NEXT_PUBLIC_SEARCH_DOMAIN;

const nextConfig: NextConfig = {
  /* config options here */

  images: {
    // FIXME(prod): comment or false this in prod, used to fetch images hosted on localhost during dev
    // dangerouslyAllowLocalIP: true,
    domains: ["localhost", "pclub.in"],
  },
  turbopack: {
    root: "./",
  },
  async rewrites() {
    // In production nginx sends /students directly to the search frontend.
    // Rewriting it to the same public URL here makes the Compass app proxy
    // back through itself if the request ever reaches port 3001.
    if (!SEARCH_URL?.startsWith("http://localhost:")) {
      return [];
    }

    return {
      // Both apps emit paths such as /_next/static/chunks/webpack.js.
      // Use Search's runtime before checking for a file in Compass.
      beforeFiles: [
        {
          source: "/_next/:path*",
          has: [
            {
              type: "header",
              key: "referer",
              value: ".*/students(?:[/?].*)?$",
            },
          ],
          destination: `${SEARCH_URL}/_next/:path*`,
        },
      ],
      afterFiles: [
        {
          source: "/students/:path*",
          destination: `${SEARCH_URL}/:path*`,
        },
      ],
    };
  },
};

export default withPWA({
  dest: "public",
  register: true,
  skipWaiting: true,
})(nextConfig);
