import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  plugins: [{
    name: "tower-offline",
    apply: "build",
    closeBundle() {
      const dir = resolve("dist");
      const assets = readdirSync(resolve(dir, "assets")).sort().map((file) => "./assets/" + file);
      const precache = ["./index.html", "./features.html", "./how-to-play.html", "./privacy.html", "./architecture.html", "./alder-icon.svg", "./alder-logo.svg", "./alder-icon.png", "./manifest.webmanifest", ...assets];
      const id = assets.join(",").replace(/[^a-z0-9]/gi, "");
      const template = readFileSync("scripts/build/service-worker.js", "utf8");
      writeFileSync(resolve(dir, "sw.js"), template
        .replace('"__PRE_CACHE__"', JSON.stringify(precache))
        .replace('"__BUILD__"', JSON.stringify(id)));
    }
  }],
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 3600,
    rollupOptions: {
      input: {
        main: resolve("index.html"),
        features: resolve("features.html"),
        howToPlay: resolve("how-to-play.html"),
        privacy: resolve("privacy.html"),
        architecture: resolve("architecture.html"),
      },
      output: {
        manualChunks(id) {
          if (id.includes("@dimforge/rapier2d")) return "rapier-physics";
          if (id.includes("node_modules/react") || id.includes("node_modules/scheduler")) return "react-vendor";
          if (id.includes("/src/controller/siteInfo")) return "site-info";
          if (id.includes("/src/model/data/")) return "airport-data";
          if (id.includes("/src/view/assets/svgs/aircraft/") || id.includes("/src/view/assets/svgs/airlines/") || id.includes("/src/view/assets/fleetShowcase")) return "fleet-svgs";
          if (id.includes("/src/view/assets/")) return "svg-assets";
          if (id.includes("/src/model/")) return "model-engine";
          if (id.includes("/src/view/canvas/")) return "view-canvas";
        },
      },
    },
  },
});
