// Both commands install a real .tgz into an isolated Vite project, with no source aliases.
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { pathToFileURL } from "node:url"

export async function buildConsumer({ test = false } = {}) {
  const pkg = JSON.parse(readFileSync("package.json", "utf8"))
  mkdirSync(".local", { recursive: true })
  const root = mkdtempSync(resolve(".local/consumer-"))
  const file = name => join(root, name)
  const write = (name, content) => writeFileSync(file(name), content)
  const run = (cwd, ...args) => execFileSync(process.execPath, args, { cwd, windowsHide: true, stdio: "inherit" })
  const npm = (cwd, ...args) => run(cwd, process.env.npm_execpath, ...args, "--cache", resolve(".local/npm"))

  // test:pack checks the existing release artifact. try:pack builds its own fresh copy.
  if (!test) npm(".", "pack", "--pack-destination", root)
  const tarball = resolve(test ? "." : root, pkg.name + "-" + pkg.version + ".tgz")
  const versions = keys => Object.fromEntries(keys.map(name => [name, pkg.devDependencies[name]]))
  const peers = versions(Object.keys(pkg.peerDependencies))
  write("package.json", JSON.stringify({
    name: "consumer",
    private: true,
    type: "module",
    dependencies: { ...peers, [pkg.name]: pathToFileURL(tarball).href },
    devDependencies: versions(["typescript", "@types/react", "@types/react-dom", "vite"]),
  }))
  npm(root, "install", "--prefer-offline", "--no-fund", "--no-audit")
  const installed = name => JSON.parse(readFileSync(file("node_modules/" + name + "/package.json"), "utf8")).version
  for (const [name, expected] of Object.entries({ ...peers, [pkg.name]: pkg.version })) {
    assert.equal(installed(name), expected, name + " version")
  }
  const title = "Excalidraw " + installed("@excalidraw/excalidraw") + " · " + pkg.name + " " + installed(pkg.name)
  write("tsconfig.json", JSON.stringify({ compilerOptions: {
    target: "ES2022", module: "ESNext", moduleResolution: "Bundler", jsx: "react-jsx",
    strict: true, skipLibCheck: true, noEmit: true, noUncheckedSideEffectImports: true, types: ["react"],
  } }))
  write("engine-css.d.ts", 'declare module "@excalidraw/excalidraw/index.css"')
  write("index.html", `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${title}</title>
    <link rel="icon" href="data:," />
    <style>body { margin: 0; overflow: hidden }</style>
    <script>window.EXCALIDRAW_ASSET_PATH = "/"</script>
  </head>
  <body><div id="box"></div><script type="module" src="/app.tsx"></script></body>
</html>`)
  const layout = test ? "marginLeft: 37, marginTop: 65, height: 750" : 'height: "100dvh"'
  const toolbar = test ? "(...args) => <><span>Other</span>{ext.renderTopRightUI(...args)}</>" : "ext.renderTopRightUI"
  write("app.tsx", `
import { StrictMode, useState } from "react"
import { createRoot } from "react-dom/client"
import { Excalidraw, languages, convertToExcalidrawElements } from "@excalidraw/excalidraw"
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types"
import "@excalidraw/excalidraw/index.css"
import { useExcalidrawExtensions } from "excalidraw-extensions"
import "excalidraw-extensions/style.css"

const params = new URLSearchParams(location.search)
const sample = params.get("math") === "1" ? {
  elements: convertToExcalidrawElements([
    "面积是 $\\\\pi r^2$，直径是 $2r$",
    "$$\\\\text{速度} = \\\\frac{\\\\text{距离}}{\\\\text{时间}}$$",
    "$$\\\\int_{-\\\\infty}^{+\\\\infty} e^{-x^2}\\\\,dx = \\\\sqrt{\\\\textcolor{#6741d9}{\\\\pi}}$$",
  ].map((text, i) => ({
    type: "text" as const, text, fontSize: 28,
    x: Math.max(40, window.innerWidth / 2 - 172),
    y: Math.max(128, window.innerHeight / 2 - 134) + 115 * i,
  }))),
} : undefined

function App() {
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null)
  const sidebar = params.get("floating") === "0"
  const ext = useExcalidrawExtensions({ api, readOnly: false, sidebar })
  return <div style={{ position: "relative", ${layout} }}>
    <Excalidraw initialData={sample} langCode={params.get("lang") ?? ${test ? '"zh-CN"' : 'languages.find(l => l.code === navigator.language)?.code ?? "en"'}} excalidrawAPI={setApi} renderTopRightUI={${toolbar}}>
      {ext.sidebar}
    </Excalidraw>
    {ext.overlay}
  </div>
}
createRoot(document.getElementById("box")!).render(<StrictMode>
  {params.has("pair") ? <div style={{display:"flex"}}>
    {[0, 1].map(n => <div key={n} data-test-canvas={n} style={{width:"50%"}}><App /></div>)}
  </div> : <App />}
</StrictMode>)
`)
  run(root, "node_modules/typescript/bin/tsc")
  cpSync(file("node_modules/@excalidraw/excalidraw/dist/prod/fonts"), file("public/fonts"), { recursive: true })
  const { build, preview } = await import(pathToFileURL(file("node_modules/vite/dist/node/index.js")).href)
  await build({ root, configFile: false, logLevel: "error" })
  return { root, pkg, title, preview }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { root, title, preview } = await buildConsumer()
  const server = await preview({
    root, configFile: false,
    preview: { host: "127.0.0.1", port: 5177, strictPort: false, proxy: {} },
  })
  console.log(title)
  server.printUrls()
}
