/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ["better-sqlite3"],
  transpilePackages: ["cardano-tournament-protocol-off-chain"],
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
