import type { NextConfig } from "next";

/**
 * El sitio se exporta como HTML/CSS/JS estático (carpeta `out/`) para poder
 * desplegarlo gratis en GitHub Pages, Cloudflare Pages, Netlify o Vercel.
 * `NEXT_PUBLIC_BASE_PATH` permite servir el sitio bajo un subdirectorio
 * (por ejemplo, un proyecto de GitHub Pages).
 */
const basePath = process.env.NEXT_PUBLIC_BASE_PATH?.trim() || "";

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  ...(basePath ? { basePath } : {}),
  env: {
    NEXT_PUBLIC_BASE_PATH: basePath,
  },
};

export default nextConfig;
