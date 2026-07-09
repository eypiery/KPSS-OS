import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Bölüm 23.2 — bundle boyutu: yalnızca gerçekten kullanılan alt-modülleri
  // paketler (barrel dosyası üzerinden tree-shake edilemeyen kısımları önler).
  experimental: {
    optimizePackageImports: ["recharts", "lucide-react"],
  },
};

export default nextConfig;
