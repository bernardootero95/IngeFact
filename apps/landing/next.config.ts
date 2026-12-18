import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Sitio 100 % estatico (out/): lo sirve Caddy en el servidor, sin Node.
  // Ver deploy/README.md, seccion "Frontends".
  output: "export",
  // Sin servidor no hay optimizador de imagenes; las del sitio ya son chicas.
  images: { unoptimized: true },
};

export default nextConfig;
