import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";

const repoRoot = import.meta.dirname;
const srcRoot = resolve(repoRoot, "src");
const distRoot = resolve(repoRoot, "dist");

/** Each HTML entry lives in its own src/pages/<folder>/index.html folder. */
const PAGE_ENTRIES = [
  { key: "main", folder: "home", output: "index.html" },
  { key: "features", folder: "features", output: "features.html" },
  { key: "howToPlay", folder: "how-to-play", output: "how-to-play.html" },
  { key: "privacy", folder: "privacy", output: "privacy.html" },
  { key: "architecture", folder: "architecture", output: "architecture.html" },
  { key: "buildAirport", folder: "build-airport", output: "build-airport.html" },
] as const;

const DEV_HTML_REWRITES: Readonly<Record<string, string>> = Object.fromEntries(
  PAGE_ENTRIES.flatMap(({ folder, output }) => {
    const nested = `/pages/${folder}/index.html`;
    const clean = output === "index.html" ? ["/", "/index.html"] : [`/${output}`];
    return clean.map((url) => [url, nested] as const);
  }),
);

function pageEntryPlugin(): Plugin {
  return {
    name: "page-entries",
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (req.url) {
          const [pathname, query = ""] = req.url.split("?");
          const target = DEV_HTML_REWRITES[pathname];
          if (target) req.url = query ? `${target}?${query}` : target;
        }
        next();
      });
    },
    closeBundle() {
      // Vite emits nested HTML for nested sources; flatten back to root-level page URLs.
      for (const { folder, output } of PAGE_ENTRIES) {
        const nested = resolve(distRoot, "pages", folder, "index.html");
        if (!existsSync(nested)) continue;
        const html = readFileSync(nested, "utf8").replaceAll('"../../', '"./');
        writeFileSync(resolve(distRoot, output), html);
        rmSync(resolve(distRoot, "pages", folder), { recursive: true, force: true });
      }
      const pagesDir = resolve(distRoot, "pages");
      if (existsSync(pagesDir) && readdirSync(pagesDir).length === 0) rmSync(pagesDir, { recursive: true, force: true });
    },
  };
}

export default defineConfig({
  base: "./",
  root: srcRoot,
  publicDir: resolve(repoRoot, "public"),
  plugins: [
    pageEntryPlugin(),
    {
      name: "tower-offline",
      apply: "build",
      closeBundle() {
        const dir = distRoot;
        const assets = readdirSync(resolve(dir, "assets")).sort().map((file) => "./assets/" + file);
        const precache = ["./index.html", "./features.html", "./how-to-play.html", "./privacy.html", "./architecture.html", "./build-airport.html", "./alder-icon.svg", "./alder-logo.svg", "./alder-icon.png", "./manifest.webmanifest", ...assets];
        const id = assets.join(",").replace(/[^a-z0-9]/gi, "");
        const template = readFileSync(resolve(repoRoot, "scripts/build/service-worker.js"), "utf8");
        writeFileSync(resolve(dir, "sw.js"), template
          .replace('"__PRE_CACHE__"', JSON.stringify(precache))
          .replace('"__BUILD__"', JSON.stringify(id)));
      },
    },
  ],
  build: {
    target: "es2022",
    outDir: distRoot,
    emptyOutDir: true,
    chunkSizeWarningLimit: 3600,
    rollupOptions: {
      input: Object.fromEntries(PAGE_ENTRIES.map(({ key, folder }) => [key, resolve(srcRoot, "pages", folder, "index.html")])),
      output: {
        manualChunks(id) {
          if (id.includes("@dimforge/rapier2d")) return "rapier-physics";
          if (id.includes("node_modules/react") || id.includes("node_modules/scheduler")) return "react-vendor";
          if (id.includes("/src/controller/siteInfo")) return "site-info";
          if (id.includes("/src/model/data/")) return "airport-data";
          if (id.includes("/src/view/assets/svgs/airlines/tail-")) return "airline-tails";
          if (id.includes("/src/view/assets/svgs/aircraft/") || id.includes("/src/view/assets/svgs/airlines/") || id.includes("/src/view/assets/fleetShowcase")) return "fleet-svgs";
          if (id.includes("/src/view/assets/")) return "svg-assets";
          if (id.includes("/src/model/")) return "model-engine";
          if (id.includes("/src/view/canvas/")) return "view-canvas";
        },
      },
    },
  },
});
