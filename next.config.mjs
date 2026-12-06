import { fileURLToPath } from "node:url";

/** @type {import("next").NextConfig} */
const nextConfig = {
  // A package-lock.json higher up the disk would otherwise be taken as the root.
  turbopack: { root: fileURLToPath(new URL(".", import.meta.url)) },
  // Solana and Anchor libraries run as plain Node modules in the API routes.
  serverExternalPackages: ["@pm-amm/sdk", "@anchor-lang/core", "@solana/web3.js", "@solana/spl-token"],
};

export default nextConfig;
