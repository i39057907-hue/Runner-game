import { createFileRoute } from "@tanstack/react-router";
import Game from "@/game/Game";

// The game needs WebGL and audio, so this route renders in the browser only.
export const Route = createFileRoute("/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Beast Valley Run — 3D endless runner" },
      {
        name: "description",
        content:
          "Run through a mountain valley with a giant beast on your heels. Jump, slide, switch lanes and collect gold in this free 3D endless runner.",
      },
      { property: "og:title", content: "Beast Valley Run — 3D endless runner" },
      {
        property: "og:description",
        content: "Outrun the beast, grab the gold. A 3D endless runner you can play in your browser.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Game,
});
