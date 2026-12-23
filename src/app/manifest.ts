import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return { name: "PEIRUMAN — Loja Oficial", short_name: "PEIRUMAN", description: "Loja online brasileira: moda, beleza, casa e tecnologia com Pix e envio para todo o Brasil.",
    start_url: "/", display: "standalone", background_color: "#ffffff", theme_color: "#000000", lang: "pt-BR",
    icons: [{ src: "/favicon.png", sizes: "512x512", type: "image/png" }] };
}
