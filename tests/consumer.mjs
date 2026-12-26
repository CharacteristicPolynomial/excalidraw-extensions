// Install the real tarball into a new, self-contained Vite root. No source aliases.
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs"
import { resolve, join } from "node:path"
import { pathToFileURL } from "node:url"
import { chromium } from "@playwright/test"

const pkg = JSON.parse(readFileSync("package.json", "utf8"))
const tarball = resolve(pkg.name + "-" + pkg.version + ".tgz")
mkdirSync(".local", { recursive: true })
const root = mkdtempSync(resolve(".local/consumer-"))
const file = name => join(root, name)
const write = (name, content) => writeFileSync(file(name), content)
const dev = ["typescript", "@types/react", "@types/react-dom", "vite"]
write("package.json", JSON.stringify({
  name: "consumer",
  private: true,
  type: "module",
  dependencies: { ...pkg.peerDependencies, [pkg.name]: pathToFileURL(tarball).href },
  devDependencies: Object.fromEntries(dev.map(name => [name, pkg.devDependencies[name]])),
}))
write("tsconfig.json", JSON.stringify({ compilerOptions: {
  target: "ES2022", module: "ESNext", moduleResolution: "Bundler", jsx: "react-jsx",
  strict: true, skipLibCheck: true, noEmit: true, noUncheckedSideEffectImports: true, types: ["react"],
} }))
write("engine-css.d.ts", 'declare module "@excalidraw/excalidraw/index.css"')
write("index.html", '<script>window.EXCALIDRAW_ASSET_PATH = "/"</script><div id="box"></div><script type="module" src="/app.tsx"></script>')
write("app.tsx", `
import { StrictMode, useState } from "react"
import { createRoot } from "react-dom/client"
import { Excalidraw } from "@excalidraw/excalidraw"
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types"
import "@excalidraw/excalidraw/index.css"
import { useExcalidrawExtensions } from "excalidraw-extensions"
import "excalidraw-extensions/style.css"
function App() {
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null)
  const ext = useExcalidrawExtensions({ api, readOnly: false })
  return <div style={{ position: "relative", marginLeft: 37, marginTop: 65, height: 750 }}>
    <Excalidraw excalidrawAPI={setApi} renderTopRightUI={(...args) =>
      <><span>Other</span>{ext.renderTopRightUI(...args)}</>} />
    {ext.overlay}
  </div>
}
createRoot(document.getElementById("box")!).render(<StrictMode><App /></StrictMode>)
`)
const opts = { cwd: root, stdio: "inherit", windowsHide: true }
execFileSync(process.execPath, [process.env.npm_execpath, "install", "--prefer-offline", "--no-fund", "--no-audit"], opts)
const installed = file("node_modules/" + pkg.name)
const files = readdirSync(installed, { recursive: true, withFileTypes: true }).filter(f => f.isFile())
assert.deepEqual(files.map(f => join(f.parentPath, f.name).slice(installed.length + 1).replaceAll("\\", "/")).sort(),
  [...pkg.files, "README.md", "package.json"].sort())
for (const f of files) {
  const contents = readFileSync(join(f.parentPath, f.name), "utf8")
  assert.doesNotMatch(contents, /[a-z]:[\\/]Users[\\/]|\/home\/|\/Users\/|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|github\.com\/|npm_[\w]{20,}|gh[pousr]_[\w]{20,}|_authToken|BEGIN (?:RSA |OPENSSH )?PRIVATE KEY/i)
}
console.log("Verified package contents and privacy checks", files.length, "files")
execFileSync(process.execPath, ["node_modules/typescript/bin/tsc"], opts)
cpSync(file("node_modules/@excalidraw/excalidraw/dist/prod/fonts"), file("public/fonts"), { recursive: true })
const { createServer } = await import(pathToFileURL(file("node_modules/vite/dist/node/index.js")).href)
const server = await createServer({
  root, configFile: false, server: { host: "127.0.0.1", port: 5177, strictPort: false, proxy: {} },
})
let browser
try {
  await server.listen()
  const url = server.resolvedUrls.local[0]
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL ?? "msedge" })
  const page = await browser.newPage({ viewport: { width: 1540, height: 940 } })
  page.setDefaultTimeout(20000)
  page.on("pageerror", error => console.error(error))
  await page.route("**/*", route => route.request().url().startsWith(url) ? route.continue() : route.abort())
  await page.goto(url)
  await page.getByText("Other").waitFor()
  for (const name of ["增强工具", "雷达图"]) await page.getByRole("button", { name, exact: true }).click()
  const handle = page.getByTestId("radar-handle-1")
  await handle.waitFor()
  assert.equal(await handle.evaluate(el => getComputedStyle(el).position), "absolute")
  const box = await handle.boundingBox()
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x - 164 * 0.3 * Math.sqrt(3) / 2, y + 164 * 0.15, { steps: 6 })
  await page.mouse.up()
  await page.getByRole("button", { name: "时效性 50" }).waitFor()
  await page.keyboard.press("Control+z")
  await page.getByRole("button", { name: "时效性 80" }).waitFor()
  console.log("Tarball verified: ESM, TypeScript, CSS, host toolbar, offset drag and undo")
} finally {
  await browser?.close()
  await server.close()
}
