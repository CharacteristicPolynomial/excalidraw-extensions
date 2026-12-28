import { locales } from "../src/i18n"
import { expect, test, type Page } from "@playwright/test"
import { readFile } from "node:fs/promises"
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types"

type TestWindow = Window & { __draw?: ExcalidrawImperativeAPI }
type Point = { x: number; y: number }
type Metadata = {
  role: string
  index: number
  config?: {
    dims: { name: string; value: number }[]
    grid?: "circle"; markers?: boolean; fill: string; levels: number; color: string; showValues: boolean
  }
}

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true })
const tools = (page: Page) => page.getByTitle("增强工具", { exact: true })
const handle = (page: Page, index = 0) => page.getByTestId(`radar-handle-${index}`)
const handles = (page: Page) => page.getByTestId(/^radar-handle-\d+$/)
const panel = (page: Page) => page.getByRole("form", { name: "编辑雷达图" })
const field = (page: Page, label: string) => panel(page).getByLabel(label, { exact: true })

const batch = (page: Page) => field(page, "维度文本")
async function batchLines(page: Page) {
  return (await batch(page).inputValue()).split("\n")
}
async function commitLines(page: Page, lines: string[]) {
  await batch(page).fill(lines.join("\n"))
  await batch(page).press("Control+Enter")
  await expect(batch(page)).not.toBeFocused()
}
function dataPoint(s: Scene, index: number) {
  return selected(s)?.points[index]
}

async function open(page: Page, plain = false) {
  await page.goto(plain ? "/?plain=1&e2e=1" : "/?e2e=1")
  await ready(page)
  if (!plain) await expect(tools(page)).toBeVisible()
  await page.evaluate(() => document.fonts.ready.then(() => true))
}

async function ready(page: Page, previousId?: string) {
  await page.waitForFunction(id => {
    const api = (window as TestWindow).__draw
    return api && api.id !== id && api.getAppState().width > 0 && !api.getAppState().isLoading
  }, previousId, { timeout: 15_000 })
}

// All observations come from the public API. Interactions use the same controls as a user.
async function scene(page: Page) {
  return page.evaluate(() => {
    const api = (window as TestWindow).__draw!
    const { scrollX, scrollY, offsetLeft, offsetTop, width, height, zoom, selectedElementIds } = api.getAppState()
    const elements = api.getSceneElements().map(el => ({
      id: el.id, type: el.type, x: el.x, y: el.y, width: el.width, height: el.height,
      group: el.groupIds[0], selected: !!selectedElementIds[el.id],
      text: el.type === "text" ? el.text : "",
      fontSize: el.type === "text" ? el.fontSize : null,
      points: el.type === "line" ? el.points.map(([x, y]) => ({ x: el.x + x, y: el.y + y })) : [],
      meta: el.customData?.excalidrawExtensions as Metadata | undefined,
    }))
    return { id: api.id, elements, scrollX, scrollY, offsetLeft, offsetTop, width, height, zoom: zoom.value }
  })
}

type Scene = Awaited<ReturnType<typeof scene>>
const polygons = (s: Scene) => s.elements.filter(el => el.meta?.role === "polygon")
const selected = (s: Scene) => polygons(s).find(el => el.selected)!
const member = (s: Scene, role: string, index: number) => s.elements.find(el =>
  el.group === selected(s).group && el.meta?.role === role && el.meta.index === index)!
const view = (s: Scene, p: Point) => ({
  x: (p.x + s.scrollX) * s.zoom + s.offsetLeft,
  y: (p.y + s.scrollY) * s.zoom + s.offsetTop,
})
function axisPoint(s: Scene, index: number, percent: number) {
  const [c, e] = member(s, "axis", index).points
  return { x: c.x + (e.x - c.x) * percent / 100, y: c.y + (e.y - c.y) * percent / 100 }
}

async function insert(page: Page, floating = true) {
  const count = polygons(await scene(page)).length
  await tools(page).click()
  const sidebar = page.getByRole("tabpanel")
  if (floating) {
    await expect(sidebar).toBeHidden()
    await button(page, "雷达图").click()
  } else {
    await expect(page.getByRole("tab", { name: "增强工具", exact: true })).toBeVisible()
    await sidebar.getByRole("button", { name: "雷达图", exact: true }).click()
    await expect(sidebar).toBeHidden()
  }
  await expect.poll(async () => polygons(await scene(page)).length).toBe(count + 1)
  await expect(handles(page)).toHaveCount(6)
  await expect(panel(page)).toBeVisible()
  await expect(page.getByTestId("radar-add-axis")).toHaveCount(0)
  await expect(button(page, "添加维度")).toBeVisible()
  await expect(button(page, "编辑数据")).toHaveCount(0)
  const s = await scene(page)
  expect(s.elements.filter(el => el.group === selected(s).group).every(el => el.selected)).toBe(true)
  return s
}

async function drag(page: Page, from: Point, to: Point) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 12 })
  await page.mouse.up()
}

async function movePanel(page: Page, dx: number, dy = 0) {
  const grip = (await button(page, "移动面板").boundingBox())!
  const from = { x: grip.x + 10, y: grip.y + 10 }
  await drag(page, from, { x: from.x + dx, y: from.y + dy })
}

async function startVertexDrag(page: Page, index: number, percent: number) {
  const s = await scene(page)
  const from = await handle(page, index).boundingBox()
  expect(from).toBeTruthy()
  const expected = view(s, dataPoint(s, index))
  const x = from!.x + from!.width / 2
  const y = from!.y + from!.height / 2
  expect(Math.hypot(x - expected.x, y - expected.y)).toBeLessThan(1.5)
  const to = view(s, axisPoint(s, index, percent))
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 10 })
  return s
}

async function dragVertex(page: Page, index: number, percent: number, cancel?: "Escape" | "pointercancel") {
  const s = await startVertexDrag(page, index, percent)
  if (cancel) {
    await expect(handle(page, index)).toHaveAccessibleName(`时效性 ${percent}`)
    expect(selected(await scene(page)).meta).toEqual(selected(s).meta)
    if (cancel === "Escape") await page.keyboard.press("Escape")
    else await handle(page, index).dispatchEvent("pointercancel", { pointerId: 1 })
  }
  await page.mouse.up()
}

async function checkVertex(page: Page, index: number, value: number) {
  await expect.poll(async () => {
    const s = await scene(page)
    const point = dataPoint(s, index)
    if (!point) return null
    const target = axisPoint(s, index, value)
    if (selected(s).meta?.config?.markers) {
      const dot = member(s, "marker", index)
      if (dot?.type !== "ellipse" || Math.hypot(dot.x + dot.width / 2 - target.x, dot.y + dot.height / 2 - target.y) > 0.1) return null
    }
    return [
      selected(s).meta!.config!.dims[index].value,
      Number(member(s, "value", index).text.replace("%", "")),
      Math.hypot(point.x - target.x, point.y - target.y) < 0.1,
    ]
  }).toEqual([value, value, true])
}

// Clicking the centre of a native text item avoids the extension's vertex buttons.
function labelCenter(s: Scene, index: number) {
  const label = member(s, "label", index)
  return view(s, { x: label.x + label.width / 2, y: label.y + label.height / 2 })
}

async function moveGroup(page: Page, dx: number, dy: number) {
  const before = await scene(page)
  const from = labelCenter(before, 0)
  await drag(page, from, { x: from.x + dx, y: from.y + dy })
  await expect.poll(async () => selected(await scene(page))?.x).toBeCloseTo(
    selected(before).x + dx / before.zoom, 0)
  await expect(handle(page)).toBeVisible()
}

async function exportFile(page: Page) {
  const pending = page.waitForEvent("download")
  await button(page, "导出").click()
  const file = await pending
  expect(file.suggestedFilename()).toMatch(/\.excalidraw$/)
  const chunks: Buffer[] = []
  for await (const chunk of await file.createReadStream()) chunks.push(chunk)
  return Buffer.concat(chunks)
}

async function loadFile(page: Page, buffer: Buffer) {
  const { id } = await scene(page)
  const pending = page.waitForEvent("filechooser")
  await button(page, "导入").click()
  await (await pending).setFiles({ name: "radar.excalidraw", mimeType: "application/json", buffer })
  await ready(page, id)
}

test.beforeEach(async ({ context, page, baseURL }) => {
  await context.route("**/*", route =>
    new URL(route.request().url()).origin === new URL(baseURL!).origin ? route.continue() : route.abort())
  await open(page)
})

test("Insert a six-axis chart and undo a vertex drag", async ({ page }) => {
  const initial = await insert(page)
  expect(selected(initial).meta!.config!.dims.map(d => d.value)).toEqual([90, 80, 65, 85, 70, 55])
  await checkVertex(page, 1, 80)
  await dragVertex(page, 1, 50)
  await checkVertex(page, 1, 50)
  // A tap inside the hit target, 8 px off the axis point, must not edit or push history.
  const beforeTap = await allRecords(page)
  const top = view(initial, selected(initial).points[0])
  await page.mouse.click(top.x, top.y + 8)
  await checkVertex(page, 0, 90)
  expect(await allRecords(page)).toEqual(beforeTap)
  await page.keyboard.press("Control+z")
  await checkVertex(page, 1, 80)
  await page.keyboard.press("Control+Shift+z")
  await checkVertex(page, 1, 50)
  for (const cancel of ["Escape", "pointercancel"] as const) {
    await dragVertex(page, 1, 35, cancel)
    await checkVertex(page, 1, 50)
    await expect(handle(page, 1)).toHaveAccessibleName("时效性 50")
  }
  await page.mouse.click(310, 690)
  await expect(handles(page)).toHaveCount(0)
  await expect(panel(page)).toBeHidden()
})

test("Pan, zoom, move and resize charts with three to twelve axes", async ({ page }) => {
  const initial = await insert(page)
  await page.keyboard.down("Space")
  await drag(page, { x: 320, y: 650 }, { x: 260, y: 675 })
  await page.keyboard.up("Space")
  await expect.poll(async () => (await scene(page)).scrollX).not.toBe(initial.scrollX)
  await page.mouse.move(720, 450)
  await page.keyboard.down("Control")
  await page.mouse.wheel(0, -50)
  await page.keyboard.up("Control")
  await expect.poll(async () => (await scene(page)).zoom).not.toBe(initial.zoom)
  await dragVertex(page, 1, 50)
  await checkVertex(page, 1, 50)
  await moveGroup(page, -77, -32)
  await dragVertex(page, 1, 63)
  await checkVertex(page, 1, 63)

  const before = await scene(page)
  const group = before.elements.filter(e => e.group === selected(before).group)
  const corner = view(before, {
    x: Math.max(...group.flatMap(e => e.points.length ? e.points.map(p => p.x) : [e.x + e.width])),
    y: Math.max(...group.flatMap(e => e.points.length ? e.points.map(p => p.y) : [e.y + e.height])),
  })
  await page.keyboard.down("Shift")
  await drag(page, { x: corner.x + 4, y: corner.y + 4 }, { x: corner.x + 68, y: corner.y + 68 })
  await page.keyboard.up("Shift")
  await expect.poll(async () => selected(await scene(page))?.width).toBeGreaterThan(selected(before).width)
  await expect(handle(page)).toBeVisible()
  await dragVertex(page, 0, 114)
  await checkVertex(page, 0, 100)
  for (const i of [0, 1]) {
    await dragVertex(page, i, -15)
    await checkVertex(page, i, 0)
  }
  await expect(batch(page)).toBeVisible()
  await expect(panel(page).getByRole("button", { name: /^(应用|取消)$/ })).toHaveCount(0)
  const lines = await batchLines(page)
  lines[0] = "准确率 75"
  lines[1] = "中文维度名称 45"
  await batch(page).fill(lines.join("\n"))
  await expect(handle(page, 0)).toHaveAccessibleName("准确率 75")
  await expect(handle(page, 1)).toHaveAccessibleName("中文维度名称 45")
  await checkVertex(page, 0, 0)
  await checkVertex(page, 1, 0)
  await batch(page).press("Control+Enter")
  await checkVertex(page, 0, 75)
  await checkVertex(page, 1, 45)
  for (const i of [5, 4, 3]) await commitLines(page, lines.slice(0, i))
  await expect(handles(page)).toHaveCount(3)
  await page.keyboard.press("Control+z")
  await expect(handles(page)).toHaveCount(4)
  expect((await batchLines(page))[3]).toBe("资源效率 85")
  await checkVertex(page, 3, 85)
  await page.keyboard.press("Control+Shift+z")
  await expect(handles(page)).toHaveCount(3)
  expect(await batchLines(page)).toHaveLength(3)
  await checkVertex(page, 0, 75)
  await checkVertex(page, 1, 45)
  const triangle = await scene(page)
  expect(member(triangle, "label", 1).text.replace(/\s/g, "")).toBe("中文维度名称")
  expect(selected(triangle).meta!.config!.dims).toHaveLength(3)
  expect(triangle.elements).toHaveLength(4 + 1 + 4 * 3) // rings, polygon, axis/marker/label/value per dimension
  for (const el of triangle.elements) {
    expect(el.selected && el.group === selected(triangle).group).toBe(true)
    if (el.type === "text") expect(el.text.trim()).not.toBe("")
    else if (el.meta?.role === "marker") expect(el.type).toBe("ellipse")
    else expect(el.points).toHaveLength(el.meta?.role === "axis" ? 2 : 4)
  }
  await batch(page).fill("准确率 75\n中文维度名称 45")
  await expect(panel(page).getByRole("alert")).toContainText("至少")
  await batch(page).press("Escape")
  for (let i = 3; i < 12; i++) {
    await button(page, "添加维度").click()
    await page.getByLabel("原位修改名称 " + (i + 1), { exact: true }).press("Escape")
  }
  await expect(button(page, "添加维度")).toBeDisabled()
  await expect(handles(page)).toHaveCount(12)
  await dragVertex(page, 11, 90)
  await checkVertex(page, 11, 90)
  expect((await batchLines(page))[11]).toBe("维度 12 90")
  await batch(page).press("Control+a")
  await batch(page).press("Backspace")
  await expect(batch(page)).toHaveValue("")
  await expect(handles(page)).toHaveCount(12)
  await button(page, "关闭面板").click()
  await expect(panel(page)).toHaveCount(0)
  await checkVertex(page, 1, 45)
  const topLabel = labelCenter(await scene(page), 0)
  await page.mouse.click(290, 780)
  await expect(handles(page)).toHaveCount(0)
  await page.mouse.click(topLabel.x, topLabel.y)
  await expect(batch(page)).toBeVisible()
  const twelve = await batchLines(page)
  expect(twelve[1]).toBe("中文维度名称 45")
  await commitLines(page, [twelve[1], twelve[0], ...twelve.slice(2)])
  await checkVertex(page, 0, 45)
  await page.getByRole("combobox", { name: "网格层数" }).selectOption("5")
  await field(page, "显示数值").uncheck()
  await expect.poll(async () => selected(await scene(page))?.meta?.config).toMatchObject({
    levels: 5, showValues: false,
  })
  const styled = await scene(page)
  expect(member(styled, "label", 0).text).toBe("中文维度名称")
  expect(styled.elements.filter(el => el.meta?.role === "ring")).toHaveLength(5)
  expect(styled.elements.filter(el => el.meta?.role === "value")).toHaveLength(0)
  await expect(panel(page)).toBeVisible()
})

test("Copy, ungroup, undo and isolate unrelated selections", async ({ page, context }) => {
  const original = selected(await insert(page))
  await page.keyboard.press("Control+d")
  await expect.poll(async () => polygons(await scene(page)).length).toBe(2)
  await expect(handle(page)).toBeVisible()
  const copy = selected(await scene(page))
  expect(copy.group).not.toBe(original.group)
  // Keep the copy's top text clear of the original chart's upper-left label.
  await moveGroup(page, -225, -70)
  await dragVertex(page, 1, 40)
  await checkVertex(page, 1, 40)
  const s = await scene(page)
  expect(polygons(s).find(e => e.id === original.id)?.meta).toEqual(original.meta)

  const label = member(s, "label", 0)
  const from = labelCenter(s, 0)
  await page.keyboard.press("Control+Shift+g")
  await expect(handles(page)).toHaveCount(0)
  await expect(panel(page)).toBeHidden()
  await page.mouse.click(290, 780)
  await drag(page, from, { x: from.x - 45, y: from.y - 35 })
  const moved = await scene(page)
  expect(moved.elements.find(el => el.id === label.id)?.x).toBeCloseTo(label.x - 45, 0)
  expect(polygons(moved).find(el => el.id === copy.id)?.x).toBe(selected(s).x)
  await page.keyboard.press("Control+z")
  await expect.poll(async () => (await scene(page)).elements.find(el => el.id === label.id)?.x).toBe(label.x)
  await page.keyboard.press("Control+z")
  // Excalidraw can record the blank click between ungrouping and moving the text
  // as a selection-only change. In that case the loose items are selected again.
  await expect.poll(async () => polygons(await scene(page)).find(el => el.id === copy.id)?.selected).toBe(true)
  const reselected = await scene(page)
  if (!selected(reselected).group) {
    expect(reselected.elements.filter(e => e.selected)).toHaveLength(s.elements.filter(e => e.selected).length)
    await page.keyboard.press("Control+z")
  }
  await expect.poll(async () => polygons(await scene(page)).find(el => el.id === copy.id)?.group).toBe(copy.group)
  await page.mouse.click(290, 780)
  await page.mouse.click(from.x, from.y)
  await expect(handle(page)).toBeVisible()
  await checkVertex(page, 1, 40)

  await button(page, "只读").click()
  await expect(handles(page)).toHaveCount(0)
  await expect(panel(page)).toBeHidden()
  await expect(tools(page)).toBeHidden()
  await button(page, "退出只读").click()
  await page.keyboard.press("Control+a")
  await expect(handles(page)).toHaveCount(0)
  await expect(panel(page)).toBeHidden()

  const file = await exportFile(page)
  for (const scenario of ["普通分组", "损坏配置", "未知版本"]) {
    await test.step(scenario, async () => {
      const doc = JSON.parse(file.toString("utf8"))
      for (const el of doc.elements) {
        const m = el.customData?.excalidrawExtensions
        if (!m) continue
        if (scenario === "普通分组") delete el.customData.excalidrawExtensions
        else if (scenario === "损坏配置" && m.role === "polygon") m.config.dims[0].value = 101
        else if (scenario === "未知版本") m.schemaVersion = 99
      }
      const fresh = await context.newPage()
      await open(fresh)
      await loadFile(fresh, Buffer.from(JSON.stringify(doc)))
      await expect.poll(async () => (await scene(fresh)).elements.length).toBe(s.elements.length)
      const restored = await scene(fresh)
      const text = restored.elements.find(e => e.id === label.id)!
      const position = view(restored, { x: text.x + text.width / 2, y: text.y + text.height / 2 })
      await fresh.mouse.click(position.x, position.y)
      await expect.poll(async () => (await scene(fresh)).elements.filter(e => e.selected).length).toBeGreaterThan(1)
      await expect(handles(fresh)).toHaveCount(0)
      await expect(panel(fresh)).toBeHidden()
      await fresh.close()
    })
  }
})

async function drawRectangle(page: Page) {
  await page.mouse.click(320, 610)
  await page.keyboard.press("r")
  await drag(page, { x: 290, y: 700 }, { x: 375, y: 770 })
  await page.keyboard.press("Escape")
  const rectangle = (await scene(page)).elements.find(el => el.type === "rectangle")
  expect(rectangle).toBeDefined()
  return rectangle!
}

test("Restore drawings across reloads, file imports and plain canvases", async ({ page, browser, baseURL }) => {
  const rectangle = await drawRectangle(page)
  await insert(page)
  await moveGroup(page, -230, 0)
  await insert(page)
  await moveGroup(page, 185, 0)
  // The second chart has moved under its stationary panel.
  await movePanel(page, 185)
  await dragVertex(page, 1, 50)
  await checkVertex(page, 1, 50)
  const saved = await scene(page)
  const file = await exportFile(page)
  expect(JSON.parse(file.toString("utf8")).type).toBe("excalidraw")
  await button(page, "本地保存").click()
  await page.reload()
  await ready(page)
  await expect.poll(async () => polygons(await scene(page)).length).toBe(2)
  const refreshed = await scene(page)
  await page.mouse.click(300, 590)
  await page.keyboard.press("Control+a")
  await page.keyboard.press("Delete")
  await expect.poll(async () => (await scene(page)).elements.length).toBe(0)
  await button(page, "重新打开").click()
  await ready(page, refreshed.id)
  await expect.poll(async () => polygons(await scene(page)).length).toBe(2)
  await expect.poll(async () => (await scene(page)).elements.find(e => e.id === rectangle.id)?.x).toBe(rectangle.x)

  // Isolated contexts have no local data from the exporting page.
  for (const plain of [false, true]) {
    const fresh = await browser.newPage({ baseURL, locale: "zh-CN", viewport: { width: 1440, height: 900 } })
    await fresh.route("**/*", route =>
      new URL(route.request().url()).origin === new URL(baseURL!).origin ? route.continue() : route.abort())
    await open(fresh, plain)
    expect((await scene(fresh)).elements).toHaveLength(0)
    await loadFile(fresh, file)
    await expect.poll(async () => (await scene(fresh)).elements.length).toBe(saved.elements.length)
    const restored = await scene(fresh)
    const native = (s: Scene) => s.elements.map(({ id, type, text, points, group }) => ({ id, type, text, points, group }))
    expect(native(restored)).toEqual(native(saved))
    const label = member(saved, "label", 0)
    const from = view(restored, { x: label.x + label.width / 2, y: label.y + label.height / 2 })
    await fresh.mouse.click(from.x, from.y)
    await expect.poll(async () => selected(await scene(fresh))?.id).toBe(selected(saved).id)
    if (plain) {
      await expect(tools(fresh)).toHaveCount(0)
      await expect(handles(fresh)).toHaveCount(0)
      await expect(panel(fresh)).toBeHidden()
    } else {
      await expect(handle(fresh)).toBeVisible()
      await expect(handle(fresh, 1)).toHaveAccessibleName("时效性 50")
      await dragVertex(fresh, 1, 35)
      await checkVertex(fresh, 1, 35)
      expect(polygons(await scene(fresh)).map(el => el.meta!.config!.dims[1].value)).toEqual([80, 35])
    }
    await fresh.close()
  }
})

// Simulate independent updates through the same public API available to an embedding app.
// The "NEVER" action keeps them out of the user's local undo stack.
type RemotePatch = {
  isDeleted?: boolean; x?: number; locked?: boolean; angle?: number; annotate?: boolean
}

async function remoteUpdate(page: Page, ids: string[], patch: RemotePatch) {
  await page.evaluate(({ ids, patch }) => {
    const api = (window as TestWindow).__draw!
    const { annotate, angle, ...changes } = patch
    api.updateScene({
      elements: api.getSceneElementsIncludingDeleted().map(el => ids.includes(el.id) ? {
        ...el, ...changes,
        angle: (angle ?? el.angle) as typeof el.angle,
        customData: annotate ? { ...el.customData, thirdParty: { note: el.id } } : el.customData,
        version: el.version + 1, versionNonce: el.versionNonce + 1,
      } : el),
      captureUpdate: "NEVER",
    })
  }, { ids, patch })
}

function allRecords(page: Page) {
  return page.evaluate(() => (window as TestWindow).__draw!.getSceneElementsIncludingDeleted())
}

test("Cancel a drag if its target changes or disappears", async ({ page }) => {
  const initial = await insert(page)
  const id = selected(initial).id
  await startVertexDrag(page, 1, 45)
  await expect(handle(page, 1)).toHaveAccessibleName("时效性 45")
  await remoteUpdate(page, [id], { annotate: true })
  await expect(handle(page, 1)).toHaveAccessibleName("时效性 80")
  await page.mouse.up()
  await checkVertex(page, 1, 80)
  expect((await allRecords(page)).find(el => el.id === id)?.customData?.thirdParty).toEqual({ note: id })

  await startVertexDrag(page, 1, 60)
  await expect(handle(page, 1)).toHaveAccessibleName("时效性 60")
  await remoteUpdate(page, initial.elements.map(el => el.id), { isDeleted: true })
  await expect(handles(page)).toHaveCount(0)
  await page.mouse.up()
  expect((await scene(page)).elements).toHaveLength(0)
  const records = await allRecords(page)
  expect(records).toHaveLength(initial.elements.length)
  expect(records.every(el => el.isDeleted)).toBe(true)
})

test("Preserve concurrent changes, deleted elements and stacking order", async ({ page }) => {
  const rectangle = await drawRectangle(page)
  await page.keyboard.press("Control+a")
  await page.keyboard.press("Control+d")
  await expect.poll(async () => (await scene(page)).elements.length).toBe(2)
  await page.keyboard.press("Delete")
  await expect.poll(async () => (await scene(page)).elements.length).toBe(1)
  const s = await insert(page)
  const annotated = [selected(s).id, member(s, "value", 1).id, member(s, "marker", 1).id]
  await remoteUpdate(page, annotated, { annotate: true })
  const before = await allRecords(page)
  const tombstone = before.find(el => el.isDeleted)
  expect(tombstone).toBeDefined()
  await startVertexDrag(page, 1, 50)
  await expect(handle(page, 1)).toHaveAccessibleName("时效性 50")
  await remoteUpdate(page, [rectangle.id], { x: 380 })
  await page.mouse.up()
  await checkVertex(page, 1, 50)
  const after = await allRecords(page)
  expect(after.find(e => e.id === rectangle.id)?.x).toBe(380)
  expect(after.find(e => e.id === tombstone!.id)).toEqual(tombstone)
  expect(after.map(e => [e.id, e.index])).toEqual(before.map(e => [e.id, e.index]))
  for (const id of annotated) {
    const e = after.find(el => el.id === id)!
    expect(e.customData?.thirdParty).toEqual({ note: id })
    expect(e.version).toBeGreaterThan(before.find(el => el.id === id)!.version)
  }
  const unchanged = before.filter(e => !annotated.includes(e.id) && e.id !== rectangle.id)
  expect(after.filter(e => !annotated.includes(e.id) && e.id !== rectangle.id)).toEqual(unchanged)
})

test("Protect locked, rotated, incomplete and partially edited groups", async ({ page }) => {
  const s = await insert(page)
  const id = selected(s).id
  const enterGroup = (group: string | null) => page.evaluate(editingGroupId => {
    const api = (window as TestWindow).__draw!
    api.updateScene({ appState: { editingGroupId }, captureUpdate: "NEVER" })
  }, group)
  await enterGroup(selected(s).group)
  await expect(handles(page)).toHaveCount(0)
  await tools(page).click()
  await button(page, "雷达图").click()
  await expect(page.getByText("请先退出组内编辑，再插入图形")).toBeVisible()
  expect(polygons(await scene(page))).toHaveLength(1)
  await enterGroup(null)
  await expect(handles(page)).toHaveCount(6)
  for (const patch of [{ locked: true }, { angle: Math.PI / 6 }]) {
    await remoteUpdate(page, [id], patch)
    await expect(handles(page)).toHaveCount(0)
    await expect(panel(page)).toBeHidden()
    expect((await allRecords(page)).find(el => el.id === id)).toMatchObject(patch)
    await remoteUpdate(page, [id], { locked: false, angle: 0 })
    await expect(handles(page)).toHaveCount(6)
  }
  await remoteUpdate(page, [member(s, "axis", 2).id], { isDeleted: true })
  await expect(handles(page)).toHaveCount(0)
  expect((await scene(page)).elements).toHaveLength(s.elements.length - 1)
  expect(polygons(await scene(page))).toEqual(polygons(s))
})

test("Open the sample in a compact viewport", async ({ page }) => {
  await page.setViewportSize({ width: 651, height: 523 })
  await page.goto("/?sample=1&e2e=1")
  await ready(page)
  await expect.poll(async () => {
    const s = await scene(page)
    return s.elements.filter(e => e.type === "text" &&
      view(s, e).y > 65 && view(s, { x: e.x, y: e.y + e.height }).y < 455).length
  }).toBe(12)
  const s = await scene(page)
  const label = s.elements.find(e => e.text === "准确率")!
  const target = view(s, { x: label.x + label.width / 2, y: label.y + label.height / 2 })
  await page.mouse.click(target.x, target.y)
  await expect(handles(page)).toHaveCount(6)
  // The compact viewport has less room than the chart and panel combined.
  await expect(batch(page)).toBeVisible()
  await button(page, "关闭面板").click()
  await expect(panel(page)).toBeHidden()
  await dragVertex(page, 1, 50)
  await checkVertex(page, 1, 50)
})

test("Save the current panel edit and restore it on reload", async ({ page }) => {
  const original = selected(await insert(page))
  await expect(batch(page)).toBeVisible()
  const reloadAndSelect = async () => {
    await page.reload()
    await ready(page)
    const restored = await scene(page)
    const label = restored.elements.find(el => el.meta?.role === "label" && el.meta.index === 0)!
    const p = view(restored, { x: label.x + label.width / 2, y: label.y + label.height / 2 })
    await page.mouse.click(p.x, p.y)
    await expect(handles(page)).toHaveCount(6)
    await expect(batch(page)).toBeVisible()
    expect(selected(await scene(page)).id).toBe(original.id)
  }
  await dragVertex(page, 1, 50)
  await checkVertex(page, 1, 50)
  expect((await batchLines(page))[1]).toBe("时效性 50")
  await button(page, "本地保存").click()
  await reloadAndSelect()
  await checkVertex(page, 1, 50)

  await batch(page).fill((await batch(page).inputValue()).replace("时效性 50", "响应时间 37"))
  // Do not press Enter, blur manually or close the panel before saving.
  await button(page, "本地保存").click()
  await reloadAndSelect()
  await checkVertex(page, 1, 37)
  const saved = await scene(page)
  expect(member(saved, "label", 1).text).toBe("响应时间")
  expect(selected(saved).meta!.config!.dims[1]).toEqual({ name: "响应时间", value: 37 })

  await dragVertex(page, 1, 72)
  await checkVertex(page, 1, 72)
  expect((await batchLines(page))[1]).toBe("响应时间 72")
  await page.keyboard.press("Control+z")
  await checkVertex(page, 1, 37)
})

test("Keep initial dimensions independent of viewport and zoom", async ({ page }) => {
  function checkSize(s: Scene) {
    const members = s.elements.filter(el => el.group === selected(s).group)
    const axes = members.filter(el => el.meta?.role === "axis")
    expect(axes).toHaveLength(6)
    for (const { points: [c, e] } of axes) {
      expect(Math.hypot(e.x - c.x, e.y - c.y)).toBeCloseTo(164, 6)
      expect(view(s, c).x).toBeCloseTo(s.offsetLeft + s.width / 2, 1)
      expect(view(s, c).y).toBeCloseTo(s.offsetTop + s.height / 2, 1)
    }
    const texts = members.filter(el => el.type === "text")
    expect(texts).toHaveLength(12)
    expect(texts.every(el => el.fontSize === 20)).toBe(true)
  }

  const initial = await insert(page)
  checkSize(initial)
  await page.mouse.move(400, 450)
  await page.keyboard.down("Control")
  await page.mouse.wheel(0, 125)
  await page.keyboard.up("Control")
  await expect.poll(async () => (await scene(page)).zoom).toBeLessThan(initial.zoom)
  const zoomed = await insert(page)
  expect(zoomed.zoom).toBeLessThan(initial.zoom)
  checkSize(zoomed)

  await page.setViewportSize({ width: 651, height: 523 })
  await expect.poll(async () => (await scene(page)).width).toBe(651)
  const compact = await insert(page)
  expect(compact.height).toBe(523)
  checkSize(compact)
})

test.describe("Gallery", () => {
  test.use({ deviceScaleFactor: 2 })
  test("Match canvas dimensions on high-density displays", async ({ page }) => {
    await loadFile(page, await readFile("examples/metrics.excalidraw"))
    await expect(page.locator(".xee-math-layer .xee-math")).toHaveCount(7)
    const checkScale = async (selector: string) => {
      const layers = page.locator(selector)
      await expect.poll(() => layers.evaluateAll(nodes => nodes.length > 0 && nodes.every(node => {
        const svg = node as SVGSVGElement
        return Math.abs(svg.width.baseVal.value - svg.viewBox.baseVal.width) < 0.1 &&
          Math.abs(svg.height.baseVal.value - svg.viewBox.baseVal.height) < 0.1
      }))).toBe(true)
    }
    await checkScale(".xee-scene-slice > svg")
    const s = await scene(page)
    const axis = s.elements.find(e => e.meta?.role === "axis" && e.meta.index === 0)!
    const p = view(s, axis.points[0])
    await page.mouse.click(p.x, p.y)
    await expect(handles(page)).toHaveCount(6)
    await startVertexDrag(page, 1, 65)
    await checkScale(".xee-preview > div:first-child > svg")
    await page.mouse.up()
    await checkVertex(page, 1, 65)
  })
})

test("Render math in radar labels across edits, font changes and reopening", async ({ page }) => {
  await insert(page)
  const lines = await batchLines(page)
  lines[0] = "$F_1$ 90"
  lines[1] = "精度 $P$ 80"
  lines[3] = "$\\frac{TP}{TP+FN}$ 85"
  await batch(page).fill(lines.join("\n"))
  await expect(page.locator(".xee-preview .xee-equation")).toHaveCount(3)
  await batch(page).press("Control+Enter")
  const labels = page.locator(".xee-math-layer .xee-math")
  await expect(labels).toHaveCount(3)
  async function checkLayout() {
    const s = await scene(page)
    for (const i of [0, 1, 3]) {
      const label = member(s, "label", i), value = member(s, "value", i)
      expect(label.text + " " + value.text).toBe(lines[i])
      expect(value.x - label.x - label.width).toBeCloseTo(7)
      const width = await page.locator('.xee-math-layer [data-text-id="' + label.id + '"] > div')
        .evaluate(el => (el as HTMLElement).offsetWidth)
      expect(Math.abs(width - label.width)).toBeLessThanOrEqual(1)
    }
  }
  await checkLayout()
  await startVertexDrag(page, 2, 40)
  await expect(page.locator(".xee-preview .xee-equation")).toHaveCount(3)
  await page.mouse.up()
  await checkVertex(page, 2, 40)
  const point = labelCenter(await scene(page), 0)
  await page.mouse.click(point.x, point.y)
  const input = page.getByLabel("原位修改名称 1", { exact: true })
  await expect(input).toHaveValue("$F_1$")
  await input.fill("$\\alpha$")
  await input.press("Enter")
  lines[0] = "$\\alpha$ 90"
  await expect(handle(page)).toHaveAccessibleName(lines[0])
  await checkLayout()
  await page.getByRole("region", { name: "选定形状操作" }).getByTitle("大", { exact: true }).click()
  await expect.poll(async () => member(await scene(page), "label", 0).fontSize).toBe(28)
  await checkLayout()
  await button(page, "本地保存").click()
  await page.reload()
  await ready(page)
  await expect(labels).toHaveCount(3)
  const saved = await scene(page)
  const axis = saved.elements.find(e => e.meta?.role === "axis" && e.meta.index === 0)!
  const p = view(saved, axis.points[0])
  await page.mouse.click(p.x, p.y)
  await expect(handles(page)).toHaveCount(6)
  await checkLayout()
})

test("Separate frame and data colors through undo and reload", async ({ page }) => {
  await insert(page)
  const inspector = page.getByRole("region", { name: "选定形状操作" })
  const pick = (name: string) => inspector.getByRole("button", { name, exact: true }).click()
  async function check(frame: string, ink: string, fill: string) {
    await expect.poll(async () => {
      const elements = (await allRecords(page)).filter(e => !e.isDeleted)
      if (!elements.length) return ["missing"]
      return elements.flatMap(e => {
        const { role, index } = e.customData!.excalidrawExtensions
        const guide = role === "axis" || (role === "ring" && index < 3)
        const data = ["polygon", "marker", "value"].includes(role)
        return e.strokeColor === (data ? ink : frame) && e.opacity === (guide ? 24 : 100) &&
          (role !== "marker" || (e.backgroundColor === ink && e.fillStyle === "solid")) &&
          (role !== "polygon" || e.backgroundColor === fill) &&
          (role !== "ring" || e.backgroundColor === "transparent") ? [] :
          [[role, index, e.strokeColor, e.opacity, e.backgroundColor]]
      })
    }).toEqual([])
  }
  await check("#343a40", "#1971c2", "#a5d8ff")
  await pick("#e03131")
  await check("#e03131", "#1971c2", "#a5d8ff")
  await page.keyboard.press("Control+z")
  await check("#343a40", "#1971c2", "#a5d8ff")
  await page.keyboard.press("Control+Shift+z")
  await check("#e03131", "#1971c2", "#a5d8ff")
  await pick("#b2f2bb")
  await check("#e03131", "#2f9e44", "#b2f2bb")
  await pick("#1971c2")
  await check("#1971c2", "#2f9e44", "#b2f2bb")
  await pick("transparent")
  await check("#1971c2", "#1971c2", "transparent")
  await page.keyboard.press("Control+z")
  await check("#1971c2", "#2f9e44", "#b2f2bb")
  await button(page, "本地保存").click()
  await page.reload()
  await ready(page)
  await check("#1971c2", "#2f9e44", "#b2f2bb")
})

test("Preserve native styles during a drag", async ({ page }) => {
  const initial = await insert(page)
  const inspector = page.getByRole("region", { name: "选定形状操作" })
  // The native region has zero height. Its positioned controls are visible.
  await expect(inspector.getByRole("button", { name: "#e03131", exact: true })).toBeVisible()
  await expect(inspector.getByRole("button", { name: "交叉线条", exact: true })).toBeVisible()
  await expect(batch(page)).toBeVisible()
  await expect(panel(page).getByText(/颜色|填充|配色/)).toHaveCount(0)
  await expect(panel(page).getByLabel(/颜色|填充|配色/)).toHaveCount(0)
  await expect(panel(page).locator('input[type="color"]')).toHaveCount(0)
  await expect(panel(page).getByRole("combobox")).toHaveCount(1)
  await expect(field(page, "网格层数")).toHaveValue("4")
  await expect(field(page, "显示数值")).toBeChecked()

  // Read native element fields, not the toolbar's selected CSS classes. Excalidraw
  // writes some nominally line-only properties (including roundness) to text too.
  const readStyles = async () => (await allRecords(page)).filter(el => !el.isDeleted).map(el => ({
    id: el.id, type: el.type, role: el.customData!.excalidrawExtensions.role, strokeColor: el.strokeColor, backgroundColor: el.backgroundColor,
    fillStyle: el.fillStyle, strokeWidth: el.strokeWidth, strokeStyle: el.strokeStyle,
    roundness: el.roundness, roughness: el.roughness, seed: el.seed, opacity: el.opacity,
    ...(el.type === "text" ? {
      fontFamily: el.fontFamily, lineHeight: el.lineHeight, fontSize: el.fontSize, textAlign: el.textAlign,
    } : {}),
  }))
  const clickButton = (name: string) => () => inspector.getByRole("button", { name, exact: true }).click()
  const clickOption = (name: string) => () => inspector.getByTitle(name, { exact: true }).click()
  const change = async (name: string, action: () => Promise<void>, fields: object, textOnly = false) => {
    await test.step(name, async () => {
      const targets = (await readStyles()).filter(el => el.role !== "marker" && (!textOnly || el.type === "text"))
      await action()
      await expect.poll(async () => (await readStyles()).filter(el => el.role !== "marker" && (!textOnly || el.type === "text")))
        .toMatchObject(targets.map(el => ({ id: el.id, ...fields })))
      await expect(handles(page)).toHaveCount(6)
      await expect(panel(page)).toBeVisible()
    })
  }
  await clickButton("#e03131")()
  await expect.poll(async () => (await readStyles()).filter(e => ["axis", "ring", "label"].includes(e.role))
    .map(e => e.strokeColor)).toEqual(Array(16).fill("#e03131"))
  await test.step("原生背景仅填充数据区，网格保持透明", async () => {
    await clickButton("#b2f2bb")()
    const filled = initial.elements.filter(el => ["ring", "polygon"].includes(el.meta!.role))
    await expect.poll(async () => (await readStyles()).filter(style => filled.some(el => el.id === style.id)))
      .toMatchObject(filled.map(el => ({
        id: el.id, backgroundColor: el.meta!.role === "polygon" ? "#b2f2bb" : "transparent",
      })))
    await expect(handles(page)).toHaveCount(6)
  })
  await change("填充", clickButton("交叉线条"), { fillStyle: "cross-hatch" })
  await change("描边宽度", clickOption("粗"), { strokeWidth: 2 })
  await change("边框样式", clickOption("虚线"), { strokeStyle: "dashed" })
  await test.step("圆润只替换网格，保留描边、填充和直线能力图", async () => {
    await clickOption("圆润")()
    await expect.poll(async () => (await readStyles()).filter(e => e.type === "ellipse" && e.role === "ring")).toHaveLength(4)
    const styles = await readStyles()
    for (const ring of styles.filter(e => e.type === "ellipse" && e.role === "ring")) {
      expect(ring).toMatchObject({ strokeColor: "#e03131", backgroundColor: "transparent", strokeStyle: "dashed" })
    }
    expect(styles.find(e => e.id === selected(initial).id)).toMatchObject({
      type: "line", roundness: null, strokeColor: "#2f9e44", backgroundColor: "#b2f2bb", fillStyle: "cross-hatch",
    })
    expect(selected(await scene(page)).points).toEqual(selected(initial).points)
  })
  await change("线条风格", clickOption("漫画家"), { roughness: 2 })
  await change("字体", clickButton("Normal"), { fontFamily: 6, lineHeight: 1.35 }, true)
  await change("字体大小", clickOption("大"), { fontSize: 28 }, true)
  await change("文本对齐", clickOption("居中"), { textAlign: "center" }, true)
  await inspector.getByRole("slider").press("ArrowLeft")
  await expect.poll(async () => (await readStyles()).map(e => e.opacity).sort((a, b) => a - b))
    .toEqual([...Array(9).fill(22), ...Array(20).fill(90)])
  const styled = await readStyles()
  await dragVertex(page, 1, 50)
  await checkVertex(page, 1, 50)
  expect(await readStyles()).toEqual(styled)
  await expect(handles(page)).toHaveCount(6)
})

test("Keep the library and place extension tools next to the toolbar", async ({ page }) => {
  await page.locator("label").filter({ has: page.getByRole("checkbox", { name: "素材库", exact: true }) }).click()
  await expect(page.getByRole("tabpanel")).toBeVisible()
  await button(page, "关闭").click()
  await expect(button(page, "增强工具")).toBeVisible()
  await insert(page)
  await dragVertex(page, 1, 50)
  await checkVertex(page, 1, 50)
  await expect(batch(page)).toBeVisible()
  expect((await batchLines(page))[1]).toBe("时效性 50")
  await tools(page).click()
  await expect(button(page, "雷达图")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(button(page, "雷达图")).toBeHidden()
  await expect(panel(page)).toBeVisible()
  await button(page, "关闭面板").click()
  await expect(panel(page)).toBeHidden()
})

test("Place large text outside the axes and undo font changes", async ({ page }) => {
  const initial = await insert(page)
  const layout = (s: Scene) => s.elements.filter(e => e.type === "text").map(e => ({
    id: e.id, size: e.fontSize,
    bounds: [e.x, e.y, e.width, e.height].map(n => Math.round(n * 100) / 100),
  }))
  const original = layout(initial)
  expect(original).toHaveLength(12)
  await page.getByRole("region", { name: "选定形状操作" }).getByTitle("大", { exact: true }).click()
  await expect.poll(async () => layout(await scene(page)).map(e => e.size)).toEqual(Array(12).fill(28))
  await expect(handles(page)).toHaveCount(6)
  // Compare every text box with every axis end. The chart must reflow as
  // soon as the inspector changes the font, before a vertex is dragged.
  await expect.poll(async () => {
    const s = await scene(page)
    const ends = s.elements.filter(e => e.meta?.role === "axis").map(e => e.points[1])
    return s.elements.filter(e => e.type === "text" && ends.some(p =>
      p.x >= e.x && p.x <= e.x + e.width && p.y >= e.y && p.y <= e.y + e.height)).map(e => e.text)
  }).toEqual([])
  const enlarged = layout(await scene(page))
  await page.keyboard.press("Control+z")
  await expect.poll(async () => layout(await scene(page))).toEqual(original)
  await page.keyboard.press("Control+Shift+z")
  await expect.poll(async () => layout(await scene(page))).toEqual(enlarged)
  await expect(handles(page)).toHaveCount(6)
})

test("Fit long CJK labels across font and value changes", async ({ page }) => {
  await insert(page)
  await expect(batch(page)).toBeVisible()
  const names = ["预测能力", "资源效率", "综合评价"].map(name => name.repeat(10))
  for (const [i, name] of names.entries()) {
    const lines = await batchLines(page)
    lines[i] = name + " " + lines[i].split(" ").at(-1)
    await commitLines(page, lines)
    await expect.poll(async () => member(await scene(page), "label", i)?.text).toBe(name)
  }
  const inspector = page.getByRole("region", { name: "选定形状操作" })
  const sizes = [["加大", 36], ["小", 16], ["中", 20], ["大", 28], ["中", 20]] as const
  for (const [title, size] of sizes) {
    await inspector.getByTitle(title, { exact: true }).click()
    await expect.poll(async () => (await scene(page)).elements.filter(e => e.type === "text")
      .map(e => e.fontSize)).toEqual(Array(12).fill(size))
    await expect(handles(page)).toHaveCount(6)
  }
  await field(page, "显示数值").uncheck()
  await expect.poll(async () => (await scene(page)).elements.filter(e => e.meta?.role === "value")).toHaveLength(0)
  await expect(handles(page)).toHaveCount(6)
  await field(page, "显示数值").check()
  await expect.poll(async () => (await scene(page)).elements.filter(e => e.meta?.role === "value")).toHaveLength(6)
  await button(page, "关闭面板").click()
  await inspector.getByRole("button", { name: "Normal", exact: true }).click()
  await expect.poll(async () => (await allRecords(page))
    .filter(e => !e.isDeleted && e.type === "text" && e.fontFamily === 6)).toHaveLength(12)
  await expect(handles(page)).toHaveCount(6)
  await dragVertex(page, 1, 45)
  await checkVertex(page, 1, 45)
  const final = await scene(page)
  expect(names.map((_, i) => member(final, "label", i).text)).toEqual(names)
})

test("Switch charts and yield to the native sidebar", async ({ page }) => {
  await page.goto("/?floating=0&e2e=1")
  await ready(page)
  await expect(panel(page)).toBeHidden()
  await insert(page, false)
  await moveGroup(page, -215, 0)
  await expect(batch(page)).toBeVisible()
  await batch(page).fill((await batch(page).inputValue()).replace("时效性 80", "响应时间 44"))
  await batch(page).press("Control+Enter")
  await checkVertex(page, 1, 44)
  const left = await scene(page)
  const leftPoint = labelCenter(left, 0)

  await insert(page, false)
  await moveGroup(page, 170, 0)
  const right = await scene(page)
  const rightPoint = labelCenter(right, 0)
  const verifySelection = async (chart: Scene, name: string, value: number) => {
    await expect.poll(async () => selected(await scene(page))?.id).toBe(selected(chart).id)
    await expect(handle(page, 1)).toHaveAccessibleName(name + " " + value)
    await expect(batch(page)).toBeVisible()
    expect((await batchLines(page))[1]).toBe(name + " " + value)
    await expect(button(page, "编辑数据")).toHaveCount(0)
    await checkVertex(page, 1, value)
  }
  await verifySelection(right, "时效性", 80)
  await button(page, "关闭面板").click()
  await page.mouse.click(leftPoint.x, leftPoint.y)
  await verifySelection(left, "响应时间", 44)
  await button(page, "关闭面板").click()
  await page.mouse.click(rightPoint.x, rightPoint.y)
  await verifySelection(right, "时效性", 80)

  const toggleSidebar = async () => {
    await tools(page).click()
    await expect(page.getByRole("tabpanel")).toBeVisible()
    await expect(panel(page)).toBeHidden()
    await button(page, "关闭").click()
    await expect(page.getByRole("tabpanel")).toBeHidden()
  }
  await toggleSidebar()
  await verifySelection(right, "时效性", 80)

  await button(page, "关闭面板").click()
  await expect(panel(page)).toBeHidden()
  await dragVertex(page, 1, 66)
  await checkVertex(page, 1, 66)
  await expect(panel(page)).toBeHidden()
  await toggleSidebar()
  await expect(panel(page)).toBeHidden()
  await page.mouse.click(300, 760)
  await expect(handles(page)).toHaveCount(0)
  await expect(panel(page)).toBeHidden()
  await page.mouse.click(rightPoint.x, rightPoint.y)
  await verifySelection(right, "时效性", 66)
  await button(page, "关闭面板").click()
  await page.mouse.click(leftPoint.x, leftPoint.y)
  await verifySelection(left, "响应时间", 44)
})

async function textPoint(page: Page, role: "label" | "value", index: number) {
  const s = await scene(page)
  const e = member(s, role, index)
  return view(s, { x: e.x + e.width / 2, y: e.y + e.height / 2 })
}

test("Support IME input, validation, Tab and dragging from labels", async ({ page }) => {
  await insert(page)
  const point = await textPoint(page, "label", 1)
  await page.mouse.click(point.x, point.y)
  const name = page.getByLabel("原位修改名称 2", { exact: true })
  const value = page.getByLabel("原位修改数值 2", { exact: true })
  await expect(name).toBeFocused()
  expect(await page.evaluate(() => !!(window as TestWindow).__draw!.getAppState().editingTextElement)).toBe(false)
  await name.fill("优先工单平均响应时长")
  await expect(name).toHaveCSS("text-align", "right")
  const box = (await name.boundingBox())!
  const s = await scene(page)
  expect(box.x).toBeGreaterThan(view(s, axisPoint(s, 1, 100)).x)
  expect(member(s, "label", 1).text).toBe("时效性")
  await name.press("Tab")
  await expect(value).toBeFocused()
  await value.fill("101")
  await expect(value).toHaveAttribute("aria-invalid", "true")
  // A wide name can extend past the fixed panel. The focused inline input
  // stays in front, and the panel can be dragged to reveal the native text.
  const editing = (await value.boundingBox())!
  expect(await value.evaluate(el => {
    const r = el.getBoundingClientRect()
    return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === el
  })).toBe(true)
  await value.press("Enter")
  await checkVertex(page, 1, 80)
  await movePanel(page, 170)
  expect((await panel(page).boundingBox())!.x).toBeGreaterThan(editing.x + editing.width)
  const p = await textPoint(page, "value", 1)
  await page.mouse.click(p.x, p.y)
  await value.fill("28")
  await expect(handle(page, 1)).toHaveAccessibleName("优先工单平均响应时长 28")
  await checkVertex(page, 1, 80)
  await value.press("Escape")
  await checkVertex(page, 1, 80)
  await page.mouse.click(p.x, p.y)
  await value.fill("56")
  await value.press("Enter")
  await checkVertex(page, 1, 56)
  await page.keyboard.press("Control+z")
  await checkVertex(page, 1, 80)
  await moveGroup(page, 40, 25)
  await expect(name).toHaveCount(0)
  await expect(panel(page)).toBeVisible()
})

test("Add, focus, delete and restore a dimension", async ({ page }) => {
  await insert(page)
  const remove = page.getByTestId("radar-remove-axis")
  await expect(page.getByTestId("radar-add-axis")).toHaveCount(0)
  await panel(page).getByRole("button", { name: "添加维度" }).click()
  const name = page.getByLabel("原位修改名称 7", { exact: true })
  await expect(name).toBeFocused()
  await expect(handles(page)).toHaveCount(7)
  await name.press("Escape")
  await page.keyboard.press("Control+z")
  await expect(handles(page)).toHaveCount(6)
  await checkVertex(page, 1, 80)
  await page.keyboard.press("Control+Shift+z")
  await expect(handles(page)).toHaveCount(7)
  await checkVertex(page, 6, 50)
  await checkVertex(page, 1, 80)
  const p = await textPoint(page, "label", 6)
  await page.mouse.move(p.x, p.y)
  await expect(remove).toHaveAccessibleName("删除「维度 7」维度")
  const b = (await remove.boundingBox())!
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 20 })
  await remove.click()
  await checkVertex(page, 1, 80)
  await expect(handles(page)).toHaveCount(6)
  await page.keyboard.press("Control+z")
  await expect(handles(page)).toHaveCount(7)
  await checkVertex(page, 1, 80)
  await checkVertex(page, 6, 50)
})

test("Show the panel on selection and preserve native context menus", async ({ page }) => {
  await insert(page)
  await expect(panel(page)).toHaveCSS("font-size", "12px")
  await expect(panel(page).getByText(/雷达参数|圆形网格/)).toHaveCount(0)
  await expect(batch(page)).toBeVisible()
  await expect(panel(page).getByRole("button", { name: /批量编辑/ })).toHaveCount(0)
  await expect(panel(page).getByText("每行一项，名称和数值用空格分隔")).toHaveCount(0)
  await expect(field(page, "网格层数")).toBeVisible()
  await expect(field(page, "显示数值")).toBeChecked()
  const editor = (await batch(page).boundingBox())!
  const card = (await panel(page).boundingBox())!
  expect(card.y + card.height - editor.y - editor.height).toBeLessThan(16)
  const p = await textPoint(page, "label", 1)
  await page.mouse.click(p.x, p.y, { button: "right" })
  await expect(page.getByText("解除编组", { exact: true })).toBeVisible()
  await expect(page.getByRole("group", { name: "雷达图操作" })).toHaveCount(0)
  await page.getByText("复制", { exact: true }).click()
  await expect.poll(async () => polygons(await scene(page)).length).toBe(2)
  await expect(panel(page)).toBeVisible()
  await page.mouse.click(1260, 695)
  await expect(panel(page)).toBeHidden()
})

test("Switch grid shapes and preserve polygon geometry through undo and import", async ({ page }) => {
  const initial = await insert(page)
  const corners = (name: string) => page.getByRole("region", { name: "选定形状操作" })
    .getByTitle(name, { exact: true }).click()
  const stableIds = (s: Scene) => s.elements.filter(e => e.meta!.role !== "ring").map(e => e.id)
  const verify = async (circles: boolean) => {
    await expect(handles(page)).toHaveCount(6)
    await expect.poll(async () => (await scene(page)).elements.filter(e => e.type === "ellipse" && e.meta?.role === "ring"))
      .toHaveLength(circles ? 4 : 0)
    const s = await scene(page)
    const data = selected(s)
    expect(data.meta!.config!.grid).toBe(circles ? "circle" : undefined)
    expect(stableIds(s)).toEqual(stableIds(initial))
    expect(s.elements).toHaveLength(29)
    expect(s.elements.every(e => e.selected)).toBe(true)
    expect(data.points).toHaveLength(7)
    expect(data.points[0]).toEqual(data.points.at(-1))
    const records = await allRecords(page)
    expect(records.find(e => e.id === data.id)).toMatchObject({ type: "line", roundness: null })
    expect(new Set(records.map(e => e.id)).size).toBe(records.length)
    const center = member(s, "axis", 0).points[0]
    for (let i = 0; i < 4; i++) {
      const ring = member(s, "ring", i)
      if (circles) {
        expect(ring.type).toBe("ellipse")
        expect(ring.width).toBeCloseTo(82 * (i + 1))
        expect(ring.height).toBeCloseTo(ring.width)
        expect(ring.x + ring.width / 2).toBeCloseTo(center.x)
        expect(ring.y + ring.height / 2).toBeCloseTo(center.y)
      } else {
        expect(ring.type).toBe("line")
        expect(ring.points).toHaveLength(7)
        expect(ring.points[0]).toEqual(ring.points.at(-1))
      }
    }
    for (let i = 0; i < 6; i++) await checkVertex(page, i, selected(s).meta!.config!.dims[i].value)
  }
  await corners("圆润")
  await verify(true)
  await page.keyboard.press("Control+z")
  await verify(false)
  await page.keyboard.press("Control+z")
  await expect.poll(async () => (await scene(page)).elements).toHaveLength(0)
  await page.keyboard.press("Control+Shift+z")
  await verify(false)
  await page.keyboard.press("Control+Shift+z")
  await verify(true)
  await dragVertex(page, 1, 50)
  await checkVertex(page, 1, 50)
  await corners("尖锐")
  await verify(false)
  await page.keyboard.press("Control+z")
  await verify(true)
  await page.keyboard.press("Control+Shift+z")
  await verify(false)
  await corners("圆润")
  await verify(true)
  const file = await exportFile(page)
  await loadFile(page, file)
  const s = await scene(page)
  const e = s.elements.find(e => e.text === "准确率")!
  const p = view(s, { x: e.x + e.width / 2, y: e.y + e.height / 2 })
  await page.mouse.click(p.x, p.y)
  await verify(true)
  await checkVertex(page, 1, 50)
  await dragVertex(page, 1, 71)
  await checkVertex(page, 1, 71)
  await corners("尖锐")
  await verify(false)
})

test("Drag overlapping vertices in circular charts at different zoom levels", async ({ page }) => {
  await insert(page)
  await expect(batch(page)).toBeVisible()
  await commitLines(page, (await batchLines(page)).slice(0, 5))
  const inspector = page.getByRole("region", { name: "选定形状操作" })
  await inspector.getByTitle("圆润", { exact: true }).click()
  await expect(handles(page)).toHaveCount(5)
  await expect.poll(async () => (await scene(page)).elements.filter(e => e.type === "ellipse" && e.meta?.role === "ring")).toHaveLength(4)
  expect(selected(await scene(page)).points).toHaveLength(6)
  const right = await textPoint(page, "value", 1)
  await page.mouse.move(right.x, right.y)
  const remove = page.getByTestId("radar-remove-axis")
  await expect(remove).toBeVisible()
  const rect = (await remove.boundingBox())!
  expect(rect.x + rect.width).toBeLessThan((await panel(page).boundingBox())!.x)
  await dragVertex(page, 0, 0)
  await dragVertex(page, 1, 0)
  await checkVertex(page, 0, 0)
  await checkVertex(page, 1, 0)
  await commitLines(page, ["准确率 100", ...(await batchLines(page)).slice(1)])
  await checkVertex(page, 0, 100)
  await dragVertex(page, 1, 80)
  await checkVertex(page, 1, 80)
  await button(page, "关闭面板").click()
  await moveGroup(page, -85, -12)
  const before = await scene(page)
  const group = before.elements.filter(e => e.group === selected(before).group)
  const corner = view(before, {
    x: Math.max(...group.flatMap(e => e.points.length ? e.points.map(p => p.x) : [e.x + e.width])),
    y: Math.max(...group.flatMap(e => e.points.length ? e.points.map(p => p.y) : [e.y + e.height])),
  })
  await page.keyboard.down("Shift")
  await drag(page, { x: corner.x + 4, y: corner.y + 4 }, { x: corner.x + 60, y: corner.y + 60 })
  await page.keyboard.up("Shift")
  await expect.poll(async () => selected(await scene(page))?.width).toBeGreaterThan(selected(before).width)
  await dragVertex(page, 1, 50)
  await checkVertex(page, 1, 50)
  await expect(batch(page)).toBeVisible()
  await commitLines(page, (await batchLines(page)).slice(0, 3))
  await expect(handles(page)).toHaveCount(3)
  await dragVertex(page, 2, 44)
  await checkVertex(page, 2, 44)
  await commitLines(page, [...await batchLines(page), ...Array.from({ length: 9 }, (_, i) => "维度 " + (i + 4) + " 50")])
  await expect(handles(page)).toHaveCount(12)
  await dragVertex(page, 11, 77)
  await checkVertex(page, 11, 77)
  expect((await scene(page)).elements.filter(e => e.type === "ellipse" && e.meta?.role === "ring")).toHaveLength(4)
  await inspector.getByTitle("尖锐", { exact: true }).click()
  await expect.poll(async () => (await scene(page)).elements.filter(e => e.type === "ellipse" && e.meta?.role === "ring")).toHaveLength(0)
  expect(selected(await scene(page)).points).toHaveLength(13)
  await checkVertex(page, 11, 77)
})

test("Validate and commit multiline data in one transaction", async ({ page }) => {
  const original = await insert(page)
  await expect(batch(page)).toBeVisible()
  const input = batch(page)
  await expect(input).not.toBeFocused()
  const initialText = await input.inputValue()
  await expect(input).toHaveAttribute("placeholder", "A 90\nB 80\nC 70")
  await expect(input).not.toHaveAttribute("title")
  await input.clear()
  await expect(panel(page).locator("textarea:placeholder-shown")).toHaveCount(1)
  await expect(input).toHaveAttribute("aria-invalid", "false")
  await expect(panel(page).getByRole("alert")).toHaveCount(0)
  expect(selected(await scene(page))).toEqual(selected(original))
  const text = "F1 分数\t100\n\n时效性\t0\n覆盖度\t77\n预测能力\t63"
  await input.fill(text)
  await expect(panel(page).locator("textarea:placeholder-shown")).toHaveCount(0)
  await input.press("Control+End")
  await input.press("Enter")
  await expect(input).toHaveValue(text + "\n")
  await expect(handles(page)).toHaveCount(4)
  await expect(handle(page, 0)).toHaveAccessibleName("F1 分数 100")
  expect(selected(await scene(page))).toEqual(selected(original))
  await input.press("Escape")
  await expect(input).toHaveValue(initialText)
  await expect(handles(page)).toHaveCount(6)
  await input.fill(text.replace("77", "101"))
  await input.press("Control+Enter")
  await expect(input).toBeFocused()
  await expect(input).toHaveAttribute("aria-invalid", "true")
  await expect(panel(page).getByRole("alert")).toContainText("第 4 行")
  expect(selected(await scene(page))).toEqual(selected(original))
  await input.fill(text)
  await input.press("Control+Enter")
  await expect(input).toHaveValue("F1 分数 100\n时效性 0\n覆盖度 77\n预测能力 63")
  await checkVertex(page, 2, 77)
  await page.keyboard.press("Control+z")
  await expect(input).toHaveValue(initialText)
  expect(selected(await scene(page))).toEqual(selected(original))
  await page.keyboard.press("Control+Shift+z")
  await expect(handles(page)).toHaveCount(4)
  await checkVertex(page, 1, 0)
  await checkVertex(page, 3, 63)
})

test("Undo and redo changes to grid shape, levels and axes", async ({ page }) => {
  await insert(page)
  const corners = (name: string) => page.getByRole("region", { name: "选定形状操作" })
    .getByTitle(name, { exact: true }).click()
  const verify = async (n: number, levels: number, circles: boolean) => {
    await expect(handles(page)).toHaveCount(n)
    await expect.poll(async () => {
      const s = await scene(page)
      const rings = s.elements.filter(e => e.meta?.role === "ring")
      return [
        s.elements.length, selected(s)?.points.length, rings.length,
        rings.every(e => circles ? e.type === "ellipse" && e.width === e.height : e.points.length === n + 1),
      ]
    }).toEqual([levels + 4 * n + 1, n + 1, levels, true])
  }
  await corners("圆润")
  await verify(6, 4, true)
  await field(page, "网格层数").selectOption("6")
  await verify(6, 6, true)
  await expect(batch(page)).toBeVisible()
  await commitLines(page, (await batchLines(page)).slice(0, 5))
  await verify(5, 6, true)
  await corners("尖锐")
  await verify(5, 6, false)
  const steps = [[6, 4, false], [6, 4, true], [6, 6, true], [5, 6, true], [5, 6, false]] as const
  for (const [n, levels, circles] of steps.slice(0, -1).reverse()) {
    await page.keyboard.press("Control+z")
    await verify(n, levels, circles)
  }
  await page.keyboard.press("Control+z")
  await expect.poll(async () => (await scene(page)).elements).toHaveLength(0)
  for (const [n, levels, circles] of steps) {
    await page.keyboard.press("Control+Shift+z")
    await verify(n, levels, circles)
  }
  await dragVertex(page, 1, 50)
  await checkVertex(page, 1, 50)
})

test("Reopen a closed panel on click but not drag", async ({ page }) => {
  const initial = await insert(page)
  const center = member(initial, "axis", 0).points[0]
  const original = await allRecords(page)
  const close = async () => {
    await button(page, "关闭面板").click()
    await expect(panel(page)).toBeHidden()
    await expect(handles(page)).toHaveCount(6)
  }
  for (const target of [center, { x: center.x + 125, y: center.y - 35 }]) {
    await close()
    const point = view(initial, target)
    await page.mouse.click(point.x, point.y)
    await expect(panel(page)).toBeVisible()
  }
  await close()
  await handle(page, 1).click()
  await expect(panel(page)).toBeVisible()
  await close()
  const label = labelCenter(initial, 0)
  await page.mouse.click(label.x, label.y)
  await expect(page.getByLabel("原位修改名称 1", { exact: true })).toBeFocused()
  await expect(panel(page)).toBeVisible()
  await page.keyboard.press("Escape")
  expect(await allRecords(page)).toEqual(original)
  await close()
  await moveGroup(page, -65, 20)
  await expect(panel(page)).toBeHidden()
  await dragVertex(page, 1, 66)
  await checkVertex(page, 1, 66)
  await expect(panel(page)).toBeHidden()
  await handle(page, 1).click()
  await expect(panel(page)).toBeVisible()
  expect((await batchLines(page))[1]).toBe("时效性 66")
})

test("Select inside the frame without capturing outer margins", async ({ page }) => {
  const initial = await insert(page)
  const center = member(initial, "axis", 0).points[0]
  const at = (s: Scene, dx: number, dy: number) => view(s, { x: center.x + dx, y: center.y + dy })
  const point = at(initial, 125, -35)
  const original = await allRecords(page)
  await page.mouse.click(360, 680)
  await expect(handles(page)).toHaveCount(0)
  await page.mouse.click(point.x, point.y)
  await expect(handles(page)).toHaveCount(6)
  await expect(batch(page)).toBeVisible()
  await page.mouse.click(point.x, point.y)
  await expect(handles(page)).toHaveCount(6)
  expect((await scene(page)).elements.every(e => e.selected)).toBe(true)
  expect(await allRecords(page)).toEqual(original)
  await commitLines(page, (await batchLines(page)).slice(0, 3))
  const gap = at(initial, -49, 132)
  await page.mouse.click(gap.x, gap.y)
  await expect(handles(page)).toHaveCount(0)
  await page.mouse.click(gap.x, gap.y)
  await expect(handles(page)).toHaveCount(0)
  const label = labelCenter(initial, 0)
  await page.mouse.click(label.x, label.y)
  await expect(handles(page)).toHaveCount(3)
  await page.getByTitle("圆润", { exact: true }).click()
  await expect.poll(async () => (await scene(page)).elements.filter(e => e.type === "ellipse" && e.meta?.role === "ring")).toHaveLength(4)
  await page.mouse.click(360, 680)
  await page.mouse.click(gap.x, gap.y)
  await expect(handles(page)).toHaveCount(3)
  const target = { x: gap.x - 71, y: gap.y - 29 }
  await drag(page, gap, target)
  await expect.poll(async () => member(await scene(page), "axis", 0).x).toBeCloseTo(center.x - 71, 0)
  await page.mouse.move(720, 450)
  await page.keyboard.down("Control")
  await page.mouse.wheel(0, -50)
  await page.keyboard.up("Control")
  await expect.poll(async () => (await scene(page)).zoom).not.toBe(initial.zoom)
  const moved = at(await scene(page), -49 - 71, 132 - 29)
  await page.mouse.click(360, 680)
  await expect(handles(page)).toHaveCount(0)
  await page.mouse.click(moved.x, moved.y)
  await expect(handles(page)).toHaveCount(3)
  await dragVertex(page, 1, 51)
  await page.keyboard.press("Control+z")
  await checkVertex(page, 1, 80)
})

test("Double-click to edit text without entering a group", async ({ page }) => {
  await insert(page)
  await commitLines(page, (await batchLines(page)).slice(0, 4))
  await field(page, "显示数值").uncheck()
  await page.getByTitle("圆润", { exact: true }).click()
  const groupState = () => page.evaluate(() => {
    const state = (window as TestWindow).__draw!.getAppState()
    return [Object.keys(state.selectedElementIds).length, !!state.editingGroupId, !!state.editingTextElement]
  })
  const p = await textPoint(page, "label", 0)
  const input = page.getByLabel("原位修改名称 1", { exact: true })
  for (const selectedFirst of [false, true, false]) {
    if (!selectedFirst) await page.mouse.click(360, 680)
    await page.mouse.dblclick(p.x, p.y)
    await expect(input).toBeFocused()
    expect(await groupState()).toEqual([17, false, false]) // four rings, polygon, four axes, markers and labels
    await input.press("Escape")
  }
  await page.mouse.click(360, 680)
  await page.mouse.dblclick(p.x, p.y)
  await input.fill("命中率")
  await input.press("Enter")
  await expect(handle(page, 0)).toHaveAccessibleName("命中率 90")
  const chart = await scene(page)
  const center = member(chart, "axis", 0).points[0]
  for (const dx of [30, 130]) {
    const q = view(chart, { x: center.x + dx, y: center.y - 30 })
    await page.mouse.click(360, 680)
    await page.mouse.dblclick(q.x, q.y)
    await expect(handles(page)).toHaveCount(4)
    expect(await groupState()).toEqual([17, false, false])
  }
  await field(page, "显示数值").check()
  const number = await textPoint(page, "value", 1)
  await page.mouse.click(360, 680)
  await page.mouse.dblclick(number.x, number.y)
  const value = page.getByLabel("原位修改数值 2", { exact: true })
  await expect(value).toBeFocused()
  await value.fill("36")
  await value.press("Enter")
  await checkVertex(page, 1, 36)
  expect(await groupState()).toEqual([21, false, false])
  await moveGroup(page, -40, 22)
  const after = await scene(page)
  for (const role of ["label", "axis"]) {
    expect(member(after, role, 1).x).toBeCloseTo(member(chart, role, 1).x - 40, 0)
  }
  const point = await textPoint(page, "label", 0)
  await page.keyboard.down("Control")
  await page.mouse.click(point.x, point.y)
  await page.keyboard.up("Control")
  await expect(handles(page)).toHaveCount(0)
  expect(await groupState()).toEqual([1, true, false])
})

test("Respect selection boxes, view mode, native tools and other shapes", async ({ page }) => {
  const s = await insert(page)
  const c = member(s, "axis", 0).points[0]
  const p = view(s, { x: c.x + 125, y: c.y - 35 })
  await page.mouse.click(360, 680)
  await drag(page, p, { x: p.x + 9, y: p.y + 16 })
  await expect(handles(page)).toHaveCount(0)
  await page.keyboard.down("Shift")
  await page.mouse.click(p.x, p.y)
  await page.keyboard.up("Shift")
  await expect(handles(page)).toHaveCount(0)
  await button(page, "只读").click()
  await page.mouse.click(p.x, p.y)
  await button(page, "退出只读").click()
  await expect(handles(page)).toHaveCount(0)
  await page.keyboard.press("r")
  await drag(page, p, { x: p.x + 70, y: p.y + 55 })
  await page.keyboard.press("Escape")
  await page.mouse.click(360, 680)
  await page.mouse.click(p.x, p.y + 15)
  const active = (await scene(page)).elements.filter(e => e.selected)
  expect(active.map(e => e.type)).toEqual(["rectangle"])
  await expect(handles(page)).toHaveCount(0)
})

test("Pin the panel during edits and follow chart movement", async ({ page }) => {
  const original = await insert(page)
  const pos = async () => {
    const rect = (await panel(page).boundingBox())!
    return { x: rect.x, y: rect.y }
  }
  const start = await pos()
  const right = Math.max(...original.elements.filter(e => e.type === "text").map(e => e.x + e.width))
  const gap = start.x - view(original, { x: right, y: 0 }).x
  expect(gap).toBeGreaterThan(20)
  expect(gap).toBeLessThan(26)
  const lines = await batchLines(page)
  await commitLines(page, lines.map(line => line.replace("时效性", "平均响应时间")))
  expect(await pos()).toEqual(start)
  await commitLines(page, lines)
  const grip = button(page, "移动面板")
  await grip.hover()
  await expect(grip.locator("svg")).toHaveCount(0)
  await expect(grip).toHaveCSS("cursor", "grab")
  const gripBox = (await grip.boundingBox())!
  const from = { x: gripBox.x + 30, y: gripBox.y + 16 }
  const to = { x: from.x - 95, y: from.y + 120 }
  const before = await allRecords(page)
  await drag(page, from, to)
  const manual = { x: start.x - 95, y: start.y + 120 }
  expect(await pos()).toEqual(manual)
  await page.mouse.move(to.x, to.y)
  await page.mouse.down()
  await page.mouse.move(from.x, from.y, { steps: 6 })
  await page.keyboard.press("Escape")
  await page.mouse.up()
  expect(await pos()).toEqual(manual)
  expect(await allRecords(page)).toEqual(before)
  await button(page, "添加维度").click()
  await page.getByLabel("原位修改名称 7").press("Escape")
  expect(await pos()).toEqual(manual)
  await commitLines(page, lines)
  expect(await pos()).toEqual(manual)
  await dragVertex(page, 1, 50)
  expect(await pos()).toEqual(manual)
  const samePanel = await panel(page).elementHandle()
  const label = labelCenter(await scene(page), 0)
  await page.mouse.move(label.x, label.y)
  await page.mouse.down()
  for (let step = 1; step <= 6; step++) {
    await page.mouse.move(label.x - 16 * step, label.y + 2 * step)
    await expect.poll(pos).toEqual({ x: start.x - 16 * step, y: start.y + 2 * step })
    expect(await samePanel!.evaluate(node => node.isConnected)).toBe(true)
  }
  await page.mouse.up()
  expect(await pos()).toEqual({ x: start.x - 96, y: start.y + 12 })
  expect(await samePanel!.evaluate(node => node.isConnected)).toBe(true)
  await commitLines(page, lines)
  expect(await pos()).toEqual({ x: start.x - 96, y: start.y + 12 })
  const moved = await scene(page)
  expect(selected(moved).id).toBe(selected(original).id)
  const point = labelCenter(moved, 0)
  await movePanel(page, 45, -65)
  await page.mouse.click(360, 680)
  await expect(panel(page)).toBeHidden()
  await page.mouse.click(point.x, point.y)
  await expect(panel(page)).toBeVisible()
  const reset = await pos()
  expect(reset.x).toBeCloseTo(start.x - 96, 0)
  expect(reset.y).toBeCloseTo(start.y + 12, 0)
  await grip.press("ArrowDown")
  expect(await pos()).toEqual({ ...reset, y: reset.y + 4 })
})

test("Handle Escape during editing and dragging", async ({ page }) => {
  await insert(page)
  const bothVisible = async () => {
    await expect(page.getByTitle("圆润", { exact: true })).toBeVisible()
    await expect(panel(page)).toBeVisible()
    await expect(handles(page)).toHaveCount(6)
  }
  await page.keyboard.press("Escape")
  await bothVisible()
  const input = batch(page)
  const text = await input.inputValue()
  await input.fill(text.replace("时效性 80", "时效性 35"))
  await input.press("Escape")
  await expect(input).toHaveValue(text)
  await bothVisible()
  await dragVertex(page, 1, 60, "Escape")
  await checkVertex(page, 1, 80)
  await bothVisible()
  await page.keyboard.press("Escape")
  await bothVisible()
  await button(page, "关闭面板").click()
  await expect(panel(page)).toBeHidden()
})

test("Keep panel dimensions stable during edits and errors", async ({ page }) => {
  await insert(page)
  const text = batch(page)
  const boxes = async () => [await panel(page).boundingBox(), await text.boundingBox()]
  const initial = await boxes()
  const six = await batchLines(page)
  await expect(text).toHaveAttribute("rows", "12")
  await expect(text).toHaveCSS("resize", "none")
  await commitLines(page, six.slice(0, 3))
  expect(await boxes()).toEqual(initial)
  await text.fill("甲 5\n乙 101\n丙 6")
  await expect(panel(page).getByRole("alert")).toContainText("第 2 行")
  expect(await boxes()).toEqual(initial)
  await text.clear()
  expect(await boxes()).toEqual(initial)
  const full = [...six, ...Array.from({ length: 6 }, (_, i) => "测试维度 " + i + " 50")]
  await commitLines(page, full)
  expect(await boxes()).toEqual(initial)
  expect(await text.evaluate(el => el.scrollHeight <= el.clientHeight)).toBe(true)
  await expect(button(page, "添加维度")).toBeDisabled()
  await field(page, "显示数值").uncheck()
  await field(page, "网格层数").selectOption("8")
  await commitLines(page, ["测试中文长名称 100", ...six])
  expect(await boxes()).toEqual(initial)
})

test("Anchor validation messages to their row and avoid clipping", async ({ page }) => {
  await insert(page)
  const text = batch(page)
  const tip = panel(page).getByRole("alert")
  const lines = await batchLines(page)
  const panelRect = (await panel(page).boundingBox())!
  await text.fill("甲 20\n\n乙 123\n丙 70")
  await expect(tip).toContainText("第 3 行")
  await expect(tip).toHaveCSS("pointer-events", "none")
  expect(await tip.getAttribute("id")).toEqual(await text.getAttribute("aria-describedby"))
  const a = (await tip.boundingBox())!
  const fieldRect = (await text.boundingBox())!
  expect(a.x).toBeGreaterThan(panelRect.x + panelRect.width)
  expect(Math.abs(a.y + a.height / 2 - fieldRect.y - 8 - 2.5 * 21)).toBeLessThan(2)
  await text.fill([...lines, ...lines, "超限 50"].join("\n"))
  await expect(tip).toContainText("第 13 行")
  await text.press("Control+End")
  const end = fieldRect.y + fieldRect.height
  await expect.poll(async () => {
    const b = (await tip.boundingBox())!
    return b.y + b.height / 2
  }).toBeGreaterThan(end - 30)
  expect(await panel(page).boundingBox()).toEqual(panelRect)
  const grip = (await button(page, "移动面板").boundingBox())!
  const start = { x: grip.x + 10, y: grip.y + 10 }
  await drag(page, start, { x: 310, y: start.y })
  const moved = (await panel(page).boundingBox())!
  const flipped = (await tip.boundingBox())!
  expect(flipped.x + flipped.width).toBeLessThan(moved.x)
  await text.fill(lines.join("\n"))
  await expect(tip).toHaveCount(0)
  expect(await panel(page).boundingBox()).toEqual(moved)
  await page.setViewportSize({ width: 380, height: 390 })
  await expect.poll(async () => (await scene(page)).width).toBe(380)
  await text.fill("甲 20\n乙 123\n丙 70")
  await expect(tip).toBeInViewport({ ratio: 1 })
  await expect(tip).toHaveAttribute("data-side", "above")
  await expect(button(page, "关闭面板")).toBeInViewport({ ratio: 1 })
})

test("Drag panel margins without interfering with fields", async ({ page }) => {
  await insert(page)
  const card = panel(page)
  const text = batch(page)
  const first = (await card.boundingBox())!
  const before = await allRecords(page)
  const moveFrom = async (x: number, y: number, dx: number, dy: number) => {
    const b = (await card.boundingBox())!
    const from = { x: b.x + x, y: b.y + y }
    await drag(page, from, { x: from.x + dx, y: from.y + dy })
    expect(await card.boundingBox()).toEqual({ ...b, x: b.x + dx, y: b.y + dy })
    await expect(field(page, "显示数值")).toBeChecked()
  }
  await moveFrom(118, 60, 90, -60)
  await moveFrom(184, 102, -60, 25)
  await moveFrom(6, 173, -90, 12)
  await moveFrom(first.width - 6, 190, 60, 30)
  await moveFrom(115, first.height - 6, 0, -7)
  expect(await card.boundingBox()).toEqual(first)
  expect(await allRecords(page)).toEqual(before)
  const area = (await text.boundingBox())!
  const from = { x: area.x + 11, y: area.y + 16 }
  await drag(page, from, { x: from.x + 63, y: from.y + 22 })
  expect(await text.evaluate(el => {
    const input = el as HTMLTextAreaElement
    return input.selectionEnd > input.selectionStart
  })).toBe(true)
  await text.press("Escape")
  await card.getByText("显示数值", { exact: true }).click()
  await expect(field(page, "显示数值")).not.toBeChecked()
  await field(page, "显示数值").check()
  await field(page, "网格层数").selectOption("5")
  await button(page, "添加维度").click()
  await page.getByLabel("原位修改名称 7").press("Escape")
  expect(await card.boundingBox()).toEqual(first)
  await button(page, "关闭面板").click()
  await expect(card).toBeHidden()
})

test("Align the extension tool across themes and viewport sizes", async ({ page }) => {
  await page.goto("/?floating=0&e2e=1")
  await ready(page)
  const metrics = async (name: RegExp) => {
    const row = page.getByRole("button", { name })
    await row.hover()
    return row.evaluate(el => {
      const s = getComputedStyle(el)
      const r = el.getBoundingClientRect()
      const icon = el.querySelector("svg")!.getBoundingClientRect()
      return {
        height: r.height, font: s.font, color: s.color, hover: s.backgroundColor,
        padding: s.padding, margin: s.margin, gap: s.columnGap, corners: s.borderRadius,
        icon: [icon.x - r.x, icon.y - r.y, icon.width, icon.height],
      }
    })
  }
  const more = button(page, "更多工具")
  await more.click()
  const normal = await metrics(/画框工具/)
  await page.keyboard.press("Escape")
  await tools(page).click()
  const tabs = page.getByRole("tab")
  await expect(tabs).toHaveCount(3)
  const extension = page.getByRole("tab", { name: "增强工具" })
  await expect(extension).toHaveText("")
  expect((await extension.boundingBox())!.width).toBe((await tabs.first().boundingBox())!.width)
  expect(await metrics(/^雷达图$/)).toEqual(normal)
  await expect(button(page, "雷达图").locator("svg")).toHaveCount(1)
  await open(page)
  for (const [width, theme] of [[1440, "light"], [2048, "dark"]] as const) {
    await page.setViewportSize({ width, height: 900 })
    await expect.poll(async () => (await scene(page)).width).toBe(width)
    await page.evaluate(theme => (window as TestWindow).__draw!.updateScene({ appState: { theme } }), theme)
    await more.click()
    const native = await metrics(/画框工具/)
    const original = (await page.getByRole("button", { name: /画框工具/ }).boundingBox())!
    const trigger = (await more.boundingBox())!
    await page.keyboard.press("Escape")
    await tools(page).click()
    const custom = (await tools(page).boundingBox())!
    expect([custom.y, custom.width, custom.height]).toEqual([trigger.y, trigger.width, trigger.height])
    expect(custom.x - trigger.x - trigger.width).toBe(16)
    expect(await metrics(/^雷达图$/)).toEqual(native)
    const item = (await button(page, "雷达图").boundingBox())!
    expect(item.y - custom.y).toBe(original.y - trigger.y)
    expect(item.x + item.width - custom.x).toBeCloseTo(original.x + original.width - trigger.x, 0)
    await page.keyboard.press("Escape")
    await expect(button(page, "雷达图")).toBeHidden()
  }
})

test("Prevent browser zoom over controls while preserving canvas zoom", async ({ page }) => {
  const start = await insert(page)
  // Headless browsers may not apply page zoom. Check the real wheel event's
  // final cancellation flag even when propagation stops before bubbling.
  const events = await page.evaluateHandle(() => {
    const seen: WheelEvent[] = []
    window.addEventListener("wheel", event => seen.push(event), { capture: true, passive: true })
    return seen
  })
  const wheel = async (ctrl = true) => {
    const i = await events.evaluate(list => list.length)
    if (ctrl) await page.keyboard.down("Control")
    await page.mouse.wheel(0, 88)
    if (ctrl) await page.keyboard.up("Control")
    await expect.poll(() => events.evaluate((list, index) => {
      const e = list[index]
      return e && [e.ctrlKey, e.defaultPrevented]
    }, i)).toEqual([ctrl, ctrl])
  }
  const text = batch(page)
  for (const target of [page.getByTitle("圆润", { exact: true }), button(page, "移动面板"),
    field(page, "网格层数"), text, handle(page, 2)]) {
    await target.hover()
    await wheel()
    expect((await scene(page)).zoom).toBe(start.zoom)
  }
  await text.fill("测试 60\n".repeat(24))
  await text.press("Control+Home")
  await text.hover()
  // Edge can leave a small nonzero scroll offset when revealing the caret.
  const beforeWheel = await text.evaluate(el => el.scrollTop)
  await wheel()
  expect(await text.evaluate(el => el.scrollTop)).toBe(beforeWheel)
  await wheel(false)
  await expect.poll(() => text.evaluate(el => el.scrollTop)).toBeGreaterThan(beforeWheel)
  await text.press("Escape")
  const after = await scene(page)
  expect([after.zoom, after.scrollX, after.scrollY]).toEqual([start.zoom, start.scrollX, start.scrollY])
  expect(selected(after)).toEqual(selected(start))
  await page.mouse.move(410, 600)
  await wheel()
  await expect.poll(async () => (await scene(page)).zoom).toBeLessThan(start.zoom)
})

const mixed = "面积是 $\\pi r^2$，直径是 $2r$"
const math = (page: Page) => page.locator(".xee-math")
const handwritten = (page: Page) => math(page).locator("svg[data-xee-formel]")
async function nativeSource(page: Page) {
  return page.evaluate(() => {
    const active = (window as TestWindow).__draw!.getAppState().editingTextElement
    return active?.type === "text" ? active.originalText : null
  })
}
async function insertAndFinish(page: Page, text: string) {
  await page.keyboard.insertText(text)
  // The editing snapshot still holds the source at focus time. Wait for the
  // live scene to receive the keystrokes before clicking off the text.
  await page.waitForFunction(value => {
    const api = (window as TestWindow).__draw!
    const id = api.getAppState().editingTextElement?.id
    return api.getSceneElements().some(e => e.id === id && e.type === "text" && e.originalText === value)
  }, text)
  await page.mouse.click(990, 740)
  await expect.poll(() => nativeSource(page)).toBeNull()
}
async function typeText(page: Page, text: string, x = 510, y = 385) {
  await page.mouse.click(320, 760)
  await page.keyboard.press("t")
  await page.mouse.click(x, y)
  await expect.poll(() => nativeSource(page)).toBe("")
  await insertAndFinish(page, text)
}
async function retype(page: Page, text: string) {
  await page.keyboard.press("Control+a")
  await insertAndFinish(page, text)
}

const completion = (page: Page) => page.getByRole("listbox", { name: "命令补全" })
async function beginCommand(page: Page, x = 405, y = 305) {
  await page.mouse.click(320, 760)
  await page.keyboard.press("t")
  await page.mouse.click(x, y)
  const editor = page.locator("textarea.excalidraw-wysiwyg")
  await expect(editor).toBeFocused()
  return editor
}

test("Complete commands with nested arguments and undo", async ({ page }) => {
  const editor = await beginCommand(page)
  const list = completion(page)
  await page.keyboard.insertText("条件 \\")
  await expect(list.getByRole("option")).toHaveCount(6)
  await expect(list.locator("[role=option] > span:not(.xee-completion-preview)")).toHaveCount(0)
  await expect(page.locator(".xee-completion footer, .xee-completion kbd")).toHaveCount(0)
  await page.keyboard.press("ArrowDown")
  await expect(list.getByRole("option", { selected: true })).toHaveAccessibleName("\\emph 强调")
  await page.keyboard.press("Tab")
  await expect(editor).toHaveValue("条件 \\emph{}")
  await page.keyboard.insertText("成立")
  await page.keyboard.press("Tab")
  await page.keyboard.insertText(" $\\fr")
  await expect(list.getByRole("option", { selected: true })).toHaveAccessibleName("\\frac 分数")
  await page.keyboard.press("Tab")
  await page.keyboard.insertText("\\sq")
  await page.keyboard.press("Tab")
  await page.keyboard.insertText("x")
  await page.keyboard.press("Tab")
  await page.keyboard.press("Tab")
  await page.keyboard.insertText("2")
  await page.keyboard.press("Tab")
  await page.keyboard.insertText("$")
  const source = "条件 \\emph{成立} $\\frac{\\sqrt{x}}{2}$"
  await expect(editor).toHaveValue(source)
  await page.mouse.click(390, 720)
  await expect(math(page).locator(".xee-equation")).toHaveCount(1)
  expect((await scene(page)).elements[0].text).toBe(source)
  await page.keyboard.press("Control+z")
  await expect.poll(async () => (await scene(page)).elements.length).toBe(0)
  await page.keyboard.press("Control+Shift+z")
  await expect.poll(async () => (await scene(page)).elements[0]?.text).toBe(source)
})

test("Continue a formula after a fraction and restore native indentation", async ({ page }) => {
  const editor = await beginCommand(page)
  await page.keyboard.insertText("结果。")
  await page.keyboard.press("ArrowLeft")
  await page.keyboard.insertText("\\fr")
  await expect(completion(page)).toBeVisible()
  await page.keyboard.press("Tab")
  await page.keyboard.insertText("1")
  await page.keyboard.press("Tab")
  await page.keyboard.insertText("2")
  await page.keyboard.press("Tab")
  await page.keyboard.insertText("+1+\\sq")
  await page.keyboard.press("Tab")
  await page.keyboard.insertText("x")
  await page.keyboard.press("Tab")
  await page.keyboard.insertText("-3")
  const source = "结果$\\frac{1}{2}+1+\\sqrt{x}-3$。"
  await expect(editor).toHaveValue(source)
  expect(await editor.evaluate((node: HTMLTextAreaElement) => node.selectionStart)).toBe(source.lastIndexOf("$"))
  await page.keyboard.press("Tab")
  await expect(editor).toHaveValue("    " + source)
  await page.keyboard.press("Shift+Tab")
  await expect(editor).toHaveValue(source)
  await page.keyboard.press("Control+a")
  await page.keyboard.insertText("\\textcolor")
  await page.keyboard.press("Tab")
  await page.keyboard.insertText("red")
  await page.keyboard.press("Tab")
  await page.keyboard.insertText("\\emph")
  await page.keyboard.press("Tab")
  await page.keyboard.insertText("重点")
  await page.keyboard.press("Tab")
  await page.keyboard.insertText("内容")
  await page.keyboard.press("Tab")
  await page.keyboard.insertText("。")
  await expect(editor).toHaveValue("\\textcolor{red}{\\emph{重点}内容}。")
})

test("Accept suggestions with Enter and submit the source with Ctrl+Enter", async ({ page }) => {
  const editor = await beginCommand(page)
  const list = completion(page)
  await page.keyboard.insertText("说明 \\")
  await page.keyboard.press("ArrowDown")
  await expect(list.getByRole("option", { selected: true })).toHaveAccessibleName("\\emph 强调")
  await page.keyboard.press("Enter")
  await expect(list).toBeHidden()
  await expect(editor).toBeFocused()
  await page.keyboard.insertText("重点")
  await page.keyboard.press("Tab")
  await page.keyboard.press("Enter")
  await page.keyboard.insertText("\\fr")
  await expect(list).toBeVisible()
  const source = "说明 \\emph{重点}\n\\fr"
  await expect(editor).toHaveValue(source)
  await page.keyboard.press("Control+Enter")
  await expect(editor).toBeHidden()
  await expect(list).toBeHidden()
  expect((await scene(page)).elements[0].text).toBe(source)
})

test("Position suggestions near edges and dismiss without submitting", async ({ page }) => {
  const editor = await beginCommand(page, 1160, 670)
  const list = completion(page)
  await page.keyboard.insertText("示例\n$\\")
  await expect(list).toBeVisible()
  const box = (await list.boundingBox())!
  expect(box.x + box.width).toBeLessThan(1440)
  expect(box.y + box.height).toBeLessThan(695)
  await page.keyboard.press("Escape")
  await expect(list).toBeHidden()
  await expect(editor).toBeFocused()
  await page.keyboard.insertText("alp")
  await list.getByRole("option", { name: /^\\alpha / }).click()
  await expect(editor).toHaveValue("示例\n$\\alpha")
  await expect(editor).toBeFocused()
  await page.keyboard.press("Control+z")
  await expect(editor).toHaveValue("示例\n$\\alp")
  await page.keyboard.press("Control+a")
  await page.keyboard.insertText("a\\\\")
  await expect(list).toBeHidden()
  await page.keyboard.press("Tab")
  await expect(editor).toHaveValue("    a\\\\")
  await page.keyboard.press("Escape")
  await expect(editor).toBeHidden()
  await beginCommand(page)
  await page.keyboard.insertText("one\n中文 $\\fr")
  await expect(list).toBeVisible()
  const offset = async () => (await list.boundingBox())!.x - (await editor.boundingBox())!.x
  const first = await offset()
  expect(first).toBeGreaterThan(30)
  await page.keyboard.press("Control+=")
  await expect.poll(offset).toBeGreaterThan(first + 3)
})

test("Suspend suggestions during composition and support both radar fields", async ({ page }) => {
  await insert(page)
  const list = completion(page)
  const point = await textPoint(page, "label", 1)
  await page.mouse.click(point.x, point.y)
  const label = page.getByLabel("原位修改名称 2", { exact: true })
  await label.dispatchEvent("compositionstart")
  await label.fill("\\te")
  await expect(list).toBeHidden()
  await label.dispatchEvent("compositionend")
  await page.keyboard.insertText("x")
  await expect(list.getByRole("option", { selected: true })).toHaveAccessibleName("\\textbf 加粗")
  await label.press("Enter")
  await expect(label).toBeFocused()
  await page.keyboard.insertText("响应")
  await label.press("Tab")
  await label.press("Tab")
  const number = page.getByLabel("原位修改数值 2", { exact: true })
  await expect(number).toBeFocused()
  await number.press("Escape")
  expect((await batchLines(page))[1]).toBe("\\textbf{响应} 80")
  const next = await textPoint(page, "label", 1)
  await page.mouse.click(next.x, next.y)
  await expect(label).toBeFocused()
  await page.keyboard.insertText("\\em")
  await list.getByRole("option", { name: "\\emph 强调" }).click()
  await page.keyboard.insertText("响应")
  await label.press("Control+Enter")
  await expect(label).toBeHidden()
  expect((await batchLines(page))[1]).toBe("\\emph{响应} 80")
  const field = batch(page)
  await field.focus()
  await field.press("Control+Home")
  await page.keyboard.insertText("\\alp")
  await expect(list.getByRole("option", { selected: true })).toHaveAccessibleName("\\alpha 阿尔法")
  await field.press("Enter")
  await expect(field).toBeFocused()
  await field.press("Control+Enter")
  expect((await batchLines(page))[0]).toBe("$\\alpha$准确率 90")
  await expect(handles(page)).toHaveCount(6)
})

test("Preserve inline text styles through editing, undo and reload", async ({ page }) => {
  const input = "\\textbf{结论} \\emph{Focus} \\textcolor{#1971c2}{\\underline{重点}} \\sout{旧} \\texttt{v2}"
  await typeText(page, input)
  const block = math(page)
  await expect(block).toHaveText("结论 Focus 重点 旧 v2")
  const part = (text: string) => block.getByText(text, { exact: true })
  await expect(part("结论")).toHaveCSS("font-weight", "700")
  await expect(part("Focus")).toHaveCSS("font-style", "italic")
  await expect(part("重点")).toHaveCSS("text-decoration-line", "underline")
  await expect(part("重点")).toHaveCSS("color", "rgb(25, 113, 194)")
  await expect(part("旧")).toHaveCSS("text-decoration-line", "line-through")
  await expect(part("v2")).toHaveCSS("font-family", /monospace/)
  const width = await block.locator(":scope > div").evaluate(e => (e as HTMLElement).offsetWidth)
  await expect.poll(async () => (await scene(page)).elements[0].width).toBe(width)
  await page.mouse.dblclick(525, 395)
  await expect.poll(() => nativeSource(page)).toBe(input)
  await retype(page, "\\textit{新版} $\\emph{word}+x$")
  await expect(block.locator(".xee-equation svg")).toHaveCount(1)
  await page.keyboard.press("Control+z")
  await expect(block).toHaveText("结论 Focus 重点 旧 v2")
  await button(page, "本地保存").click()
  await page.reload()
  await ready(page)
  await expect(part("重点")).toHaveCSS("color", "rgb(25, 113, 194)")
  expect((await scene(page)).elements).toMatchObject([{ type: "text", text: input }])
})

test("Keep inline styles in radar labels through preview and commit", async ({ page }) => {
  await insert(page)
  const lines = await batchLines(page)
  lines[0] = "\\textbf{精度} $P$ 90"
  lines[1] = "\\emph{耗时} 80"
  await batch(page).fill(lines.join("\n"))
  await expect(page.locator(".xee-preview").getByText("精度", { exact: true })).toHaveCSS("font-weight", "700")
  await batch(page).press("Control+Enter")
  const layer = page.locator(".xee-math-layer")
  await expect(layer.getByText("耗时", { exact: true })).toHaveCSS("font-style", "italic")
  await expect(layer.locator(".xee-equation")).toHaveCount(1)
  await dragVertex(page, 0, 65)
  await checkVertex(page, 0, 65)
  await expect(layer.getByText("精度", { exact: true })).toHaveCSS("font-weight", "700")
  expect((await batchLines(page))[0]).toBe("\\textbf{精度} $P$ 65")
})

test("Edit mixed text and math as one native element", async ({ page }) => {
  await tools(page).click()
  await expect(button(page, "雷达图")).toBeVisible()
  await expect(button(page, "数学公式")).toHaveCount(0)
  await page.mouse.click(310, 650)
  await typeText(page, mixed)
  await expect(handwritten(page)).toHaveCount(2)
  await expect(math(page)).toContainText("面积是")
  await expect(handwritten(page).first().locator("path")).toHaveCount(3)
  const first = (await scene(page)).elements
  expect(first).toHaveLength(1)
  expect(first[0]).toMatchObject({ type: "text", text: mixed, x: 510, y: 385 })
  await page.mouse.dblclick(565, 398)
  await expect.poll(() => nativeSource(page)).toBe(mixed)
  await expect(math(page)).toHaveCount(0)
  await retype(page, "新公式 \\(a^2+b^2\\)")
  await expect(handwritten(page)).toHaveCount(1)
  await page.keyboard.press("Control+z")
  await expect(handwritten(page)).toHaveCount(2)
  expect((await scene(page)).elements[0].text).toBe(mixed)
  await page.keyboard.press("Control+Shift+z")
  await expect(math(page)).toContainText("新公式")
  await page.mouse.click(540, 394)
  await page.keyboard.press("Delete")
  await expect(math(page)).toHaveCount(0)
  await page.keyboard.press("Control+z")
  await expect(math(page)).toContainText("新公式")
})

test("Apply native text styles, move and edit a copy independently", async ({ page }) => {
  await typeText(page, mixed)
  await page.mouse.click(530, 398)
  const style = page.getByRole("region", { name: "选定形状操作" })
  await style.getByRole("button", { name: "#e03131", exact: true }).click()
  await expect(handwritten(page).first()).toHaveCSS("color", "rgb(224, 49, 49)")
  await expect(handwritten(page).first().locator("path").first()).toHaveCSS("fill", "rgb(224, 49, 49)")
  await style.getByTitle("大", { exact: true }).click()
  await expect(handwritten(page).first()).toHaveCSS("font-size", "28px")
  await style.getByRole("button", { name: "Normal", exact: true }).click()
  await expect(math(page).locator("svg text")).toHaveCount(0)
  await expect(handwritten(page)).toHaveCount(0)
  await expect(math(page).locator('path[data-c="1D70B"]')).toHaveCount(1)
  const initial = (await math(page).boundingBox())!
  const from = { x: initial.x + 28, y: initial.y + 14 }
  await drag(page, from, { x: from.x + 102, y: from.y + 60 })
  await expect.poll(async () => (await math(page).boundingBox())!.x).toBeCloseTo(initial.x + 102)
  await page.keyboard.press("Control+d")
  await expect(math(page)).toHaveCount(2)
  const copy = (await math(page).last().boundingBox())!
  await page.mouse.dblclick(copy.x + 45, copy.y + 14)
  await expect.poll(() => nativeSource(page)).toBe(mixed)
  await retype(page, "改成 $z$")
  await expect(math(page).last()).toContainText("改成")
  expect((await scene(page)).elements.map(e => e.text)).toEqual([mixed, "改成 $z$"])
})

test("Paste matrices and preserve malformed math and ordinary prices", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  await insert(page)
  await page.mouse.dblclick(390, 150)
  await expect.poll(() => nativeSource(page)).toBe("")
  const source = "\\[\n\\begin{pmatrix}a & b \\\\ c & d\\end{pmatrix}\n\\]"
  await page.evaluate(text => navigator.clipboard.writeText(text), source)
  await page.keyboard.press("Control+v")
  await page.mouse.click(390, 670)
  await expect(handwritten(page)).toHaveCount(1)
  for (const text of ["$\\badcommand$", "$x^", "$20 和 $30", "普通文字"]) {
    await page.mouse.dblclick(405, 166)
    await expect.poll(() => nativeSource(page)).not.toBeNull()
    await retype(page, text)
    await expect(math(page)).toHaveCount(0)
    expect((await scene(page)).elements.at(-1)?.text).toBe(text)
  }
  expect(polygons(await scene(page))).toHaveLength(1)
})

test("Round-trip text in standard files with and without the extension", async ({ page, browser, baseURL }) => {
  await typeText(page, mixed)
  await button(page, "本地保存").click()
  await page.reload()
  await ready(page)
  await expect(handwritten(page)).toHaveCount(2)
  await button(page, "只读").click()
  await expect(tools(page)).toBeHidden()
  await expect(handwritten(page)).toHaveCount(2)
  await button(page, "退出只读").click()
  const data = await exportFile(page)
  const file = JSON.parse(data.toString())
  expect(file.elements).toHaveLength(1)
  expect(file.elements[0]).toMatchObject({ type: "text", text: mixed, originalText: mixed })
  expect(file.elements[0].customData).toBeUndefined()
  expect(Object.keys(file.files || {})).toEqual([])
  for (const plain of [true, false]) {
    const fresh = await browser.newPage({ baseURL, locale: "zh-CN", viewport: { width: 1440, height: 900 } })
    await fresh.route("**/*", route =>
      new URL(route.request().url()).origin === new URL(baseURL!).origin ? route.continue() : route.abort())
    await open(fresh, plain)
    await loadFile(fresh, data)
    await expect.poll(async () => (await scene(fresh)).elements[0]?.text).toBe(mixed)
    await expect(handwritten(fresh)).toHaveCount(plain ? 0 : 2)
    const s = await scene(fresh)
    const corner = view(s, s.elements[0])
    await fresh.mouse.dblclick(corner.x + 24, corner.y + 10)
    await expect.poll(() => nativeSource(fresh)).toBe(mixed)
    await fresh.close()
  }
})

test("Render and edit math offline after native fonts load", async ({ page, context }) => {
  await typeText(page, "abc 123 xyz")
  await page.evaluate(() => document.fonts.ready.then(() => true))
  const requests: string[] = []
  page.on("request", request => requests.push(request.url()))
  await context.setOffline(true)
  await typeText(page, "$$\\frac{a+b}{c}$$", 445, 240)
  await expect(handwritten(page).locator("rect")).toBeVisible()
  await page.mouse.dblclick(466, 248)
  await expect.poll(() => nativeSource(page)).toBe("$$\\frac{a+b}{c}$$")
  await retype(page, "$x^2+y^2=z^2$")
  await expect(handwritten(page).locator("path")).toHaveCount(8)
  for (const input of ["$\\require{html}$", "$\\includegraphics{https://example.invalid/img}$",
    "$\\href{https://example.invalid}{x}$", "$\\frac{a+b}{c}$"]) {
    await page.mouse.dblclick(466, 248)
    await expect.poll(() => nativeSource(page)).not.toBeNull()
    await retype(page, input)
    await expect(math(page)).toHaveCount(input.includes("frac") ? 1 : 0)
  }
  expect(requests).toEqual([])
})

test("Keep math aligned and editable while panning and zooming", async ({ page }) => {
  await typeText(page, mixed)
  await page.mouse.move(540, 380)
  await page.mouse.wheel(0, 130)
  await expect.poll(async () => (await scene(page)).scrollY).not.toBe(0)
  await page.keyboard.down("Control")
  await page.mouse.wheel(0, -230)
  await page.keyboard.up("Control")
  await expect.poll(async () => (await scene(page)).zoom).toBeGreaterThan(1)
  const s = await scene(page)
  const box = (await math(page).boundingBox())!
  const expected = view(s, s.elements[0])
  expect(box.x).toBeCloseTo(expected.x, 0)
  expect(box.y).toBeCloseTo(expected.y, 0)
  expect(box.width).toBeCloseTo(s.elements[0].width * s.zoom, 0)
  const eq = (await handwritten(page).last().boundingBox())!
  await page.mouse.dblclick(eq.x + eq.width / 2, eq.y + eq.height / 2)
  await expect.poll(() => nativeSource(page)).toBe(mixed)
  await expect(math(page)).toHaveCount(0)
})

test("Create and edit charts with mixed text offline", async ({ page, context }) => {
  await typeText(page, "准确率时效性鲁棒性资源效率覆盖度预测能力面积是 0123456789", 280, 105)
  await page.evaluate(() => document.fonts.ready.then(() => true))
  const requests: string[] = []
  page.on("request", request => requests.push(request.url()))
  await context.setOffline(true)
  await insert(page)
  await startVertexDrag(page, 1, 50)
  await expect(page.locator(".xee-preview svg")).toHaveCount(1)
  await page.mouse.up()
  await checkVertex(page, 1, 50)
  await page.keyboard.press("Control+z")
  await checkVertex(page, 1, 80)
  await typeText(page, "面积是 $\\pi r^2$", 285, 180)
  await expect(handwritten(page)).toHaveCount(1)
  await expect(handwritten(page).locator("path")).toHaveCount(3)
  expect(requests).toEqual([])
})

test("Preserve handwritten pi and distinguish variant letters", async ({ page }) => {
  const source = "$\\pi + π + \\frac{\\pi}{2} + e^{i\\pi} + \\Pi + \\varpi$"
  await typeText(page, source, 300, 320)
  // CuteNote shares the outlines of pi and varpi. The fallback must preserve both.
  const svg = math(page).locator("svg")
  await expect(svg).toBeVisible()
  const shapes = await svg.locator("path").evaluateAll(ps => ps.map(p => p.getAttribute("d")))
  expect(shapes.filter(d => d === shapes[0])).toHaveLength(4)
  expect(new Set([shapes[0], shapes.at(-3), shapes.at(-1)]).size).toBe(3)
  await page.mouse.dblclick(320, 332)
  await expect.poll(() => nativeSource(page)).toBe(source)
})

const integral = "$$\\int_0^1 x^2\\,dx = \\frac{1}{3}$$"

async function expectFitted(page: Page) {
  await expect.poll(async () => {
    const element = (await scene(page)).elements.find(e => e.text === integral)
    if (!element) return false
    const size = await handwritten(page).boundingBox()
    return size && Math.abs(element.width - size.width) < 2 &&
      element.height >= size.height - 1 && element.height < size.height + 12
  }).toBe(true)
}

test("Fit the selection to rendered math and delete in one step", async ({ page }) => {
  await typeText(page, integral, 480, 285)
  await expectFitted(page)
  const box = (await math(page).boundingBox())!
  expect(box.width).toBeLessThan(160)
  expect(box.height).toBeGreaterThan(40)
  // Check undo before making a selection: Draw 0.18.1 also records a click
  // that changes the selection, including on a plain canvas.
  await page.keyboard.press("Control+z")
  await expect(math(page)).toHaveCount(0)
  await page.keyboard.press("Control+Shift+z")
  await expectFitted(page)
  await page.mouse.click(710, 292)
  expect((await scene(page)).elements[0].selected).toBe(false)
  await page.mouse.click(489, box.y + box.height - 6)
  expect((await scene(page)).elements[0].selected).toBe(true)
  await page.mouse.dblclick(489, box.y + box.height - 6)
  await expect.poll(() => nativeSource(page)).toBe(integral)
  await retype(page, "$x$")
  await expect.poll(async () => (await scene(page)).elements[0].width).toBeLessThan(26)
  await page.keyboard.press("Control+z")
  await expectFitted(page)
})

// Inspect the composited screenshot, including the canvas and transparent text,
// independently of the engine's DOM and of the extension's layer ordering.
async function inkOnGreen(page: Page, clip = { x: 480, y: 285, width: 130, height: 54 }) {
  const shot = await page.screenshot({ clip })
  return page.evaluate(async bytes => {
    const image = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: "image/png" }))
    const ctx = new OffscreenCanvas(image.width, image.height).getContext("2d")!
    ctx.drawImage(image, 0, 0)
    const pixels = ctx.getImageData(0, 0, image.width, image.height).data
    image.close()
    let ink = 0, white = 0
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] < 120 && pixels[i + 1] < 120) ink++
      if (pixels[i] > 230 && pixels[i + 2] > 230) white++
    }
    return { ink, white }
  }, [...shot])
}

test("Hide trailing delimiters below multiline matrices", async ({ page }) => {
  const source = "$$\\begin{bmatrix}1&0\\\\0&1\\end{bmatrix}\n\n$$"
  await typeText(page, source)
  await expect(handwritten(page)).toHaveCount(1)
  await expect.poll(async () => (await scene(page)).elements.find(e => e.text === source)?.height).toBeLessThan(75)
  const box = (await math(page).boundingBox())!
  const clip = { x: Math.floor(box.x), y: Math.ceil(box.y + box.height), width: 60, height: 30 }
  expect((await inkOnGreen(page, clip)).ink).toBe(0)
})

test("Check compositing pixels, stacking order and undo without requests", async ({ page, context }) => {
  await typeText(page, integral, 480, 285)
  await expectFitted(page)
  await page.evaluate(() => (window as TestWindow).__draw!.updateScene({
    appState: { currentItemBackgroundColor: "#b2f2bb", currentItemFillStyle: "solid", currentItemRoughness: 0 },
  }))
  const requests: string[] = []
  page.on("request", request => requests.push(request.url()))
  await context.setOffline(true)
  await page.keyboard.press("r")
  await drag(page, { x: 444, y: 250 }, { x: 667, y: 370 })
  await expect.poll(() => inkOnGreen(page)).toEqual({ ink: 0, white: 0 })
  await page.keyboard.press("Control+Shift+BracketLeft")
  await expect.poll(async () => (await inkOnGreen(page)).ink).toBeGreaterThan(100)
  expect((await inkOnGreen(page)).white).toBe(0)
  await page.keyboard.press("Control+Shift+BracketRight")
  await expect.poll(() => inkOnGreen(page)).toEqual({ ink: 0, white: 0 })
  await page.keyboard.press("Control+z")
  await expect.poll(async () => (await inkOnGreen(page)).ink).toBeGreaterThan(100)
  expect(requests).toEqual([])
})

test("Edit ordinary text over mixed content and clear old source bounds", async ({ page }) => {
  await typeText(page, mixed, 480, 285)
  await typeText(page, "hah", 510, 470)
  await drag(page, { x: 524, y: 483 }, { x: 524, y: 298 })
  await expect.poll(async () => (await scene(page)).elements.at(-1)?.text).toBe("hah")
  await expect(page.locator(".xee-scene-slice svg text")).toHaveText("hah")
  await drag(page, { x: 524, y: 298 }, { x: 761, y: 298 })
  await expect(page.locator(".xee-scene-slice")).toHaveCount(0)
  await page.mouse.dblclick(761, 298)
  await expect.poll(() => nativeSource(page)).toBe("hah")
  await expect(math(page)).toHaveCount(1)
})

test("Preserve geometry for read-only and locked text", async ({ page }) => {
  await typeText(page, integral)
  await expectFitted(page)
  const file = JSON.parse((await exportFile(page)).toString())
  const [text] = file.elements
  text.width = 390
  text.height = 25
  text.locked = true
  text.customData = { owner: "test" }
  await loadFile(page, Buffer.from(JSON.stringify(file)))
  await expect(handwritten(page)).toHaveCount(1)
  expect((await scene(page)).elements[0].width).toBe(390)
  await button(page, "只读").click()
  await page.evaluate(() => {
    const api = (window as TestWindow).__draw!
    api.updateScene({ elements: api.getSceneElements().map(e => ({ ...e, locked: false, version: e.version + 1 })) })
  })
  await expect(handwritten(page)).toHaveCount(1)
  expect((await scene(page)).elements[0].width).toBe(390)
  await button(page, "退出只读").click()
  await expectFitted(page)
  const before = await allRecords(page)
  await page.mouse.move(430, 380)
  await page.mouse.wheel(0, 160)
  await expect.poll(async () => (await scene(page)).scrollY).not.toBe(0)
  expect(await allRecords(page)).toEqual(before)
  const saved = JSON.parse((await exportFile(page)).toString())
  expect(saved.elements[0]).toMatchObject({ type: "text", originalText: integral, customData: { owner: "test" } })
})

test("Preserve CJK, Latin and spaces with CuteNote", async ({ page }) => {
  const source = "中文 $\\text{面积 sdf}=\\pi r^2$，测试 $\\text{sdf}$"
  await typeText(page, source, 345, 269)
  await expect(math(page).locator("math mtext")).toHaveText("面积 sdf")
  await expect(handwritten(page).locator("path")).toHaveCount(3)
  await expect(math(page)).toContainText("中文")
  await expect(math(page)).toContainText("，测试")
  await page.evaluate(() => document.fonts.ready.then(() => true))
  const xs = await handwritten(page).locator("path").evaluateAll(ps => ps.map(p => p.getBoundingClientRect().left))
  expect(xs[1] - xs[0]).toBeGreaterThan(3)
  expect(xs[2] - xs[1]).toBeGreaterThan(3)
  expect(await math(page).evaluate(el => (el as HTMLElement).translate)).toBe(false)
  await page.mouse.dblclick(366, 278)
  await expect.poll(() => nativeSource(page)).toBe(source)
})

test("Locate and clear live diagnostics without breaking valid math", async ({ page }) => {
  const mark = page.locator(".xee-invalid")
  const tip = page.locator(".xee-formula-error")
  const source = "中文 $x^2$，测试 $\\frac{1+\\badcmd}{2}$"
  await page.mouse.click(310, 745)
  await page.keyboard.press("t")
  await page.mouse.click(350, 305)
  await expect.poll(() => nativeSource(page)).toBe("")
  await page.keyboard.insertText(source)
  await expect(mark).toHaveText("\\badcmd")
  await expect(mark).toHaveCSS("text-decoration-style", "wavy")
  await expect(mark).toHaveCSS("text-decoration-color", "rgb(224, 49, 49)")
  await expect(tip).toContainText("不支持的命令")
  const aligned = async () => {
    const a = (await mark.boundingBox())!, b = (await tip.boundingBox())!
    expect(Math.abs(a.x + a.width / 2 - b.x - b.width / 2)).toBeLessThan(2)
    expect(b.y).toBeGreaterThan(a.y + a.height)
  }
  await aligned()
  await page.mouse.click(340, 665)
  await expect(handwritten(page)).toHaveCount(1)
  await expect(math(page)).toContainText("$\\frac{1+\\badcmd}{2}$")
  await expect(mark).toHaveText("\\badcmd")
  await aligned()
  expect((await scene(page)).elements[0].text).toBe(source)
  await page.mouse.dblclick(365, 315)
  await expect.poll(() => nativeSource(page)).toBe(source)
  await retype(page, "$\\frac{1}{$")
  await expect(tip).toContainText("缺少右花括号")
  await expect(mark).toHaveText("{")
  await button(page, "只读").click()
  await expect(tip).toHaveCount(0)
  await button(page, "退出只读").click()
  await page.mouse.dblclick(365, 315)
  await expect.poll(() => nativeSource(page)).not.toBeNull()
  await retype(page, "$\\frac{1}{2}$")
  await expect(handwritten(page).locator("rect")).toHaveCount(1)
  await expect(tip).toHaveCount(0)
  await expect(mark).toHaveCount(0)
})

test("Search, preview and copy offline without consuming native help keys", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-write", "clipboard-read"])
  await typeText(page, "普通文字")
  await page.evaluate(() => document.fonts.ready.then(() => true))
  const requests: string[] = []
  page.on("request", r => requests.push(r.url()))
  await context.setOffline(true)
  const openHelp = button(page, "扩展帮助")
  const dialog = page.getByRole("dialog", { name: "扩展帮助" })
  const before = await allRecords(page)
  await openHelp.click()
  await expect(dialog).not.toContainText(/点击示例复制|按 T 点击画布/)
  await expect(dialog.getByRole("status")).toBeHidden()
  await expect(dialog.getByText("github.com/CharacteristicPolynomial/excalidraw-extensions")).toBeVisible()
  await expect(dialog.locator("a")).toHaveCount(0)
  const query = dialog.getByRole("searchbox")
  await query.fill("emph")
  const emphasis = dialog.getByRole("button", { name: "复制 \\emph{重点 Focus}", exact: true })
  await expect(emphasis.locator(".xee-example span")).toHaveCSS("font-style", "italic")
  await emphasis.click()
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe("\\emph{重点 Focus}")
  await query.fill("积分")
  await expect(dialog.locator("svg[data-xee-formel]").first()).toBeVisible()
  await query.fill("\\text")
  await dialog.getByRole("button", { name: "复制 $\\text{测试 sdf}+1$" }).click()
  await expect(dialog.getByRole("status")).toHaveText("已复制")
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("$\\text{测试 sdf}+1$")
  await button(page, "符号表").click()
  while (await button(page, "显示更多").count()) await button(page, "显示更多").click()
  await expect(dialog.locator(".xee-example")).toHaveCount(483)
  await query.fill("infty")
  await expect(dialog.getByRole("button", { name: "复制 $\\infty$", exact: true }).locator("svg[data-xee-formel]")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(dialog).toHaveCount(0)
  expect(await allRecords(page)).toEqual(before)
  expect(requests).toEqual([])
  await context.setOffline(false)
  await page.mouse.click(1404, 866)
  await expect.poll(() => page.evaluate(() => (window as TestWindow).__draw!.getAppState().openDialog?.name)).toBe("help")
})

test("Reject executable markup and distinguish math alphabets", async ({ page }) => {
  await typeText(page, "$\\text{<img src=x>}+\\sqrt{x}+\\infty$")
  await expect(handwritten(page).locator("path")).toHaveCount(15)
  await expect(handwritten(page).locator("rect")).toHaveCount(1)
  await expect(handwritten(page).locator("img, a, script, [href], [src], [style], [onclick]")).toHaveCount(0)
  await page.mouse.dblclick(525, 396)
  await retype(page, "$\\mathbb{R}+R$")
  await expect(math(page).locator("svg path")).toHaveCount(3)
})

test("Align the radical and overbar and preserve local color", async ({ page }) => {
  const input = "$\\sqrt{\\textcolor{#6741d9}{\\pi}}$"
  await typeText(page, input)
  const svg = handwritten(page)
  await expect(svg.locator("path")).toHaveCount(2)
  await expect(svg.locator("text, image, foreignObject, style, use, script, [href]")).toHaveCount(0)
  await expect(svg.locator("path").last()).toHaveCSS("fill", "rgb(103, 65, 217)")
  const hook = (await svg.locator("path").first().boundingBox())!
  const bar = (await svg.locator("rect").boundingBox())!
  expect(Math.abs(hook.y - bar.y)).toBeLessThan(0.05)
  expect(hook.x + hook.width).toBeGreaterThan(bar.x)
  await page.mouse.dblclick(hook.x + 5, hook.y + 8)
  await expect.poll(() => nativeSource(page)).toBe(input)
})

test("Render and edit math without WebAssembly", async ({ page }) => {
  await page.evaluate(() => Object.defineProperty(window, "WebAssembly", { value: undefined }))
  await typeText(page, integral)
  await expect(math(page).locator("math mfrac")).toHaveCount(1)
  await expect(handwritten(page)).toHaveCount(0)
  await page.mouse.dblclick(525, 396)
  await expect.poll(() => nativeSource(page)).toBe(integral)
})

test("Language changes preserve the chart, edits and undo history", async ({ page }) => {
  const initial = await insert(page)
  await dragVertex(page, 1, 61)
  await checkVertex(page, 1, 61)
  const before = await allRecords(page)
  const language = page.locator(".demo-language")
  for (const code of ["en", "zh-TW", "ja-JP"] as const) {
    const m = locales[code]
    await language.selectOption(code)
    await expect(page.locator("html")).toHaveAttribute("lang", code)
    await expect(button(page, m.tools)).toBeVisible()
    await expect(page.getByRole("form", { name: m.editRadar })).toBeVisible()
    await expect(page.getByLabel(m.batch, { exact: true })).toHaveValue(/61/)
    await expect(button(page, m.add)).toBeVisible()
    expect((await scene(page)).id).toBe(initial.id)
    expect(await allRecords(page)).toEqual(before)
    await button(page, m.help).click()
    const dialog = page.getByRole("dialog", { name: m.help })
    await dialog.getByRole("searchbox").fill(m.integral)
    await expect(dialog.locator(".xee-equation").first()).toBeVisible()
    await button(page, m.closeHelp).click()
  }
  await handle(page, 0).click()
  await page.keyboard.press("Control+z")
  await checkVertex(page, 1, 80)
  await page.reload()
  await expect(button(page, locales["ja-JP"].tools)).toBeVisible()
})

test("Localized suggestions, validation and new chart data follow the canvas language", async ({ page }) => {
  for (const code of ["en", "zh-TW", "ja-JP", "zh-CN"] as const) {
    const m = locales[code]
    await page.locator(".demo-language").selectOption(code)
    await button(page, m.tools).click()
    await button(page, m.radar).click()
    const input = page.getByLabel(m.batch, { exact: true })
    await expect(input).toHaveValue(new RegExp("^" + m.accuracy + " 90"))
    await input.fill("A 200")
    await expect(page.getByRole("alert")).toContainText(m.integer)
    await input.press("Escape")
    await input.focus()
    await input.press("Control+Home")
    await page.keyboard.insertText("\\fr")
    await expect(page.getByRole("listbox", { name: m.complete }).getByRole("option", { selected: true })).toHaveAccessibleName("\\frac " + m.fraction)
    await input.press("Escape")
    await input.press("Escape")
    await page.mouse.click(310, 730)
  }
})
