import type { NextConfig } from "next";

const backendUrl = process.env.BACKEND_URL ?? "http://localhost:8000";
const lanHost = process.env.DAYFLOW_LAN_HOST?.trim();

const nextConfig: NextConfig = {
  // The development badge overlaps mobile forms and is not part of DayFlow UI.
  devIndicators: false,
  // Next.js dev mode rejects its client/HMR requests when the page was opened
  // from another host unless that exact LAN host is explicitly trusted.
  allowedDevOrigins: lanHost ? [lanHost] : [],
  // Django/DRF endpoints use trailing slashes. Preserve them so POST bodies are
  // forwarded directly instead of being intercepted by Next.js with a 308.
  skipTrailingSlashRedirect: true,
  async rewrites() {
    return [
      // API requests are handled by app/api/[...path]/route.ts. Keeping the
      // proxy in application code lets us preserve cookies/CSRF headers and
      // fail with a bounded 504 instead of leaving a browser fetch pending.
      // Admin routes are slash-terminated too. This also keeps an empty
      // wildcard at /admin/ from being proxied to Django as /admin.
      { source: "/admin/:path*", destination: `${backendUrl}/admin/:path*/` },
      { source: "/static/:path*", destination: `${backendUrl}/static/:path*` },
      { source: "/media/:path*", destination: `${backendUrl}/media/:path*` }
    ];
  }
};

export default nextConfig;
