import type { NextConfig } from "next";
import withPWA from "next-pwa";
const upstream = (name: string, port: number) => (process.env[name] || `http://localhost:${port}`).replace(/\/+$/, "");
const nextConfig: NextConfig = {
  skipTrailingSlashRedirect: true,
  images: { domains: ["localhost", "pclub.in"] },
  async redirects() {
    return [
      { source: "/stats", destination: "/students/stats", permanent: false },
      { source: "/info", destination: "/students/info", permanent: false },
      { source: "/profile", destination: "/", permanent: false },
      { source: "/students/puppylove-tnc", destination: "/puppylove-tnc", permanent: false },
    ];
  },
  async rewrites() {
    const auth = upstream("AUTH_INTERNAL_URL", 8080);
    return [
      ...["auth", "profile", "user"].map(route => ({ source: `/api/${route}/:path*`, destination: `${auth}/api/${route}/:path*` })),
      { source: "/api/maps/:path*", destination: `${upstream("MAPS_INTERNAL_URL", 8081)}/api/maps/:path*` },
      { source: "/api/assets/:path*", destination: `${upstream("ASSETS_INTERNAL_URL", 8082)}/:path*` },
      { source: "/api/search", destination: `${upstream("SEARCH_INTERNAL_URL", 8083)}/api/search/` },
      { source: "/api/search/:path*", destination: `${upstream("SEARCH_INTERNAL_URL", 8083)}/api/search/:path*` },
      { source: "/api/puppylove/:path*", destination: `${upstream("PUPPYLOVE_INTERNAL_URL", 8084)}/api/puppylove/:path*` },
      { source: "/auth/api/:path*", destination: `${auth}/api/:path*` },
      { source: "/students/api/search", destination: `${upstream("SEARCH_INTERNAL_URL", 8083)}/api/search/` },
      { source: "/students/api/:path*", destination: `${upstream("SEARCH_INTERNAL_URL", 8083)}/api/:path*` },
    ];
  },
};
export default withPWA({
  dest: "public",
  disable: process.env.NODE_ENV === "development",
  register: true,
  skipWaiting: true,
  cacheStartUrl: false,
  // Never persist account-specific pages or API responses in the service worker.
  runtimeCaching: [],
})(nextConfig);
