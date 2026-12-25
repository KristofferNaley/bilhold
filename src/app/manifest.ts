import type { MetadataRoute } from "next";

/** Gjør at appen kan legges på Hjem-skjermen. Den åpner rett i hurtigregistreringen. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Bilhold",
    short_name: "Bilhold",
    description: "Loggbok og økonomi for bilene dine",
    lang: "nb",
    id: "/",
    scope: "/",
    start_url: "/registrer",
    display: "standalone",
    background_color: "#f4efe6",
    theme_color: "#23211d",
    icons: [
      { src: "/ikoner/ikon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/ikoner/ikon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
