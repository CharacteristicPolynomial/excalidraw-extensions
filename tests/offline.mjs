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
    await page.keyboard.insertText("结果 \\fr")
    await page.getByRole("option", { name: "\\frac 分数" }).waitFor()
    await page.keyboard.press("Enter")
    await page.keyboard.insertText("1")
    await page.keyboard.press("Tab")
    await page.keyboard.insertText("2")
    await page.keyboard.press("Tab")
    await page.keyboard.insertText("+1")
    assert.equal(await editor.inputValue(), "结果 $\\frac{1}{2}+1$")
    await page.keyboard.press("Control+Enter")
    await page.locator(".xee-math svg[data-xee-formel]").first().waitFor()
    await button("增强工具").click()
    await button("雷达图").click()
    const batch = page.getByLabel("维度文本", { exact: true })
    await batch.fill("精确率 $P$ 90\n召回率 $R$ 60\n$F_1$ 72")
    await batch.press("Control+Enter")
    await button("关闭面板").click()
    await page.getByTestId("radar-handle-0").click()
    assert.equal(await batch.inputValue(), "精确率 $P$ 90\n召回率 $R$ 60\n$F_1$ 72")
    await button("本地保存").click()
    await page.reload()
    await page.locator(".xee-math").nth(3).waitFor({ state: "attached" })
    await button("扩展帮助").click()
    assert.equal(await page.getByRole("dialog").locator("a").count(), 0)
    await button("关闭扩展帮助").click()
    await page.locator('input[type=file][accept*="excalidraw"]').last().setInputFiles("offline-dist/examples/metrics.excalidraw")
    await page.locator(".xee-math").nth(6).waitFor({ state: "attached" })
    await page.evaluate(() => document.fonts.ready.then(() => true))
    const download = page.waitForEvent("download")
    await button("导出").click()
    assert.equal(await (await download).failure(), null)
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
