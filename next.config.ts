import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // ⚡ DOCKER SUPPORT: Required for lightweight container images
  output: 'standalone',

  // [WEB-752] Tree-shaking selectivo para paquetes de UI pesados.
  // Lighthouse detectó 600ms de JS sin usar por imports no optimizados de lucide-react.
  // Requiere Next.js ≥14.1. Compatible con output: 'standalone'.
  experimental: {
    optimizePackageImports: ['lucide-react', 'sonner'],
  },

  // 🛡️ EXTERNAL PACKAGES: Prevents bundler from obfuscating firebase-admin (REDUNDANT BASE DEEP)
  // exceljs: Turbopack genera externals hasheados para sus transitivas CJS (rimraf) y el
  // resolver de Cloud Run no los mapea a /workspace/node_modules; se deja require() nativo.
  serverExternalPackages: ['firebase-admin', 'firebase-admin/app', 'firebase-admin/firestore', 'exceljs'],

  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'res.cloudinary.com',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'firebasestorage.googleapis.com',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'dismerca.com',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'motos-api.auteco.com.co',
        port: '',
        pathname: '/**',
      },
    ],
  },
  typescript: {
    // !! WARN !!
    // Dangerously allow production builds to successfully complete even if
    // your project has type errors.
    // !! WARN !!
    ignoreBuildErrors: true,
  },
  // Ensure we don't try to access FS for map files in prod if not needed
  productionBrowserSourceMaps: false,
};

export default nextConfig;
