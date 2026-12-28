import assert from "node:assert/strict"
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { build } from "vite"

// The engine stores font URLs as string literals as well as CSS url() values.
// Data URLs use its built-in embedded-font path, without a CDN fallback.
const { output } = await build({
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
mkdirSync("offline-dist", { recursive: true })
writeFileSync("offline-dist/index.html", html)
writeFileSync("offline-dist/licenses.md", asset("licenses.md"))
copyFileSync("src/formula/fonts/OFL.txt", "offline-dist/CuteNote-OFL.txt")
copyFileSync("scripts/Excalidraw-LICENSE.txt", "offline-dist/Excalidraw-LICENSE.txt")
copyFileSync("node_modules/@mathjax/src/LICENSE", "offline-dist/MathJax-LICENSE.txt")
copyFileSync("node_modules/@manuel-rhdt/formel-wasm/LICENSE", "offline-dist/Formel-LICENSE.txt")
copyFileSync("node_modules/@manuel-rhdt/formel-wasm/THIRD_PARTY.md", "offline-dist/Formel-THIRD_PARTY.md")
mkdirSync("offline-dist/examples", { recursive: true })
for (const name of ["formulas", "metrics", "radar"]) {
  copyFileSync("examples/" + name + ".excalidraw", "offline-dist/examples/" + name + ".excalidraw")
}
console.log("Offline HTML:", Buffer.byteLength(html), "bytes")
