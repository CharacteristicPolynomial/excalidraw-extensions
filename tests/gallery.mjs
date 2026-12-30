import assert from "node:assert/strict"
import { resolve } from "node:path"
import { chromium } from "@playwright/test"

// Serve only the built HTML in memory. A non-secure origin exercises the
// editor's native download/file input fallback without opening OS dialogs.
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL ?? "msedge" })
try {
  const page = await browser.newPage({ locale: "en-US", viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(10000)
  const url = "http://gallery.test/"
  const errors = []
  page.on("pageerror", error => errors.push(error.message))
  await page.route("**/*", route => {
    const request = route.request()
    if (request.isNavigationRequest() && request.url().startsWith(url)) {
      return route.fulfill({ path: resolve(".local/gallery-dist/index.html"), contentType: "text/html" })
    }
    errors.push(request.url().slice(0, 120))
    return route.abort()
  })
  const open = async suffix => {
    await page.goto(url + suffix)
    await page.getByRole("button", { name: "Extension tools", exact: true }).waitFor()
    assert.equal(await page.locator(".demo-tools, .demo-language").count(), 0)
    assert.equal(await page.locator("html").getAttribute("lang"), "en")
  }
  await open("")
  const overlay = page.locator(".xee-math-layer, .xee-scene-slice")
  assert.equal(await overlay.count(), 0)
  await page.mouse.click(32, 32)
  for (const name of ["Open", "Save to...", "Export image..."]) {
    await page.getByRole("button", { name, exact: true }).waitFor()
  }
  await page.keyboard.press("Escape")
  await page.mouse.click(990, 450)
  const data = page.getByLabel("Dimension data", { exact: true })
  const handle = page.getByTestId("radar-handle-0")
  await handle.waitFor()
  assert.equal(await data.isVisible(), false)
  await page.mouse.dblclick(990, 450)
  const edit = (await data.inputValue()).replace("Recall 60", "Recall 48")
  assert.match(edit, /Recall 48/)
  await data.fill(edit)
  await page.mouse.click(310, 760)
  await data.waitFor({ state: "hidden" })
  const download = page.waitForEvent("download")
  await page.keyboard.press("Control+s")
  const file = await download
  assert.match(file.suggestedFilename(), /\.excalidraw$/)
  const chunks = []
  for await (const chunk of await file.createReadStream()) chunks.push(chunk)
  const buffer = Buffer.concat(chunks)
  const scene = JSON.parse(buffer)
  assert.equal(scene.type, "excalidraw")
  const notes = scene.elements.filter(e => e.type === "image" && e.customData?.excalidrawExtensions?.kind === "markdown")
  assert.equal(notes.length, 1)
  const note = notes[0]
  assert.match(note.customData.excalidrawExtensions.source, /^# Classifier report/)
  assert.equal(scene.files[note.fileId].mimeType, "image/svg+xml")
  assert.match(scene.files[note.fileId].dataURL, /^data:image\/svg\+xml;base64,/)
  const polygon = scene.elements.find(e => e.customData?.excalidrawExtensions?.role === "polygon")
  assert.equal(polygon.customData.excalidrawExtensions.config.dims[1].value, 48)

  await open("?blank=1")
  assert.equal(await overlay.count(), 0)
  await page.mouse.click(32, 32)
  const picker = page.waitForEvent("filechooser")
  await page.getByRole("button", { name: "Open", exact: true }).click()
  await (await picker).setFiles({ name: file.suggestedFilename(), mimeType: "application/json", buffer })
  // Native file opening is asynchronous. Wait for the chart to respond
  // without exposing an imperative test API in the public gallery.
  for (let i = 0; i < 10 && !(await handle.isVisible()); i++) {
    await page.mouse.click(990, 450)
    await handle.waitFor({ state: "visible", timeout: 500 }).catch(error => {
      if (error.name !== "TimeoutError") throw error
    })
  }
  await handle.waitFor()
  assert.equal(await data.isVisible(), false)
  await page.mouse.dblclick(990, 450)
  assert.equal(await data.inputValue(), edit)
  await data.press("Escape")
  await data.waitFor({ state: "hidden" })
  await handle.waitFor()
  assert.deepEqual(errors, [])
  console.log("Gallery passed: native menu, no demo toolbar, editable scene, native save/open round trip.")
} finally {
  await browser.close()
}
