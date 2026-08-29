import path from "node:path";
import { fileURLToPath } from "node:url";

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));

/** @type {import("next").NextConfig} */
const nextConfig = {
  outputFileTracingRoot: currentDirectory,
  async rewrites() {
    // Local Express backend is dev-only. Production uses Next.js API routes on Vercel.
    if (process.env.NODE_ENV !== "development") {
      return [];
    }

    const backendPort = process.env.BACKEND_PORT || process.env.PORT || 4000;

    return [
      {
        source: "/api/generate",
        destination: `http://127.0.0.1:${backendPort}/api/generate`,
      },
      {
        source: "/api/evaluate",
        destination: `http://127.0.0.1:${backendPort}/api/evaluate`,
      },
      {
        source: "/api/pregenerate/:path*",
        destination: `http://127.0.0.1:${backendPort}/api/pregenerate/:path*`,
      },
      {
        source: "/api/finalreport/:path*",
        destination: `http://127.0.0.1:${backendPort}/api/finalreport/:path*`,
      },
    ];
  },
};

export default nextConfig;
