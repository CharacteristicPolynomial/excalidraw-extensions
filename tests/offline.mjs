import assert from "node:assert/strict"
import { resolve } from "node:path"
import { pathToFileURL } from "node:url"
import { chromium } from "@playwright/test"

const url = pathToFileURL(resolve("offline-dist/index.html")).href
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL ?? "msedge" })
try {
  const context = await browser.newContext({ offline: true, locale: "zh-CN", viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  page.setDefaultTimeout(12000)
  const errors = []
  const requests = []
  context.on("request", request => {
    if (!["data:", "blob:"].includes(new URL(request.url()).protocol) && request.url() !== url)
      requests.push(request.url().slice(0, 160))
  })
  page.on("websocket", socket => requests.push(socket.url()))
  page.on("pageerror", error => errors.push(error.message.slice(0, 200)))
  page.on("console", message => {
    if (message.type() === "error") errors.push(message.text().slice(0, 200))
  })
  const button = name => page.getByRole("button", { name, exact: true })
  async function openStandardTools() {
    await button("增强工具").click()
    await button("Markdown").waitFor()
    assert.deepEqual(await page.locator(".xee-choices").getByRole("button").allInnerTexts(), ["Markdown", "雷达图", "标注模式"])
  }
  try {
    await page.goto(url)
    await button("增强工具").waitFor()
    const picker = page.locator(".demo-language")
    for (const [locale, title] of [["en", "Extension tools"], ["ja-JP", "拡張ツール"],
      ["zh-TW", "擴充工具"], ["zh-CN", "增强工具"]]) {
      await picker.selectOption(locale)
      await button(title).waitFor()
      assert.equal(await page.locator("html").getAttribute("lang"), locale)
    }
    await page.mouse.click(320, 760)
    await page.keyboard.press("t")
    await page.mouse.click(390, 238)
    const editor = page.locator("textarea.excalidraw-wysiwyg")
    await editor.waitFor()
    await page.keyboard.insertText("原生 $\\fr")
    assert.equal(await page.getByRole("listbox", { name: "命令补全" }).count(), 0)
    await page.keyboard.press("Control+Enter")
    await editor.waitFor({ state: "hidden" })
    await openStandardTools()
    await button("Markdown").click()
    const strip = page.locator(".xee-md-strip")
    assert.equal(await strip.count(), 0)
    await page.mouse.click(385, 360)
    await editor.waitFor()
    await page.keyboard.insertText("结果 \\fr")
    await page.getByRole("option", { name: "\\frac 分数" }).waitFor()
    await page.keyboard.press("Enter")
    await page.keyboard.insertText("1")
    await page.keyboard.press("Tab")
    await page.keyboard.insertText("2")
    await page.keyboard.press("Tab")
    await page.keyboard.insertText("+1")
    const source = "结果 $\\frac{1}{2}+1$"
    assert.equal(await editor.inputValue(), source)
    assert.equal(await strip.count(), 0)
    assert.equal(await button("完成编辑").count(), 0)
    await page.keyboard.press("Control+Enter")
    await editor.waitFor({ state: "hidden" })
    assert.equal(await strip.count(), 0)
    await openStandardTools()
    await button("雷达图").click()
    const batch = page.getByLabel("维度文本", { exact: true })
    const { width, height } = page.viewportSize()
    await page.mouse.move(width / 2, height / 2)
    assert.equal(await page.getByTestId("placement-label").count(), 0)
    assert.equal(await page.getByTestId("radar-ghost").count(), 0)
    assert.equal(await page.evaluate(() => getComputedStyle(document.elementFromPoint(innerWidth / 2, innerHeight / 2)).cursor), "crosshair")
    assert.equal(await batch.isVisible(), false)
    assert.equal(await page.getByTestId(/^radar-handle-/).count(), 0)
    const ghost = page.getByTestId("radar-ghost")
    await page.mouse.move(width / 2 - 164, height / 2 - 164)
    await page.mouse.down()
    await page.mouse.move(width / 2 + 164, height / 2 + 164, { steps: 8 })
    await ghost.locator("svg text").first().waitFor({ state: "attached" })
    await page.mouse.up()
    await ghost.waitFor({ state: "hidden" })
    const top = page.getByTestId("radar-handle-0")
    await top.waitFor()
    assert.equal(await batch.isVisible(), false)
    assert.equal(await page.getByTestId(/^radar-handle-/).count(), 6)
    const editData = async () => {
      // The first axis starts at 90 on a chart with radius 164.
      const { x, y, width, height } = await top.boundingBox()
      await page.mouse.dblclick(x + width / 2 + 20, y + height / 2 + 164 * .9 + 12)
      await batch.and(page.locator("textarea:focus")).waitFor()
    }
    await editData()
    assert.equal(await batch.inputValue(), "维度1 90\n维度2 80\n维度3 65\n维度4 85\n维度5 70\n维度6 55")
    const dimensions = "精确率 $P$ 90\n召回率 $R$ 60\n$F_1$ 72"
    await batch.fill(dimensions)
    await batch.press("Control+Enter")
    await batch.waitFor({ state: "hidden" })
    await top.waitFor()
    assert.equal(await page.getByTestId(/^radar-handle-/).count(), 3)
    await editData()
    assert.equal(await batch.inputValue(), dimensions)
    await batch.fill(dimensions + "\n新增 50")
    await batch.press("Escape")
    await batch.waitFor({ state: "hidden" })
    await top.waitFor()
    assert.equal(await page.getByTestId(/^radar-handle-/).count(), 3)
    await button("本地保存").click()
    await page.reload()
    await button("增强工具").waitFor()
    const readFile = async () => {
      const download = page.waitForEvent("download")
      await button("导出").click()
      const result = await download
      assert.equal(await result.failure(), null)
      const chunks = []
      for await (const chunk of await result.createReadStream()) chunks.push(chunk)
      return JSON.parse(Buffer.concat(chunks).toString())
    }
    function notes(scene) {
      const images = scene.elements.filter(el => el.type === "image" && el.customData?.excalidrawExtensions?.kind === "markdown")
      for (const image of images) {
        const file = scene.files[image.fileId]
        assert.equal(file.mimeType, "image/svg+xml")
        assert.match(file.dataURL, /^data:image\/svg\+xml;base64,/)
      }
      return images.map(el => el.customData.excalidrawExtensions.source)
    }
    const saved = await readFile()
    assert.deepEqual(notes(saved), [source])
    assert.equal(saved.elements.find(el => el.type === "image").customData.excalidrawExtensions.options.hand, true)
    assert.ok(saved.elements.some(e => e.type === "text" && e.text === "原生 $\\fr" && !e.customData))
    assert.ok(saved.elements.some(e => e.customData?.excalidrawExtensions?.config?.dims?.length === 3))
    await button("扩展帮助").click()
    assert.equal(await page.getByRole("dialog").locator("a").count(), 0)
    await button("关闭扩展帮助").click()
    const old = button("增强工具")
    const before = await old.elementHandle()
    await page.locator('input[type=file][accept*="excalidraw"]').last().setInputFiles("offline-dist/examples/metrics.excalidraw")
    await before.waitForElementState("hidden")
    await old.waitFor()
    await page.evaluate(() => document.fonts.ready.then(() => true))
    assert.ok(notes(await readFile()).length > 0)
    assert.deepEqual(requests, [])
    assert.deepEqual(errors, [])
    console.log("Offline file passed: four UI languages, cold launch, completion, math, radar, local save, reload, help, import/export. No external resources.")
  } catch (error) {
    console.error({ requests: requests.slice(0, 8), errors: errors.slice(0, 8) })
    throw error
  }
} finally {
  await browser.close()
}
