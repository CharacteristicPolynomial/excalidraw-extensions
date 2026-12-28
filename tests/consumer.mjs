import assert from "node:assert/strict"
import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { chromium } from "@playwright/test"
import { buildConsumer } from "./try-pack.mjs"

const { root, pkg, title } = await buildConsumer({ test: true })
const file = name => join(root, name)
const installed = file("node_modules/" + pkg.name)
const files = readdirSync(installed, { recursive: true, withFileTypes: true }).filter(f => f.isFile())
assert.deepEqual(files.map(f => join(f.parentPath, f.name).slice(installed.length + 1).replaceAll("\\", "/")).sort(),
  [...pkg.files, "README.md", "package.json"].sort())
for (const f of files) {
  const contents = readFileSync(join(f.parentPath, f.name), "utf8")
  if (f.name === "CuteNote-OFL.txt") {
    assert.equal(contents.replaceAll("\r", ""), readFileSync("src/formula/fonts/OFL.txt", "utf8").replaceAll("\r", ""))
    continue // The original copyright notices include public upstream project URLs.
  }
  if (f.name.startsWith("Formel-")) {
    const original = "node_modules/@manuel-rhdt/formel-wasm/" + (f.name.endsWith(".md") ? "THIRD_PARTY.md" : "LICENSE")
    assert.equal(contents, readFileSync(original, "utf8"))
    continue
  }
  if (f.name === "style.css") assert.match(contents, /data:font\/woff2;base64,/)
  // Only documentation links to the release. The help dialog shows a plain address.
  const repo = "github.com/CharacteristicPolynomial/excalidraw-extensions"
  const release = "https://" + repo + "/releases/tag/v" + pkg.version
  const offline = "https://" + repo + "/releases/download/v" + pkg.version + "/" + pkg.name + "-playground-" + pkg.version + ".zip"
  const checked = f.name === "index.js" ? contents.replace('"' + repo + '"', '""')
    : ["README.md", "README.zh-CN.md"].includes(f.name) ? contents.replace("](" + offline + ")", "]()")
    : ["guide.md", "guide.zh-CN.md"].includes(f.name) ? contents.replace("](" + release + ")", "]()") : contents
  assert.doesNotMatch(checked, /[a-z]:[\\/]Users[\\/]|\/home\/|\/Users\/|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|github\.com\/|npm_[\w]{20,}|gh[pousr]_[\w]{20,}|_authToken|BEGIN (?:RSA |OPENSSH )?PRIVATE KEY/i)
  if (/\.(js|css)$/.test(f.name)) {
    assert.doesNotMatch(contents, /\b(fetch|import|sendBeacon|WebSocket|EventSource|XMLHttpRequest|Worker|importScripts)\s*\(|document\.fonts\??\.load\s*\(|@import\s|url\(\s*["']?https?:/i)
  }
}
console.log("Verified package contents and privacy checks", files.length, "files")
// Fulfill requests from the compiled consumer, without opening a LAN listener
// or changing browser capabilities. Edge derives the secure context itself.
const output = file("dist")
const assets = new Map(readdirSync(output, { recursive: true, withFileTypes: true })
  .filter(f => f.isFile())
  .map(f => {
    const path = join(f.parentPath, f.name)
    return ["/" + path.slice(output.length + 1).replaceAll("\\", "/"), path]
  }))
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL ?? "msedge" })
function serveAssets(page, origin) {
  return page.route("**/*", route => {
    const url = new URL(route.request().url())
    const path = assets.get(url.pathname === "/" ? "/index.html" : url.pathname)
    return url.origin === origin && path ? route.fulfill({ path }) : route.abort()
  })
}
async function exercise(origin, secure) {
  const page = await browser.newPage({ viewport: { width: 1540, height: 940 } })
  page.setDefaultTimeout(20000)
  const errors = []
  const external = []
  page.on("request", request => {
    const url = new URL(request.url())
    if (/^https?:$/.test(url.protocol) && url.origin !== origin) external.push(url.href)
  })
  page.on("pageerror", error => errors.push(error.message))
  await serveAssets(page, origin)
  await page.goto(origin + "/?floating=0")
  assert.equal(await page.title(), title)
  assert.equal(await page.evaluate(() => window.isSecureContext), secure)
  if (!secure) assert.equal(await page.evaluate(() => typeof crypto.randomUUID), "undefined")
  await page.getByText("Other").waitFor()
  const trigger = page.getByTitle("增强工具", { exact: true })
  const tabs = page.getByRole("tab")
  const sidebar = page.getByRole("tabpanel")
  const insert = sidebar.getByRole("button", { name: "雷达图", exact: true })
  await trigger.click()
  await insert.waitFor()
  assert.equal(await page.getByRole("checkbox", { name: "素材库", exact: true }).count(), 0)
  assert.equal(await page.getByRole("tablist").count(), 1)
  // 0.18.1 exposes its native search and library tabs as two unnamed icons.
  assert.equal(await tabs.count(), 3)
  await tabs.nth(1).click()
  await sidebar.getByRole("link", { name: "浏览素材库" }).waitFor()
  await page.getByRole("tab", { name: "增强工具", exact: true }).click()
  await insert.click()
  await sidebar.waitFor({ state: "hidden" })
  assert.deepEqual(errors, [])
  const handle = page.getByTestId("radar-handle-1")
  await handle.waitFor()
  assert.equal(await page.getByTestId(/^radar-handle-/).count(), 6)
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
  assert.equal(await page.getByRole("button", { name: "编辑数据", exact: true }).count(), 0)
  const panel = page.getByRole("form", { name: "编辑雷达图" })
  const value = panel.getByLabel("维度文本", { exact: true })
  await panel.waitFor()
  assert.equal(await panel.getByText(/雷达参数|圆形网格/).count(), 0)
  assert.equal(await page.getByTestId("radar-add-axis").count(), 0)
  await panel.getByRole("button", { name: "添加维度" }).waitFor()
  const inspector = page.getByRole("region", { name: "选定形状操作" })
  await inspector.getByTitle("圆润", { exact: true }).click()
  await handle.waitFor()
  await page.keyboard.press("Control+z")
  await handle.waitFor()
  await value.waitFor()
  assert.equal(await panel.getByRole("button", { name: /批量编辑/ }).count(), 0)
  assert.equal(await value.getAttribute("rows"), "12")
  assert.equal(await value.getAttribute("placeholder"), "A 90\nB 80\nC 70")
  assert.equal(await panel.getByRole("combobox").count(), 1)
  assert.equal(await panel.locator('input[type="color"]').count(), 0)
  assert.equal(await panel.getByText(/颜色|填充/).count(), 0)
  assert.equal(await panel.getByRole("button", { name: "应用", exact: true }).count(), 0)
  await value.fill((await value.inputValue()).replace("时效性 80", "时效性 42"))
  await value.press("Control+Enter")
  await page.getByRole("button", { name: "时效性 42", exact: true }).waitFor()
  // Check interior selection, panel drag and a fast label double-click in the offset canvas.
  const top = await page.getByTestId("radar-handle-0").boundingBox()
  await page.mouse.click(320, 530)
  await panel.waitFor({ state: "hidden" })
  await page.mouse.click(top.x + top.width / 2 + 125, top.y + top.height / 2 + 147.6 - 35)
  await handle.waitFor()
  const pos = await panel.boundingBox()
  const grip = await panel.getByRole("button", { name: "移动面板" }).boundingBox()
  await page.mouse.move(grip.x + 10, grip.y + 10)
  await page.mouse.down()
  await page.mouse.move(grip.x - 36, grip.y + 10, { steps: 5 })
  await page.mouse.up()
  assert.equal((await panel.boundingBox()).x, pos.x - 46)
  await page.mouse.click(320, 530)
  await panel.waitFor({ state: "hidden" })
  const labelX = top.x + top.width / 2 - 15
  const labelY = top.y + top.height / 2 - 16.4 - 21.5
  await page.mouse.dblclick(labelX, labelY)
  const nameInput = page.getByLabel("原位修改名称 1", { exact: true })
  await nameInput.waitFor()
  assert.equal(await nameInput.inputValue(), "准确率")
  await nameInput.press("Escape")
  await panel.waitFor()
  await value.waitFor()
  assert.equal((await value.inputValue()).split("\n")[1], "时效性 42")
  await trigger.click()
  await panel.waitFor({ state: "hidden" })
  await tabs.first().click()
  await sidebar.getByRole("textbox").fill("时效性")
  await sidebar.getByText(/1\s*\/\s*1/).waitFor()
  await sidebar.getByText("时效性", { exact: true }).first().waitFor()
  await page.mouse.click(365, 330)
  await page.keyboard.press("Escape")
  await sidebar.waitFor({ state: "hidden" })
  await page.mouse.click(365, 330)
  await page.evaluate(() => document.fonts.ready.then(() => true))
  const offlineRequests = []
  page.on("request", request => offlineRequests.push(request.url()))
  await page.context().setOffline(true)
  await page.keyboard.press("t")
  await page.mouse.click(365, 330)
  const editor = page.getByRole("textbox")
  await editor.waitFor()
  await page.keyboard.insertText("Area $\\pi")
  await page.getByRole("option", { name: "\\pi 圆周率" }).waitFor()
  await page.keyboard.press("Tab")
  await page.keyboard.insertText(" r^2$")
  assert.equal(await editor.inputValue(), "Area $\\pi r^2$")
  await page.mouse.click(365, 480)
  await editor.waitFor({ state: "hidden" })
  const math = page.locator(".xee-math")
  const svg = math.locator("svg[data-xee-formel]")
  await svg.waitFor()
  assert.equal(await svg.locator("path").count(), 3)
  assert.equal(await svg.locator("text, image, foreignObject, style, use, script, [href]").count(), 0)
  const posMath = await math.boundingBox()
  assert.ok(Math.abs(posMath.x - 365) < 10 && Math.abs(posMath.y - 330) < 10)
  await page.mouse.dblclick(390, 340)
  await math.waitFor({ state: "hidden" })
  await editor.waitFor()
  assert.equal(await editor.inputValue(), "Area $\\pi r^2$")
  await page.keyboard.press("Control+a")
  await page.keyboard.insertText("Result $x^2+1$")
  await page.mouse.click(365, 480)
  await math.getByText(/Result/).waitFor()
  await page.keyboard.press("Control+z")
  await math.getByText(/Area/).waitFor()
  assert.deepEqual(offlineRequests, [])
  assert.deepEqual(external, [])
  assert.deepEqual(errors, [])
  await page.close()
  console.log("Tarball verified", origin, "ESM, types, CSS, host toolbar, sidebar, library, search, radar, formula, offset drag, undo and persisted multiline edit")
}
try {
  await exercise("http://127.0.0.1:5177", true)
  await exercise("http://radar.test", false)
  await exercise("https://radar.test", true)
  const fallback = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await serveAssets(fallback, "http://127.0.0.1:5177")
  await fallback.goto("http://127.0.0.1:5177/?lang=fr-FR")
  await fallback.getByTitle("Extension tools", { exact: true }).click()
  await fallback.getByRole("button", { name: "Radar chart", exact: true }).click()
  await fallback.getByRole("form", { name: "Edit radar chart" }).waitFor()
  assert.equal(await fallback.locator("html").getAttribute("lang"), "fr-FR")
  await fallback.close()
  console.log("Verified English extension fallback with a French host")
  const pair = await browser.newPage({ viewport: { width: 1700, height: 900 } })
  await serveAssets(pair, "http://127.0.0.1:5177")
  await pair.goto("http://127.0.0.1:5177/?pair=1")
  const canvases = pair.locator("[data-test-canvas]")
  await canvases.nth(1).locator(".xee-focus").waitFor({ state: "attached" })
  for (const index of [0, 1]) {
    const x = 400 + index * 850
    await pair.mouse.dblclick(x, 320)
    const canvas = canvases.nth(index)
    const field = canvas.locator("textarea.excalidraw-wysiwyg")
    await field.waitFor()
    await pair.keyboard.insertText("\\fr")
    await canvas.getByRole("option", { name: "\\frac 分数" }).waitFor()
    assert.equal(await pair.getByRole("listbox", { name: "命令补全" }).count(), 1)
    await pair.keyboard.press("Tab")
    assert.equal(await field.inputValue(), "$\\frac{}{}$")
    await pair.mouse.click(x, 530)
  }
  await pair.close()
  console.log("Scoped command completion verified in two canvases")
  // The sample is converted before Excalifont is ready on a cold page.
  const sample = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await serveAssets(sample, "http://127.0.0.1:5177")
  await sample.goto("http://127.0.0.1:5177/?math=1")
  await sample.locator(".xee-math svg[data-xee-formel]").nth(2).waitFor()
  await sample.locator(".xee-math math mtext").first().waitFor()
  await sample.evaluate(() => document.fonts.ready.then(() => true))
  const first = sample.locator(".xee-math").first()
  await sample.waitForFunction(() => {
    const formulas = Array.from(document.querySelectorAll(".xee-math"))
    return formulas.length === 3 && formulas.every(box => {
      const ink = box.firstElementChild.getBoundingClientRect()
      const bounds = box.getBoundingClientRect()
      return Math.abs(ink.width - bounds.width) < 1 && Math.abs(ink.height - bounds.height) < 1
    })
  })
  const box = await first.boundingBox()
  const ink = await first.evaluate(el => parseFloat(getComputedStyle(el, "::before").width))
  await sample.mouse.dblclick(box.x + 45, box.y + 15)
  const field = sample.getByRole("textbox")
  assert.equal(await field.inputValue(), "面积是 $\\pi r^2$，直径是 $2r$")
  assert.ok((await field.boundingBox()).width > box.width + 50)
  assert.ok(ink + 2 >= Math.min((await field.boundingBox()).width, box.width + 14))
  await sample.close()
  console.log("Cold-start math sample verified")
} finally {
  await browser.close()
}
