import type { NextConfig } from "next";

// Flere bilder à maks 15 MB kan sendes i ett skjema
const MAKS_BODY = "64mb";

const nextConfig: NextConfig = {
  serverExternalPackages: ["sharp", "pg", "heic-convert", "web-push"],
  poweredByHeader: false,
  // Appen er eksponert via Cloudflare-tunnel; enkle sikkerhetsheadere på alle svar
  async headers() {
    return [
      {
        // Opplastede filer kan vises i en iframe på egen side (PDF-visning i dokumentvisningen)
        source: "/api/filer/:path*",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
        ],
      },
      {
        source: "/((?!api/filer).*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "Permissions-Policy", value: "camera=(self), geolocation=(), microphone=()" },
        ],
      },
    ];
  },
  experimental: {
    serverActions: { bodySizeLimit: MAKS_BODY },
    proxyClientMaxBodySize: MAKS_BODY,
  },
};

export default nextConfig;
