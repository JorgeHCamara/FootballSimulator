import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "FootSimu – Football Simulator",
    short_name: "FootSimu",
    description: "Free football simulator for the Premier League, La Liga, Bundesliga, Serie A, Ligue 1 and Brasileirão.",
    start_url: "/",
    display: "standalone",
    background_color: "#0c0e11",
    theme_color: "#0c0e11",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
    ],
  };
}
