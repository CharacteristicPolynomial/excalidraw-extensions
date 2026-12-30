import assert from "node:assert/strict"
import { chromium } from "@playwright/test"

// Use the same ordinary .excalidraw file with and without the library. There
// are no extension markers, even on the SVG or the formula-looking text.
const origin = "http://127.0.0.1:5177"
const viewport = { width: 1440, height: 900 }
const clip = { x: 240, y: 140, width: 960, height: 620 }
const source = "# Markdown **原生文字**\n面积是 $\\pi r^2$，\\frac{1}{2}，\\(a+b\\)\n- [x] keep $20, C:\\notes and ~~literal~~"
const id = "1234567890abcdef1234567890abcdef12345678"
const created = 1700000000000
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="150" viewBox="0 0 200 150">' +
  '<rect width="200" height="150" rx="18" fill="#ffd43b"/><circle cx="100" cy="75" r="48" fill="#1971c2"/></svg>'
function item(i, type, x, y, width, height, props) {
  return {
    id: type, type, x, y, width, height, angle: 0, strokeColor: "#1e1e1e", backgroundColor: "transparent",
    fillStyle: "solid", strokeWidth: 2, strokeStyle: "solid", roughness: 1, opacity: 100, groupIds: [],
    frameId: null, index: "a" + i, roundness: null, seed: 4315 + i, version: 2, versionNonce: 9897 + i,
    isDeleted: false, boundElements: [], updated: created, link: null, locked: false, ...props,
  }
}
const elements = [
  item(0, "rectangle", 0, 0, 130, 160, { groupIds: ["pair"], backgroundColor: "#a5d8ff" }),
  item(1, "ellipse", 160, 20, 115, 120, { groupIds: ["pair"], backgroundColor: "#b2f2bb" }),
  item(2, "line", 305, 30, 300, 100, {
    points: [[0, 0], [75, 100], [195, 15], [300, 65]], strokeColor: "#c92a2a", strokeWidth: 4,
    lastCommittedPoint: null, startBinding: null, endBinding: null, startArrowhead: null, endArrowhead: null,
  }),
  item(3, "text", 0, 220, 840, 90, {
    text: source, originalText: source, fontSize: 24, fontFamily: 5, textAlign: "left", verticalAlign: "top",
    containerId: null, autoResize: false, lineHeight: 1.25,
  }),
  item(4, "image", 640, 5, 200, 150, {
    strokeColor: "transparent", fileId: id, status: "saved", scale: [1, 1], crop: null,
  }),
]
const files = { [id]: { id, created, mimeType: "image/svg+xml", dataURL: "data:image/svg+xml;base64," + Buffer.from(svg).toString("base64") } }
const buffer = Buffer.from(JSON.stringify({ type: "excalidraw", version: 2, source: "excalidraw", elements, files,
  appState: { viewBackgroundColor: "#ffffff" } }))

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL ?? "msedge" })
async function read(page, plain) {
  const errors = []
  page.on("pageerror", e => errors.push(e.message))
  await page.goto(origin + (plain ? "/?plain=1&e2e=1" : "/?e2e=1"))
  await page.waitForFunction(() => window.__draw && !window.__draw.getAppState().isLoading)
  const input = page.locator('.demo-tools input[type="file"]')
  await input.setInputFiles({ name: "ordinary.excalidraw", mimeType: "application/vnd.excalidraw+json", buffer })
  await page.waitForFunction(n => window.__draw && !window.__draw.getAppState().isLoading &&
    window.__draw.getSceneElements().length === n, elements.length)
  assert.equal(await page.getByTitle("增强工具", { exact: true }).isVisible(), !plain)
  const result = await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
    const api = window.__draw
    const { offsetLeft, offsetTop, scrollX, scrollY, zoom } = api.getAppState()
    const boxes = api.getSceneElements().map(e => ({
      name: e.type, x: offsetLeft + (e.x + scrollX) * zoom.value, y: offsetTop + (e.y + scrollY) * zoom.value,
      width: e.width * zoom.value, height: e.height * zoom.value,
    }))
    return JSON.parse(JSON.stringify({ elements: api.getSceneElementsIncludingDeleted(), files: api.getFiles(), boxes }))
  })
  assert.deepEqual(result.elements, elements)
  assert.deepEqual(result.files, files)
  for (const b of result.boxes) {
    assert.ok(b.x > clip.x && b.y > clip.y && b.x + b.width < clip.x + clip.width &&
      b.y + b.height < clip.y + clip.height, b.name + " outside comparison region")
  }
  const png = await page.screenshot({ clip })
  const download = page.waitForEvent("download")
  await page.getByRole("button", { name: "导出", exact: true }).click()
  const chunks = []
  for await (const chunk of await (await download).createReadStream()) chunks.push(chunk)
  const exported = JSON.parse(Buffer.concat(chunks))
  assert.deepEqual(exported.elements, elements)
  assert.deepEqual(exported.files, files)
  const image = result.boxes.find(b => b.name === "image")
  await page.mouse.dblclick(image.x + image.width / 2, image.y + image.height / 2)
  await page.waitForFunction(() => window.__draw.getAppState().croppingElementId === "image")
  await page.keyboard.press("Escape")
  await page.waitForFunction(() => !window.__draw.getAppState().croppingElementId)
  const rectangle = result.boxes.find(b => b.name === "rectangle")
  await page.mouse.click(rectangle.x + 50, rectangle.y + 50)
  await page.waitForFunction(() => window.__draw.getAppState().selectedGroupIds.pair)
  assert.equal(await page.getByTestId(/^radar-handle-/).count(), 0)
  const text = result.boxes.find(b => b.name === "text")
  await page.mouse.dblclick(text.x + 50, text.y + 15)
  const editor = page.locator("textarea.excalidraw-wysiwyg")
  assert.equal(await editor.inputValue(), source)
  await page.keyboard.press("Control+Enter")
  await editor.waitFor({ state: "hidden" })
  assert.equal(await page.evaluate(() => window.__draw.getSceneElements().find(e => e.id === "text")?.type), "text")
  assert.deepEqual(errors, [])
  return { png: png.toString("base64"), boxes: result.boxes }
}

try {
  const page = await browser.newPage({ viewport, locale: "zh-CN", deviceScaleFactor: 1 })
  page.setDefaultTimeout(10_000)
  const plain = await read(page, true)
  const enhanced = await read(page, false)
  assert.deepEqual(enhanced.boxes, plain.boxes)
  const { different, ink } = await page.evaluate(async ({ plain, enhanced, clip }) => {
    async function decode(png) {
      const bytes = Uint8Array.from(atob(png), c => c.charCodeAt(0))
      const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }))
      const ctx = new OffscreenCanvas(clip.width, clip.height).getContext("2d")
      ctx.drawImage(bitmap, 0, 0)
      bitmap.close()
      return ctx.getImageData(0, 0, clip.width, clip.height).data
    }
    const a = await decode(plain.png), b = await decode(enhanced.png)
    let different = 0
    const ink = Object.fromEntries(plain.boxes.map(box => [box.name, 0]))
    for (let i = 0; i < a.length; i += 4) {
      if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2] || a[i + 3] !== b[i + 3]) different++
      if (Math.min(a[i], a[i + 1], a[i + 2]) >= 240) continue
      const x = clip.x + (i / 4) % clip.width, y = clip.y + Math.floor(i / 4 / clip.width)
      for (const box of plain.boxes) {
        if (x >= box.x && y >= box.y && x < box.x + box.width && y < box.y + box.height) ink[box.name]++
      }
    }
    return { different, ink }
  }, { plain, enhanced, clip })
  for (const [name, pixels] of Object.entries(ink)) assert.ok(pixels > 100, name + " missing from screenshot")
  assert.equal(different, 0)
  console.log("Compared", clip.width * clip.height, "pixels,", different, "different.",
    "Unchanged import and export, native SVG crop, group selection and literal text editing passed.", ink)
} finally {
  await browser.close()
}
