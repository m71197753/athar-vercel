import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
const root = process.argv[2];
const apiDir = path.join(root, "artifacts/api-server");
const require = createRequire(path.join(apiDir, "package.json"));
const { build } = require("esbuild");
fs.writeFileSync(path.join(apiDir, "src/vercel-entry.ts"), 'import app from "./app";\nexport default app;\n');
await build({
  entryPoints: [path.join(apiDir, "src/vercel-entry.ts")],
  platform: "node", bundle: true, format: "esm", target: "node22",
  outfile: process.argv[3],
  logLevel: "info",
  external: ["*.node", "pg-native", "sharp", "canvas"],
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  plugins: [{ name: "stub-pdf", setup(b) {
    b.onResolve({ filter: /^pdf-parse$/ }, () => ({ path: "pdf-parse", namespace: "stub" }));
    b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: "export class PDFParse { constructor(){ throw new Error('PDF parsing unavailable on this host'); } }", loader: "js" }));
  } }],
});
