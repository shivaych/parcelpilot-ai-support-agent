/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    serverComponentsExternalPackages: ["better-sqlite3"],
    // The SQLite file is opened via a runtime-computed path, which Next's
    // static file tracing can't detect — include it in every function bundle.
    outputFileTracingIncludes: {
      "/**/*": ["./data/parcelpilot.db"],
    },
  },
};

module.exports = nextConfig;
