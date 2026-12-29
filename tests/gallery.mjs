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
  const math = page.locator(".xee-math")
  await math.nth(6).waitFor({ state: "attached" })
  await page.mouse.click(32, 32)
  for (const name of ["Open", "Save to...", "Export image..."]) {
    await page.getByRole("button", { name, exact: true }).waitFor()
  }
  await page.keyboard.press("Escape")
  await page.mouse.click(990, 450)
  const data = page.getByLabel("Dimension data", { exact: true })
  const edit = (await data.inputValue()).replace("Recall $R$ 60", "Recall $R$ 48")
  assert.match(edit, /Recall \$R\$ 48/)
  await data.fill(edit)
  await data.press("Control+Enter")
  await page.mouse.click(310, 760)
  const download = page.waitForEvent("download")
  await page.keyboard.press("Control+s")
  const file = await download
  assert.match(file.suggestedFilename(), /\.excalidraw$/)
  const chunks = []
  for await (const chunk of await file.createReadStream()) chunks.push(chunk)
  const buffer = Buffer.concat(chunks)
  assert.equal(JSON.parse(buffer).type, "excalidraw")

  await open("?blank=1")
  assert.equal(await math.count(), 0)
  await page.mouse.click(32, 32)
  const picker = page.waitForEvent("filechooser")
  await page.getByRole("button", { name: "Open", exact: true }).click()
  await (await picker).setFiles({ name: file.suggestedFilename(), mimeType: "application/json", buffer })
  await math.nth(6).waitFor({ state: "attached" })
  await page.mouse.click(990, 450)
  assert.equal(await data.inputValue(), edit)
  await page.getByTestId("radar-handle-0").waitFor()
  assert.deepEqual(errors, [])
  console.log("Gallery passed: native menu, no demo toolbar, editable scene, native save/open round trip.")
} finally {
  await browser.close()
}
