import assert from "node:assert/strict"
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { build } from "vite"

const gallery = process.argv.includes("--gallery")
const outDir = gallery ? ".local/gallery-dist" : "offline-dist"
const dest = name => join(outDir, name)

// The engine stores font URLs as string literals as well as CSS url() values.
// Data URLs use its built-in embedded-font path, without a CDN fallback.
const { output } = await build({
  mode: gallery ? "gallery" : "production",
  configFile: "vite.config.ts",
  publicDir: false,
  build: {
    write: false,
    assetsInlineLimit: Number.MAX_SAFE_INTEGER,
    cssCodeSplit: false,
    modulePreload: false,
    license: { fileName: "licenses.md" },
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
})
const chunks = output.filter(asset => asset.type === "chunk")
assert.equal(chunks.length, 1)
const assets = output.filter(asset => asset.type === "asset")
const css = assets.filter(asset => asset.fileName.endsWith(".css"))
assert.equal(css.length, 1)
const asset = name => assets.find(asset => asset.fileName === name).source
const fonts = new Set()
const js = chunks[0].code.replace(/(["'])(\.\/fonts\/[\w./-]+\.woff2)\1/g, (_, quote, name) => {
  fonts.add(name)
  const file = readFileSync(join("node_modules/@excalidraw/excalidraw/dist/prod", name))
  return quote + "data:font/woff2;base64," + file.toString("base64") + quote
})
assert.equal(fonts.size, 230, "Check embedded font paths after engine upgrades")
assert.doesNotMatch(css[0].source, /url\(\s*["']?(?:https?:|\.?\/)/i)
const policy = [
  "default-src 'none'", "script-src 'unsafe-inline' 'wasm-unsafe-eval' blob: data:",
  "style-src 'unsafe-inline'", "img-src data: blob:", "font-src data: blob:",
  "connect-src data: blob:", "worker-src blob: data:", "base-uri 'none'", "form-action 'none'",
].join("; ")
const html = asset("index.html")
  .replace("<head>", '<head>\n    <meta http-equiv="Content-Security-Policy" content="' + policy + '">')
  .replace(/<link[^>]*rel="stylesheet"[^>]*>/, () => "<style>" + css[0].source + "</style>")
  .replace(/<script type="module"[^>]*src="[^"]+"[^>]*><\/script>/,
    () => '<script type="module">' + js.replace(/<\/script/gi, "<\\/script") + "</script>")
assert.doesNotMatch(html, /<script type="module"[^>]+src=|<link rel="stylesheet"/)
mkdirSync(dest("examples"), { recursive: true })
writeFileSync(dest("index.html"), html)
writeFileSync(dest("licenses.md"), asset("licenses.md"))
copyFileSync("LICENSE", dest("LICENSE"))
copyFileSync("src/markdown/fonts/OFL.txt", dest("Markdown-OFL.txt"))
copyFileSync("src/formula/fonts/OFL.txt", dest("CuteNote-OFL.txt"))
copyFileSync("scripts/Excalidraw-LICENSE.txt", dest("Excalidraw-LICENSE.txt"))
copyFileSync("scripts/Excalidraw-FONTS.txt", dest("Excalidraw-FONTS.txt"))
copyFileSync("node_modules/@mathjax/src/LICENSE", dest("MathJax-LICENSE.txt"))
copyFileSync("node_modules/@manuel-rhdt/formel-wasm/LICENSE", dest("Formel-LICENSE.txt"))
copyFileSync("node_modules/@manuel-rhdt/formel-wasm/THIRD_PARTY.md", dest("Formel-THIRD_PARTY.md"))
for (const name of ["formulas", "metrics", "metrics-en", "radar"]) {
  const path = "examples/" + name + ".excalidraw"
  copyFileSync(path, dest(path))
}
console.log("Offline HTML:", Buffer.byteLength(html), "bytes")
