import esbuild from "esbuild";
import fs from "fs";
import path from "path";
import process from "process";

const prod = process.argv[2] === "production";
const outDir = process.env.OBSIDIAN_PLUGIN_DIR || path.resolve("dist");

function ensureOutDir() {
  fs.mkdirSync(outDir, { recursive: true });
}

function copyStaticAssets() {
  ensureOutDir();
  fs.copyFileSync(path.resolve("manifest.json"), path.join(outDir, "manifest.json"));
  if (fs.existsSync(path.resolve("styles.css"))) {
    fs.copyFileSync(path.resolve("styles.css"), path.join(outDir, "styles.css"));
  }
}

const context = await esbuild.context({
  entryPoints: ["src/main.ts"],
  bundle: true,
  external: [
    "obsidian",
    "electron",
    "@codemirror/autocomplete",
    "@codemirror/collab",
    "@codemirror/commands",
    "@codemirror/language",
    "@codemirror/lint",
    "@codemirror/search",
    "@codemirror/state",
    "@codemirror/view",
    "@lezer/common",
    "@lezer/highlight",
    "@lezer/lr",
  ],
  format: "cjs",
  target: "es2020",
  logLevel: "info",
  sourcemap: prod ? false : "inline",
  treeShaking: true,
  outfile: path.join(outDir, "main.js"),
  minify: prod,
  define: {
    "process.env.NODE_ENV": JSON.stringify(prod ? "production" : "development"),
  },
});

ensureOutDir();
if (prod) {
  await context.rebuild();
  copyStaticAssets();
  await context.dispose();
  console.log(`Built Beancount Studio -> ${outDir}`);
} else {
  copyStaticAssets();
  await context.watch();
  console.log(`Watching Beancount Studio -> ${outDir}`);
}
