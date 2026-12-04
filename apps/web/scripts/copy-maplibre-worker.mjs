import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const source = require.resolve("maplibre-gl/dist/maplibre-gl-worker.mjs");
const destDir = join(dirname(fileURLToPath(import.meta.url)), "../public/vendor");
mkdirSync(destDir, { recursive: true });
copyFileSync(source, join(destDir, "maplibre-gl-worker.mjs"));
