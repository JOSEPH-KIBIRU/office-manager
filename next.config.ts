import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

const nextConfig: NextConfig = {
  // Do not advertise the framework in response headers.
  poweredByHeader: false,
  // Canonical URLs never end with a slash. Middleware issues the 301 so the
  // redirect stays explicit rather than relying on a framework default.
  trailingSlash: false,
  skipTrailingSlashRedirect: true,
  serverExternalPackages: ["better-sqlite3", "pdfjs-dist", "xlsx"],
  outputFileTracingIncludes: {
    "/api/accounting/bank/pdf": [
      "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs",
      "./node_modules/pdfjs-dist/standard_fonts/**",
    ],
    // LCMS AI import reads PDFs through pdfjs-dist; the worker and standard
    // fonts are loaded dynamically and must be traced into this function.
    "/api/lcms/ai/extract": [
      "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs",
      "./node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs",
      "./node_modules/pdfjs-dist/standard_fonts/**",
    ],
  },
  async redirects() {
    return [
      // The vendor list is no longer public; keep old links working without
      // republishing the information.
      {
        source: "/subprocessors",
        destination: "/security",
        statusCode: 301,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Clickjacking protection: never allow this site to be framed.
          { key: "X-Frame-Options", value: "DENY" },
          // The full, nonce-based Content-Security-Policy is set in middleware.
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
        ],
      },
    ];
  },
};

export default withSentryConfig(nextConfig, {
  // Source-map upload only runs when a Sentry auth token is present; otherwise
  // the build proceeds normally and nothing is uploaded.
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: true,
  telemetry: false,
  sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN },
});

