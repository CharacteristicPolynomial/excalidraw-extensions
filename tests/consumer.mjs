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
  if (["CuteNote-OFL.txt", "Markdown-OFL.txt"].includes(f.name)) {
    const area = f.name === "CuteNote-OFL.txt" ? "formula" : "markdown"
    assert.equal(contents.replaceAll("\r", ""), readFileSync("src/" + area + "/fonts/OFL.txt", "utf8").replaceAll("\r", ""))
    continue // The original copyright notices include public upstream project URLs.
  }
  if (f.name.startsWith("Formel-")) {
    const original = "node_modules/@manuel-rhdt/formel-wasm/" + (f.name.endsWith(".md") ? "THIRD_PARTY.md" : "LICENSE")
    assert.equal(contents, readFileSync(original, "utf8"))
    continue
  }
  if (f.name === "style.css") assert.match(contents, /\.xee-layer\b/)
  if (f.name === "index.js") assert.ok(contents.includes(readFileSync("src/markdown/fonts/outlines.gz").toString("base64")))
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
async function waitForNote(page, expected, index = 0) {
  const result = await page.waitForFunction(({ expected, index }) => {
    const api = window.__draws[index]
    const note = api.getSceneElements().find(e => e.type === "image" &&
      e.customData?.excalidrawExtensions?.kind === "markdown" &&
      e.customData.excalidrawExtensions.source === expected)
    if (!note) return false
    const file = api.getFiles()[note.fileId]
    if (!file) return false
    const { scrollX, scrollY, zoom, offsetLeft, offsetTop } = api.getAppState()
    return {
      type: file.mimeType, fileId: note.fileId,
      x: offsetLeft + (note.x + scrollX) * zoom.value, y: offsetTop + (note.y + scrollY) * zoom.value,
      width: note.width * zoom.value, height: note.height * zoom.value,
      local: file.dataURL.startsWith("data:image/svg+xml;base64,"),
    }
  }, { expected, index })
  const note = await result.jsonValue()
  assert.equal(note.type, "image/svg+xml")
  assert.equal(note.local, true)
  assert.ok(note.width > 0 && note.height > 0)
  return note
}
async function placeRadarAtCenter(page, scope, index, insert) {
  const snapshot = () => page.evaluate(() => window.__draws.map(api =>
    api.getSceneElementsIncludingDeleted().map(e => [e.id, e.version, e.versionNonce])))
  const before = await snapshot()
  await insert.click()
  await page.getByRole("tabpanel").waitFor({ state: "hidden" })
  const point = await page.evaluate(i => {
    const { offsetLeft, offsetTop, width, height } = window.__draws[i].getAppState()
    return { x: Math.round(offsetLeft + width / 2), y: Math.round(offsetTop + height / 2), offsetLeft, offsetTop }
  }, index)
  assert.ok(point.offsetLeft > 0 && point.offsetTop > 0)
  const corner = { x: point.x - 164, y: point.y - 164 }
  await page.mouse.move(corner.x, corner.y)
  const ghost = scope.getByTestId("radar-ghost")
  assert.equal(await page.evaluate(({ x, y }) => getComputedStyle(document.elementFromPoint(x, y)).cursor, corner), "crosshair")
  assert.equal(await page.getByTestId("placement-label").count(), 0)
  assert.equal(await page.getByTestId("radar-ghost").count(), 0)
  assert.deepEqual(await snapshot(), before)
  // Start and end inside the same offset canvas, including the narrower
  // second editor. A preview must never add even a temporary scene element.
  await page.mouse.down()
  await page.mouse.move(corner.x + 7, corner.y + 6)
  await ghost.waitFor()
  for (const [width, height] of [[160, 100], [328, 328]]) {
    await page.mouse.move(corner.x + width, corner.y + height, { steps: 4 })
    await ghost.locator("svg text").first().waitFor({ state: "attached" })
    await ghost.evaluate(el => new Promise(resolve => requestAnimationFrame(() => resolve(el.clientWidth))))
    const box = await ghost.boundingBox()
    assert.ok(Math.abs(box.x - corner.x) < 1.5 && Math.abs(box.y - corner.y) < 1.5)
    assert.ok(Math.abs(box.width - width) < 1.5 && Math.abs(box.height - height) < 1.5)
  }
  assert.equal(await page.getByTestId("radar-ghost").count(), 1)
  assert.equal(await page.getByTestId("placement-label").count(), 0)
  assert.deepEqual(await snapshot(), before)
  await page.mouse.up()
  await ghost.waitFor({ state: "hidden" })
  await scope.getByTestId("radar-handle-0").waitFor()
  assert.equal(await scope.getByTestId(/^radar-handle-/).count(), 6)
  assert.equal(await scope.getByLabel(/^(维度文本|Dimension data)$/).count(), 0)
  const top = await scope.getByTestId("radar-handle-0").boundingBox()
  assert.ok(Math.abs(top.x + top.width / 2 - point.x) < 1.5)
  assert.ok(Math.abs(top.y + top.height / 2 + 164 * .9 - point.y) < 1.5)
  return point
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
  await placeRadarAtCenter(page, page, 0, insert)
  assert.deepEqual(errors, [])
  const value = page.getByLabel("维度文本", { exact: true })
  const defaults = "维度1 90\n维度2 80\n维度3 65\n维度4 85\n维度5 70\n维度6 55"
  const handle = page.getByTestId("radar-handle-1")
  assert.equal(await handle.evaluate(el => getComputedStyle(el).position), "absolute")
  const box = await handle.boundingBox()
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x - 164 * 0.3 * Math.sqrt(3) / 2, y + 164 * 0.15, { steps: 6 })
  await page.mouse.up()
  await page.getByRole("button", { name: "维度2 50" }).waitFor()
  await page.keyboard.press("Control+z")
  await page.getByRole("button", { name: "维度2 80" }).waitFor()
  assert.equal(await page.getByRole("button", { name: "编辑数据", exact: true }).count(), 0)
  assert.equal(await value.isVisible(), false)
  assert.equal(await page.getByRole("form", { name: "编辑雷达图" }).count(), 0)
  assert.equal(await page.getByTestId("radar-add-axis").count(), 0)
  const inspector = page.getByRole("region", { name: "选定形状操作" })
  await inspector.getByTitle("圆润", { exact: true }).click()
  await handle.waitFor()
  await page.keyboard.press("Control+z")
  await handle.waitFor()
  // Check a blank interior hit, data editing and a fast label double-click
  // in a canvas with nonzero offsets. A single click only selects the group.
  const top = await page.getByTestId("radar-handle-0").boundingBox()
  const cx = top.x + top.width / 2
  const cy = top.y + top.height / 2 + 164 * .9
  await page.mouse.click(320, 530)
  await handle.waitFor({ state: "hidden" })
  await page.mouse.click(cx + 125, cy - 35)
  await handle.waitFor()
  assert.equal(await value.isVisible(), false)
  await page.mouse.dblclick(cx + 20, cy + 12)
  await value.and(page.locator("textarea:focus")).waitFor()
  const original = await value.inputValue()
  assert.equal(original, defaults)
  const editorBox = await value.boundingBox()
  assert.ok(editorBox.x < cx && editorBox.x + editorBox.width > cx)
  assert.ok(editorBox.y < cy && editorBox.y + editorBox.height > cy)
  const revisedData = original.replace("维度2 80", "维度2 42")
  await value.fill(revisedData)
  await value.press("Control+Enter")
  await value.waitFor({ state: "hidden" })
  await page.getByRole("button", { name: "维度2 42", exact: true }).waitFor()
  await page.mouse.dblclick(cx + 20, cy + 12)
  assert.equal(await value.inputValue(), revisedData)
  await value.fill(original)
  await value.press("Escape")
  await value.waitFor({ state: "hidden" })
  await page.getByRole("button", { name: "维度2 42", exact: true }).waitFor()
  await page.mouse.click(320, 530)
  await handle.waitFor({ state: "hidden" })
  const labelX = top.x + top.width / 2 - 15
  const labelY = top.y + top.height / 2 - 16.4 - 21.5
  await page.mouse.dblclick(labelX, labelY)
  const nameInput = page.getByLabel("原位修改名称 1", { exact: true })
  await nameInput.waitFor()
  assert.equal(await nameInput.inputValue(), "维度1")
  assert.equal(await value.isVisible(), false)
  await nameInput.press("Escape")
  await handle.waitFor()
  const number = await page.evaluate(() => {
    const api = window.__draws[0]
    const el = api.getSceneElements().find(e => e.customData?.excalidrawExtensions?.role === "value" &&
      e.customData.excalidrawExtensions.index === 1)
    const { scrollX, scrollY, zoom, offsetLeft, offsetTop } = api.getAppState()
    return {
      x: offsetLeft + (el.x + el.width / 2 + scrollX) * zoom.value,
      y: offsetTop + (el.y + el.height / 2 + scrollY) * zoom.value,
    }
  })
  await page.mouse.click(number.x, number.y)
  const numberInput = page.getByLabel("原位修改数值 2", { exact: true })
  assert.equal(await numberInput.inputValue(), "42")
  assert.equal(await value.isVisible(), false)
  await numberInput.press("Escape")
  await trigger.click()
  await insert.waitFor()
  assert.equal(await sidebar.getByLabel(/网格层数|显示数值/).count(), 0)
  assert.equal(await value.isVisible(), false)
  await tabs.first().click()
  await sidebar.getByRole("textbox").fill("维度2")
  await sidebar.getByText(/1\s*\/\s*1/).waitFor()
  await sidebar.getByText("维度2", { exact: true }).first().waitFor()
  await page.mouse.click(365, 330)
  await page.keyboard.press("Escape")
  await sidebar.waitFor({ state: "hidden" })
  await page.mouse.click(365, 330)
  await page.evaluate(() => document.fonts.ready.then(() => true))
  const offlineRequests = []
  page.on("request", request => offlineRequests.push(request.url()))
  await page.context().setOffline(true)
  const editor = page.locator("textarea.excalidraw-wysiwyg")
  await page.keyboard.press("t")
  await page.mouse.click(365, 540)
  await editor.waitFor()
  const source = "Area $\\pi r^2$"
  await page.keyboard.insertText("Area $\\pi")
  assert.equal(await page.getByRole("listbox", { name: "命令补全" }).count(), 0)
  await page.keyboard.insertText(" r^2$")
  await page.keyboard.press("Control+Enter")
  await editor.waitFor({ state: "hidden" })
  assert.equal(await page.evaluate(value => window.__draws[0].getSceneElements().some(e =>
    e.type === "text" && e.originalText === value && !e.customData), source), true)
  await trigger.click()
  await sidebar.getByRole("button", { name: "Markdown", exact: true }).click()
  await sidebar.waitFor({ state: "hidden" })
  await page.mouse.click(365, 330)
  await editor.waitFor()
  await page.keyboard.insertText("Area $\\pi")
  await page.getByRole("option", { name: "\\pi 圆周率" }).waitFor()
  await page.keyboard.press("Tab")
  await page.keyboard.insertText(" r^2$")
  assert.equal(await editor.inputValue(), source)
  await page.mouse.click(365, 480)
  await editor.waitFor({ state: "hidden" })
  const note = await waitForNote(page, source)
  assert.ok(Math.abs(note.x - 365) < 10 && Math.abs(note.y - 330) < 10)
  assert.equal(await page.locator(".xee-math-layer, .xee-scene-slice").count(), 0)
  await page.mouse.dblclick(note.x + note.width / 2, note.y + note.height / 2)
  await editor.waitFor()
  assert.equal(await editor.inputValue(), source)
  await page.keyboard.press("Control+a")
  const revised = "**Result** $x^2+1$"
  await page.keyboard.insertText(revised)
  await page.mouse.click(365, 480)
  const updated = await waitForNote(page, revised)
  assert.notEqual(note.fileId, updated.fileId)
  await page.keyboard.press("Control+z")
  assert.equal((await waitForNote(page, source)).fileId, note.fileId)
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
  const placed = await placeRadarAtCenter(fallback, fallback, 0,
    fallback.getByRole("button", { name: "Radar chart", exact: true }))
  const dimensions = fallback.getByLabel("Dimension data", { exact: true })
  await fallback.mouse.dblclick(placed.x + 20, placed.y + 12)
  await dimensions.and(fallback.locator("textarea:focus")).waitFor()
  assert.equal(await dimensions.inputValue(),
    "Dimension 1 90\nDimension 2 80\nDimension 3 65\nDimension 4 85\nDimension 5 70\nDimension 6 55")
  await fallback.keyboard.press("Control+Enter")
  await dimensions.waitFor({ state: "hidden" })
  await fallback.getByTestId("radar-handle-0").waitFor()
  await fallback.getByTitle("Extension tools", { exact: true }).click()
  await fallback.getByRole("button", { name: "Radar chart", exact: true }).waitFor()
  assert.equal(await fallback.getByLabel(/Grid levels|Show values/).count(), 0)
  assert.equal(await fallback.locator("html").getAttribute("lang"), "fr-FR")
  await fallback.close()
  console.log("Verified English extension fallback with a French host")
  const pair = await browser.newPage({ viewport: { width: 1700, height: 900 } })
  await serveAssets(pair, "http://127.0.0.1:5177")
  await pair.goto("http://127.0.0.1:5177/?pair=1")
  const canvases = pair.locator("[data-test-canvas]")
  await pair.waitForFunction(() => window.__draws?.[0] && window.__draws?.[1])
  for (const index of [0, 1]) {
    const x = 400 + index * 850
    const canvas = canvases.nth(index)
    await canvas.getByTitle("增强工具", { exact: true }).click()
    await canvas.getByRole("button", { name: "Markdown", exact: true }).click()
    await pair.mouse.click(x, 320)
    const field = canvas.locator("textarea.excalidraw-wysiwyg")
    await field.waitFor()
    await pair.keyboard.insertText(index + " \\fr")
    await canvas.getByRole("option", { name: "\\frac 分数" }).waitFor()
    assert.equal(await pair.getByRole("listbox", { name: "命令补全" }).count(), 1)
    await pair.keyboard.press("Tab")
    assert.equal(await field.inputValue(), index + " $\\frac{}{}$")
    await pair.keyboard.insertText("1")
    await pair.keyboard.press("Tab")
    await pair.keyboard.insertText("2")
    await pair.mouse.click(x, 530)
    await waitForNote(pair, index + " $\\frac{1}{2}$", index)
  }
  assert.deepEqual(await pair.evaluate(() => window.__draws.map(api =>
    api.getSceneElements().map(el => el.customData.excalidrawExtensions.source))),
    [["0 $\\frac{1}{2}$"], ["1 $\\frac{1}{2}$"]])
  const firstScene = () => pair.evaluate(() => window.__draws[0].getSceneElementsIncludingDeleted())
  const beforeRadar = await firstScene()
  const second = canvases.nth(1)
  await second.getByTitle("增强工具", { exact: true }).click()
  const center = await placeRadarAtCenter(pair, second, 1,
    second.getByRole("button", { name: "雷达图", exact: true }))
  const batch = second.getByLabel("维度文本", { exact: true })
  await pair.mouse.dblclick(center.x + 20, center.y + 12)
  await batch.and(pair.locator("textarea:focus")).waitFor()
  assert.equal(await canvases.first().getByLabel("维度文本", { exact: true }).count(), 0)
  await pair.keyboard.press("Control+Enter")
  await batch.waitFor({ state: "hidden" })
  await second.getByTestId("radar-handle-0").waitFor()
  assert.equal(await second.getByTestId(/^radar-handle-/).count(), 6)
  assert.deepEqual(await firstScene(), beforeRadar)
  await pair.close()
  console.log("Scoped Markdown completion, SVG files and scene isolation verified in two canvases")
} finally {
  await browser.close()
}
