import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

// All traffic encrypted: CSP upgrades any stray http subresource to https in
// production, HSTS pins browsers to https, and connect-src only allows
// https/wss (plus localhost backends in development).
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "media-src 'self' data: blob: https:",
  "font-src 'self' data:",
  isProd
    ? "connect-src 'self' https: wss:"
    : "connect-src 'self' https: wss: http://localhost:* http://127.0.0.1:* ws://localhost:*",
  "worker-src 'self' blob:",
  "frame-src 'self' blob: https:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isProd ? ["upgrade-insecure-requests"] : []),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  },
  ...(isProd
    ? [
        {
          key: "Strict-Transport-Security",
          value: "max-age=31536000; includeSubDomains",
        },
      ]
    : []),
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  compress: true,
  typescript: {
    ignoreBuildErrors: true,
  },
  transpilePackages: [
    "@univerjs/core",
    "@univerjs/design",
    "@univerjs/docs",
    "@univerjs/docs-ui",
    "@univerjs/drawing",
    "@univerjs/engine-formula",
    "@univerjs/engine-render",
    "@univerjs/sheets",
    "@univerjs/sheets-formula",
    "@univerjs/sheets-numfmt",
    "@univerjs/sheets-ui",
    "@univerjs/slides",
    "@univerjs/slides-ui",
    "@univerjs/ui",
  ],
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      {
        // Fingerprinted build assets are immutable: cache for a year.
        source: "/_next/static/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
    ];
  },
  async redirects() {
    return [
      { source: "/", destination: "/auth/login", permanent: false },
      { source: "/office/writer/:fileId", destination: "/office/univer/:fileId?kind=writer", permanent: false },
      { source: "/office/sheet/:fileId", destination: "/office/univer/:fileId?kind=sheet", permanent: false },
      { source: "/office/show/:fileId", destination: "/office/univer/:fileId?kind=show", permanent: false },
    ];
  },
};

export default nextConfig;
